import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Observable, Subscription, distinctUntilChanged, map } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Download,
  Info,
  Loader2,
  RefreshCw,
  TriangleAlert,
} from '../../../../../core/icons/phosphor';

import { ToastService } from '../../../../../shared/toast/toast.service';
import { guardarArchivo } from '../../../../data-access/contador.service';
import { ArchivoDescargado } from '../../../../models/contador.models';
import { mensajeDeErrorDescarga } from '../../contador-utils';
import { BuscadorComponent } from '../buscador/buscador.component';
import { ContabilidadEstado } from '../contabilidad-estado';
import { ContabilidadService } from '../contabilidad.service';
import { Auxiliar, BalancePrueba, LibroDiario, RangoFechas } from '../contabilidad.models';
import {
  NIVEL,
  aCentavos,
  errorDeContabilidad,
  esDia,
  fechaContable,
  formatoMonto,
  montoOVacio,
  rangoDelPeriodo,
} from '../contabilidad-utils';

type Vista = 'balance' | 'diario' | 'auxiliar';
const VISTAS: { id: Vista; texto: string }[] = [
  { id: 'balance', texto: 'Balance de prueba' },
  { id: 'diario', texto: 'Libro diario' },
  { id: 'auxiliar', texto: 'Auxiliar' },
];
const POR_PAGINA_DIARIO = 100;

/**
 * Reportes de C0: balance de prueba, libro diario y auxiliar (por cuenta, por tercero o ambos),
 * cada uno con su Excel. Solo cuentan los comprobantes CONTABILIZADOS. Los filtros viven en la URL
 * (`?reporte=&desde=&hasta=&nivel=&cuenta=&tercero=`) para compartir el enlace con la empresa.
 */
@Component({
  selector: 'app-reportes-contables',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, BuscadorComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        ChartColumn,
        ChevronLeft,
        ChevronRight,
        CircleAlert,
        CircleCheck,
        Download,
        Info,
        Loader2,
        RefreshCw,
        TriangleAlert,
      }),
    },
  ],
  templateUrl: './reportes.component.html',
  styleUrls: [
    '../../contador-comun.scss',
    '../contabilidad-comun.scss',
    './reportes.component.scss',
  ],
})
export class ReportesContablesComponent {
  private readonly api = inject(ContabilidadService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly estado = inject(ContabilidadEstado);

  protected readonly VISTAS = VISTAS;
  protected readonly NIVEL = NIVEL;
  protected readonly NIVELES = [1, 2, 3, 4, 5];
  protected readonly fechaContable = fechaContable;
  protected readonly formatoMonto = formatoMonto;
  protected readonly montoOVacio = montoOVacio;

  private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly filtros = computed(() => {
    const q = this.query();
    const mes = rangoDelPeriodo(this.estado.periodo() || new Date().toISOString().slice(0, 7));
    const vista = (VISTAS.find((v) => v.id === q.get('reporte'))?.id ?? 'balance') as Vista;
    const nivel = Number(q.get('nivel'));
    const cuenta = Number(q.get('cuenta'));
    const tercero = Number(q.get('tercero'));
    return {
      vista,
      desde: esDia(q.get('desde')) ? q.get('desde')! : mes.desde,
      hasta: esDia(q.get('hasta')) ? q.get('hasta')! : mes.hasta,
      nivel: nivel >= 1 && nivel <= 5 ? nivel : 4,
      ceros: q.get('ceros') === '1',
      cuenta: Number.isInteger(cuenta) && cuenta > 0 ? cuenta : null,
      tercero: Number.isInteger(tercero) && tercero > 0 ? tercero : null,
      pagina: Math.max(1, Number(q.get('pagina')) || 1),
    };
  });

  protected readonly rango = computed<RangoFechas>(() => ({
    desde: this.filtros().desde,
    hasta: this.filtros().hasta,
  }));
  protected readonly rangoInvalido = computed(() => this.rango().desde > this.rango().hasta);

  protected readonly balance = signal<BalancePrueba | null>(null);
  protected readonly diario = signal<LibroDiario | null>(null);
  protected readonly auxiliar = signal<Auxiliar | null>(null);
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly descargando = signal(false);
  private carga: Subscription | null = null;

  protected readonly paginasDiario = computed(() => {
    const d = this.diario();
    return d?.por_pagina ? Math.max(1, Math.ceil(d.total_comprobantes / d.por_pagina)) : 1;
  });

  protected readonly auxiliarSinFiltro = computed(
    () => this.filtros().vista === 'auxiliar' && !this.filtros().cuenta && !this.filtros().tercero,
  );

  constructor() {
    this.route.queryParamMap
      .pipe(
        map(() => JSON.stringify(this.filtros())),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.consultar());
  }

  protected consultar(): void {
    const id = this.estado.idNegocio();
    const f = this.filtros();
    this.carga?.unsubscribe();
    this.error.set(null);
    if (!id || this.rangoInvalido() || this.auxiliarSinFiltro()) {
      this.cargando.set(false);
      return;
    }
    this.cargando.set(true);
    const fallo = (err: unknown) => {
      this.cargando.set(false);
      this.error.set(errorDeContabilidad(err, 'No se pudo armar el reporte.').message);
    };
    const r = this.rango();
    if (f.vista === 'balance') {
      this.carga = this.api.balance(id, r, f.nivel, f.ceros).subscribe({
        next: (b) => {
          this.balance.set(b);
          this.cargando.set(false);
        },
        error: fallo,
      });
    } else if (f.vista === 'diario') {
      this.carga = this.api.libroDiario(id, r, f.pagina, POR_PAGINA_DIARIO).subscribe({
        next: (d) => {
          this.diario.set(d);
          this.cargando.set(false);
        },
        error: fallo,
      });
    } else {
      this.carga = this.api
        .auxiliar(id, r, { id_cuenta: f.cuenta, id_tercero: f.tercero })
        .subscribe({
          next: (a) => {
            this.auxiliar.set(a);
            this.cargando.set(false);
          },
          error: fallo,
        });
    }
  }

  protected filtrar(cambios: Record<string, string | number | null>): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pagina: null, ...cambios },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected descargar(): void {
    const id = this.estado.idNegocio();
    const f = this.filtros();
    if (!id || this.descargando() || this.rangoInvalido() || this.auxiliarSinFiltro()) return;
    const r = this.rango();
    const peticion: Observable<ArchivoDescargado> =
      f.vista === 'balance'
        ? this.api.balanceXlsx(id, r, f.nivel, f.ceros)
        : f.vista === 'diario'
          ? this.api.libroDiarioXlsx(id, r)
          : this.api.auxiliarXlsx(id, r, { id_cuenta: f.cuenta, id_tercero: f.tercero });
    this.descargando.set(true);
    peticion.subscribe({
      next: (archivo) => {
        guardarArchivo(archivo);
        this.descargando.set(false);
      },
      error: async (err) => {
        this.descargando.set(false);
        this.toast.error(await mensajeDeErrorDescarga(err, 'No se pudo descargar el Excel.'));
      },
    });
  }

  protected negativo(monto: string): boolean {
    return aCentavos(monto) < 0n;
  }

  protected sangria(nivel: number): string {
    return `${(nivel - 1) * 0.9}rem`;
  }
}
