import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  CircleAlert,
  CircleCheck,
  FileText,
  Paperclip,
  RefreshCw,
  Search,
  ShoppingCart,
} from '../../../../core/icons/phosphor';

import { ContadorService } from '../../../data-access/contador.service';
import { ComprasContador, CompraContador, FiltroCompras } from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { PaginadorComponent } from '../../../../shared/paginador/paginador.component';
import { diaCorto, dinero, etiquetaPeriodo, mensajeDeError, numero } from '../contador-utils';
// DOCUMENTO-SOPORTE: botón «Documento soporte» por compra
import { SoporteContadorService } from '../soporte/soporte.service';
import { SoporteDeCompras } from '../soporte/soporte.models';
import { DsDialogoComponent } from '../soporte/ds-dialogo/ds-dialogo.component';
// fin DOCUMENTO-SOPORTE

const POR_PAGINA = 50;
const FILTROS: FiltroCompras[] = ['todas', 'sin_adjunto', 'con_adjunto'];

/**
 * Compras (F0, restaurante). Plan §4.6.
 *
 * Lo que el negocio registró como compra en EscalApp, con su documento adjunto o sin él. El
 * impuesto es el que se anotó al registrar la compra, sin discriminar: aquí no se dice nada sobre
 * si es deducible (eso exige la factura del proveedor, que llega en F2). Las compras anuladas
 * aparecen marcadas y no suman.
 */
@Component({
  selector: 'app-compras-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, PaginadorComponent, DsDialogoComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        CircleCheck,
        FileText,
        Paperclip,
        RefreshCw,
        Search,
        ShoppingCart,
      }),
    },
  ],
  templateUrl: './compras.component.html',
  styleUrls: ['../contador-comun.scss', './compras.component.scss'],
})
export class ComprasEmpresaComponent {
  private readonly contador = inject(ContadorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly estado = inject(FichaEstado);

  protected readonly dinero = dinero;
  protected readonly numero = numero;
  protected readonly diaCorto = diaCorto;
  protected readonly POR_PAGINA = POR_PAGINA;

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  protected readonly fFiltro = computed<FiltroCompras>(() => {
    const v = this.query().get('filtro') as FiltroCompras | null;
    return v && FILTROS.includes(v) ? v : 'todas';
  });
  protected readonly fQ = computed(() => (this.query().get('q') ?? '').slice(0, 80));
  protected readonly pagina = computed(() => Math.max(1, Number(this.query().get('pagina')) || 1));

  protected readonly mes = computed(() => etiquetaPeriodo(this.estado.periodo()));
  protected readonly datos = signal<ComprasContador | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly reintentos = signal(0);

  protected readonly items = computed(() => this.datos()?.items ?? []);
  protected readonly totales = computed(() => this.datos()?.totales ?? null);

  private readonly clave = computed(() => ({
    id: this.estado.idNegocio(),
    periodo: this.estado.periodo(),
    filtro: this.fFiltro(),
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
            .compras(k.id!, {
              periodo: k.periodo,
              filtro: k.filtro === 'todas' ? undefined : k.filtro,
              q: k.q,
              pagina: k.pagina,
              por_pagina: POR_PAGINA,
            })
            .pipe(
              catchError((err) => {
                this.error.set(mensajeDeError(err, 'No se pudieron cargar las compras.'));
                return of(null);
              }),
            ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((datos) => {
        this.datos.set(datos);
        this.cargando.set(false);
        this.cargarSoportes();
      });
  }

  // ── DOCUMENTO-SOPORTE ──
  private readonly soporte = inject(SoporteContadorService);
  private readonly dialogoDs = viewChild(DsDialogoComponent);
  /** Si el DS está habilitado y qué compras ya lo tienen. */
  protected readonly soportes = signal<SoporteDeCompras>({ habilitado: false, documentos: {} });

  private cargarSoportes(): void {
    const id = this.estado.idNegocio();
    const ids = this.items().map((c) => c.id);
    if (!id || ids.length === 0) return;
    this.soporte
      .dsDeCompras(id, 'restaurante', ids)
      .pipe(catchError(() => of({ habilitado: false, documentos: {} } as SoporteDeCompras)))
      .subscribe((s) => this.soportes.set(s));
  }

  protected documentoSoporte(c: CompraContador): void {
    this.dialogoDs()?.abrirCompra({
      id: c.id,
      vertical: 'restaurante',
      fecha: c.fecha,
      referencia: c.referencia,
      proveedor: c.proveedor,
      identificacion: c.identificacion,
      total: c.total,
    });
  }

  protected soporteEmitido(): void {
    this.cargarSoportes();
  }
  // ── fin DOCUMENTO-SOPORTE ──

  protected filtrar(cambios: Record<string, string | number | null>): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pagina: null, ...cambios },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected elegirFiltro(f: FiltroCompras): void {
    this.filtrar({ filtro: f === 'todas' ? null : f });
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

  /**
   * El enlace del adjunto, solo si es una dirección web completa. `adjunto_url` es texto libre que
   * anota quien registra la compra (un enlace a la foto o al PDF); una ruta suelta no se puede abrir
   * desde aquí, así que se muestra como «Con adjunto» sin enlace en vez de inventar uno.
   */
  protected enlaceAdjunto(c: CompraContador): string | null {
    const url = (c.adjunto_url ?? '').trim();
    return /^https?:\/\//i.test(url) ? url : null;
  }
}
