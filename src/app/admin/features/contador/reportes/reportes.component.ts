import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  ChartColumn,
  CircleAlert,
  Download,
  Loader2,
  RefreshCw,
} from '../../../../core/icons/phosphor';

import { ContadorService, guardarArchivo } from '../../../data-access/contador.service';
import { GrupoCategoria, GrupoReporte, ReportesContador } from '../../../models/contador.models';
import { ToastService } from '../../../../shared/toast/toast.service';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import {
  dinero,
  etiquetaPeriodo,
  mensajeDeError,
  mensajeDeErrorDescarga,
  numero,
  porcentaje,
} from '../contador-utils';
import { textoCategoria } from '../registros/registros.models';

type Vista = 'tercero' | 'categoria' | 'proveedor';
const VISTAS: Vista[] = ['tercero', 'categoria', 'proveedor'];
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Reportes de compras y gastos (Portal del contador, 2026-12-09): por tercero, por categoría de
 * gasto y compras por proveedor. Es una SECCIÓN de la ficha (pestaña con raya) y dentro cambia el
 * reporte con botoncitos (filtro de la misma pantalla). El reporte elegido vive en la URL (`ver`).
 * Lee el periodo de la ficha, o un rango `desde`/`hasta` si la URL lo trae.
 */
@Component({
  selector: 'app-reportes-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ ChartColumn, CircleAlert, Download, Loader2, RefreshCw }),
    },
  ],
  templateUrl: './reportes.component.html',
  styleUrls: ['../contador-comun.scss', './reportes.component.scss'],
})
export class ReportesEmpresaComponent {
  private readonly contador = inject(ContadorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly estado = inject(FichaEstado);

  protected readonly dinero = dinero;
  protected readonly numero = numero;
  protected readonly porcentaje = porcentaje;
  protected readonly textoCategoria = textoCategoria;

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  protected readonly vista = computed<Vista>(() => {
    const v = this.query().get('ver') as Vista | null;
    return v && VISTAS.includes(v) ? v : 'tercero';
  });

  /** Un rango de días solo cuenta si la URL trae los dos extremos bien escritos. */
  private readonly rango = computed(() => {
    const d = this.query().get('desde');
    const h = this.query().get('hasta');
    return d && h && DIA.test(d) && DIA.test(h) ? { desde: d, hasta: h } : null;
  });

  protected readonly etiquetaRango = computed(() => {
    const r = this.rango();
    return r ? `${r.desde} a ${r.hasta}` : etiquetaPeriodo(this.estado.periodo());
  });

  protected readonly datos = signal<ReportesContador | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly descargando = signal(false);
  private readonly reintentos = signal(0);

  protected readonly filas = computed<GrupoReporte[]>(() => {
    const d = this.datos();
    return (this.vista() === 'proveedor' ? d?.compras_por_proveedor : d?.por_tercero) ?? [];
  });
  protected readonly categorias = computed<GrupoCategoria[]>(
    () => this.datos()?.por_categoria ?? [],
  );
  protected readonly hayDatos = computed(() =>
    this.vista() === 'categoria' ? this.categorias().length > 0 : this.filas().length > 0,
  );

  constructor() {
    toObservable(
      computed(() => ({
        id: this.estado.idNegocio(),
        periodo: this.estado.periodo(),
        rango: this.rango(),
        intento: this.reintentos(),
      })),
    )
      .pipe(
        filter((k) => !!k.id && !!k.periodo),
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap((k) =>
          this.contador.reportes(k.id!, k.periodo, k.rango).pipe(
            catchError((err) => {
              this.error.set(mensajeDeError(err, 'No se pudieron cargar los reportes.'));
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

  protected elegirVista(v: Vista): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ver: v === 'tercero' ? null : v },
      queryParamsHandling: 'merge',
    });
  }

  protected reintentar(): void {
    this.reintentos.update((n) => n + 1);
  }

  protected descargar(): void {
    const id = this.estado.idNegocio();
    if (!id || this.descargando()) return;
    this.descargando.set(true);
    this.contador.descargarReportes(id, this.estado.periodo(), this.rango()).subscribe({
      next: (archivo) => {
        guardarArchivo(archivo);
        this.descargando.set(false);
      },
      error: async (err) => {
        this.descargando.set(false);
        this.toast.error(await mensajeDeErrorDescarga(err, 'No se pudo descargar el archivo.'));
      },
    });
  }

  protected soporte(g: GrupoReporte): string {
    const partes: string[] = [];
    if (g.con_fe) partes.push(`${numero(g.con_fe)} con factura electrónica`);
    if (g.con_ds) partes.push(`${numero(g.con_ds)} con documento soporte`);
    if (g.sin_soporte) partes.push(`${numero(g.sin_soporte)} sin soporte`);
    return partes.join(' · ') || '—';
  }
}
