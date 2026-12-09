import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Subscription, distinctUntilChanged, map } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  FilePlus2,
  Pencil,
  ReceiptText,
  RefreshCw,
  Wallet,
} from '../../../../../core/icons/phosphor';

import { ToastService } from '../../../../../shared/toast/toast.service';
import { ContabilidadEstado } from '../contabilidad-estado';
import { SaldosInicialesDialogoComponent } from '../saldos-iniciales/saldos-iniciales-dialogo.component';
import { ContabilidadService } from '../contabilidad.service';
import { EstadoComprobante, ListaComprobantes, ResultadoSaldos } from '../contabilidad.models';
import {
  ESTADO_COMPROBANTE,
  errorDeContabilidad,
  esDia,
  fechaContable,
  formatoMonto,
  rangoDelPeriodo,
} from '../contabilidad-utils';

const POR_PAGINA = 50;
const ESTADOS: (EstadoComprobante | 'todos')[] = ['todos', 'BORRADOR', 'CONTABILIZADO', 'ANULADO'];

/**
 * Comprobantes de la empresa: filtros por fechas, tipo y estado (en la URL, para volver del
 * formulario al mismo listado), paginados de a 50. Sin fechas en la URL, el mes de la ficha.
 */
@Component({
  selector: 'app-comprobantes',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, RouterLink, SaldosInicialesDialogoComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Ban,
        ChevronLeft,
        ChevronRight,
        CircleAlert,
        CircleCheck,
        FilePlus2,
        Pencil,
        ReceiptText,
        RefreshCw,
        Wallet,
      }),
    },
  ],
  templateUrl: './comprobantes.component.html',
  styleUrls: [
    '../../contador-comun.scss',
    '../contabilidad-comun.scss',
    './comprobantes.component.scss',
  ],
})
export class ComprobantesComponent {
  private readonly api = inject(ContabilidadService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly estado = inject(ContabilidadEstado);
  private readonly toast = inject(ToastService);
  private readonly dialogoSaldos = viewChild(SaldosInicialesDialogoComponent);

  protected readonly ESTADOS = ESTADOS;
  protected readonly ESTADO_COMPROBANTE = ESTADO_COMPROBANTE;
  protected readonly fechaContable = fechaContable;
  protected readonly formatoMonto = formatoMonto;

  private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly filtros = computed(() => {
    const q = this.query();
    const mes = rangoDelPeriodo(this.estado.periodo() || new Date().toISOString().slice(0, 7));
    const desde = esDia(q.get('desde')) ? q.get('desde')! : mes.desde;
    const hasta = esDia(q.get('hasta')) ? q.get('hasta')! : mes.hasta;
    const e = q.get('estado') as EstadoComprobante | null;
    const tipo = Number(q.get('tipo'));
    const pagina = Math.max(1, Number(q.get('pagina')) || 1);
    return {
      desde,
      hasta,
      estado: e && ESTADOS.includes(e) ? e : null,
      id_tipo_comprobante: Number.isInteger(tipo) && tipo > 0 ? tipo : null,
      pagina,
    };
  });

  protected readonly datos = signal<ListaComprobantes | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private carga: Subscription | null = null;

  protected readonly paginas = computed(() => {
    const d = this.datos();
    return d ? Math.max(1, Math.ceil(d.total / d.por_pagina)) : 1;
  });

  protected readonly rangoInvalido = computed(() => this.filtros().desde > this.filtros().hasta);

  constructor() {
    this.route.queryParamMap
      .pipe(
        map(() => JSON.stringify(this.filtros())),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.cargar());
  }

  protected cargar(): void {
    const id = this.estado.idNegocio();
    if (!id) return;
    if (this.rangoInvalido()) {
      this.cargando.set(false);
      this.datos.set(null);
      this.error.set(null);
      return;
    }
    this.carga?.unsubscribe();
    this.cargando.set(true);
    this.error.set(null);
    this.carga = this.api
      .comprobantes(id, { ...this.filtros(), por_pagina: POR_PAGINA })
      .subscribe({
        next: (d) => {
          this.datos.set(d);
          this.cargando.set(false);
        },
        error: (err) => {
          this.cargando.set(false);
          this.error.set(
            errorDeContabilidad(err, 'No se pudieron cargar los comprobantes.').message,
          );
        },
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

  protected numero(c: { tipo?: string; numero: number | null; estado: EstadoComprobante }): string {
    if (c.numero === null) return `${c.tipo ?? ''} · sin número`;
    return `${c.tipo}-${c.numero}`;
  }

  /** Saldos iniciales (C1): abre la carga desde Excel/CSV. */
  protected saldosIniciales(): void {
    this.dialogoSaldos()?.abrir();
  }

  /** El AP quedó en borrador: se abre para revisarlo y contabilizarlo. */
  protected saldosCreados(r: ResultadoSaldos): void {
    this.toast.exito(
      `Comprobante de apertura creado en borrador con ${r.resumen.lineas} líneas. Revísalo y contabilízalo.`,
    );
    this.estado.recargarTerceros().subscribe();
    this.router.navigate([r.id_comprobante], {
      relativeTo: this.route,
      queryParamsHandling: 'preserve',
    });
  }

  protected etiquetaEstado(e: EstadoComprobante | 'todos'): string {
    return e === 'todos' ? 'Todos' : ESTADO_COMPROBANTE[e].texto;
  }
}
