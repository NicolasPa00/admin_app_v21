import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, map, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Ban,
  CircleAlert,
  CircleCheck,
  Clock,
  Download,
  Loader2,
  ReceiptText,
  RefreshCw,
  Search,
  Send,
  TriangleAlert,
  XCircle,
} from '../../../../core/icons/phosphor';

import { ContadorService, guardarArchivo } from '../../../data-access/contador.service';
import {
  DocumentoFe,
  DocumentosContador,
  EstadoDocumentoFe,
  TipoDocumentoFe,
} from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { PaginadorComponent } from '../../../../shared/paginador/paginador.component';
import { ToastService } from '../../../../shared/toast/toast.service';
import {
  ESTADO_DOCUMENTO,
  ORDEN_ESTADOS,
  TIPO_DOCUMENTO,
  dinero,
  etiquetaPeriodo,
  fechaHora,
  mensajeDeError,
  mensajeDeErrorDescarga,
} from '../contador-utils';

const POR_PAGINA = 50;
const TIPOS: TipoDocumentoFe[] = ['FV', 'POS', 'NC', 'ND', 'NAP'];

/**
 * Documentos electrónicos (F0). Plan §4.5: la tabla sin cifras inventadas.
 *
 * Filtros por estado con su conteo (`.ui-filtros`), tipo, búsqueda y paginación en el servidor.
 * Estado, tipo, búsqueda y página viven en la URL, así el «Ver» del Resumen llega filtrado y la
 * contadora puede compartir el enlace. El XML se baja con el Bearer (Blob).
 */
@Component({
  selector: 'app-documentos-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, PaginadorComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Ban,
        CircleAlert,
        CircleCheck,
        Clock,
        Download,
        Loader2,
        ReceiptText,
        RefreshCw,
        Search,
        Send,
        TriangleAlert,
        XCircle,
      }),
    },
  ],
  templateUrl: './documentos.component.html',
  styleUrls: ['../contador-comun.scss', './documentos.component.scss'],
})
export class DocumentosEmpresaComponent {
  private readonly contador = inject(ContadorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly estado = inject(FichaEstado);

  protected readonly ESTADO = ESTADO_DOCUMENTO;
  protected readonly TIPO = TIPO_DOCUMENTO;
  protected readonly TIPOS = TIPOS;
  protected readonly dinero = dinero;
  protected readonly fechaHora = fechaHora;
  protected readonly POR_PAGINA = POR_PAGINA;

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  protected readonly fEstado = computed<EstadoDocumentoFe | ''>(() => {
    const v = this.query().get('estado') as EstadoDocumentoFe | null;
    return v && v in ESTADO_DOCUMENTO ? v : '';
  });
  protected readonly fTipo = computed<TipoDocumentoFe | ''>(() => {
    const v = this.query().get('tipo') as TipoDocumentoFe | null;
    return v && TIPOS.includes(v) ? v : '';
  });
  protected readonly fQ = computed(() => (this.query().get('q') ?? '').slice(0, 80));
  protected readonly pagina = computed(() => Math.max(1, Number(this.query().get('pagina')) || 1));

  protected readonly mes = computed(() => etiquetaPeriodo(this.estado.periodo()));
  protected readonly datos = signal<DocumentosContador | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly bajando = signal<string | null>(null);
  private readonly reintentos = signal(0);

  protected readonly items = computed(() => this.datos()?.items ?? []);

  /** Los filtros de estado: «Todos» y los estados que tienen documentos en el mes (o el elegido). */
  protected readonly filtrosEstado = computed(() => {
    const conteo = this.datos()?.conteo_por_estado ?? {};
    const elegido = this.fEstado();
    return ORDEN_ESTADOS.filter((e) => (conteo[e] ?? 0) > 0 || e === elegido).map((e) => ({
      estado: e,
      texto: ESTADO_DOCUMENTO[e].texto,
      n: conteo[e] ?? 0,
    }));
  });

  protected readonly totalTodos = computed(() =>
    Object.values(this.datos()?.conteo_por_estado ?? {}).reduce((s, n) => s + (n ?? 0), 0),
  );

  private readonly clave = computed(() => ({
    id: this.estado.idNegocio(),
    periodo: this.estado.periodo(),
    estado: this.fEstado(),
    tipo: this.fTipo(),
    q: this.fQ(),
    pagina: this.pagina(),
    intento: this.reintentos(),
  }));

  constructor() {
    toObservable(this.clave)
      .pipe(
        filter((k) => !!k.id && !!k.periodo),
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap((k) =>
          this.contador
            .documentos(k.id!, {
              periodo: k.periodo,
              estado: k.estado,
              tipo: k.tipo,
              q: k.q,
              pagina: k.pagina,
              por_pagina: POR_PAGINA,
            })
            .pipe(
              catchError((err) => {
                this.error.set(mensajeDeError(err, 'No se pudieron cargar los documentos.'));
                return of(null);
              }),
            ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((datos) => {
        this.datos.set(datos);
        this.cargando.set(false);
      });
  }

  protected filtrar(cambios: Record<string, string | number | null>): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pagina: null, ...cambios },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected buscar(texto: string): void {
    this.filtrar({ q: texto.trim() || null });
  }

  protected irAPagina(pagina: number): void {
    this.filtrar({ pagina: pagina > 1 ? pagina : null });
  }

  protected reintentar(): void {
    this.reintentos.update((n) => n + 1);
  }

  protected restaRespectoAlTotal(d: DocumentoFe): boolean {
    return d.tipo === 'NC' || d.tipo === 'NAP';
  }

  protected bajarXml(d: DocumentoFe): void {
    const id = this.estado.idNegocio();
    if (!id || this.bajando()) return;
    this.bajando.set(d.id);
    this.contador.descargarXml(id, d.id, d.numero).subscribe({
      next: (archivo) => {
        guardarArchivo(archivo);
        this.bajando.set(null);
      },
      error: async (err) => {
        this.bajando.set(null);
        this.toast.error(await mensajeDeErrorDescarga(err, 'No se pudo descargar el XML.'));
      },
    });
  }
}
