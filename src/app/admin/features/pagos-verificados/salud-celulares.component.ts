import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  CircleAlert,
  CircleCheck,
  Inbox,
  Loader2,
  RefreshCw,
  Smartphone,
  TriangleAlert,
} from '../../../core/icons/phosphor';

import { PagosVerificadosService } from '../../data-access/pagos-verificados.service';
import { SaludPagos } from '../../models/pagos-verificados.models';
import { dinero } from './pagos-verificados.logic';
import {
  equipo,
  estadoCelular,
  haceCuanto,
  nombreBanco,
  ordenarCelulares,
} from './salud-celulares.logic';

type EstadoCarga = 'cargando' | 'listo' | 'error' | 'no-disponible';

/**
 * SaludCelularesComponent — la franja «Salud de los celulares» de Pagos verificados.
 *
 * Cada celular con EscalApp Cobros (el que lee los avisos del banco) con su estado, y los pagos
 * auténticos que no casaron con ningún cobro («Pagos sin dueño»). Datos de
 * `GET /admin/pagos/salud` (contrato Cobros 1.2 §2.1).
 *
 * Si el backend todavía no tiene el endpoint (404), la franja no aparece y nada más cambia: la
 * consola nueva puede salir antes que el backend.
 */
@Component({
  selector: 'app-salud-celulares',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        CircleCheck,
        Inbox,
        Loader2,
        RefreshCw,
        Smartphone,
        TriangleAlert,
      }),
    },
  ],
  templateUrl: './salud-celulares.component.html',
  styleUrl: './salud-celulares.component.scss',
})
export class SaludCelularesComponent implements OnInit {
  private readonly api = inject(PagosVerificadosService);
  private readonly platformId = inject(PLATFORM_ID);

  /** Pide abrir los avisos de un negocio (desde un pago sin dueño). */
  readonly abrirNegocio = output<number>();

  protected readonly estadoCelular = estadoCelular;
  protected readonly equipo = equipo;
  protected readonly nombreBanco = nombreBanco;
  protected readonly dinero = dinero;

  readonly estado = signal<EstadoCarga>('cargando');
  readonly datos = signal<SaludPagos | null>(null);
  protected readonly error = signal<string | null>(null);
  /** La hora contra la que se dice «hace 12 min»: la de la última carga. */
  private readonly ahora = signal(Date.now());

  protected readonly celulares = computed(() => ordenarCelulares(this.datos()?.celulares ?? []));
  protected readonly sinDueno = computed(() => this.datos()?.sin_dueno ?? []);
  protected readonly alarmas = computed(() => this.datos()?.alarmas_abiertas ?? []);
  /** Pagadas por Bre-B y sin convertir en días de servicio: el cliente pagó y no lo ve. */
  protected readonly sinAplicar = computed(() => this.datos()?.mensualidades_sin_aplicar ?? []);

  protected readonly resumen = computed(() => {
    const lista = this.celulares();
    const mal = lista.filter((c) => estadoCelular(c.estado).tono === 'error').length;
    const aviso = lista.filter((c) => estadoCelular(c.estado).tono === 'aviso').length;
    return { total: lista.length, bien: lista.length - mal - aviso, mal, aviso };
  });

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    // Al recargar no se vacía lo que hay en pantalla: una lista de hace un minuto informa más
    // que un «Cargando…».
    if (!this.datos()) this.estado.set('cargando');
    this.error.set(null);
    this.api.salud().subscribe({
      next: (d) => {
        this.ahora.set(Date.now());
        if (d === null) {
          this.datos.set(null);
          this.estado.set('no-disponible');
          return;
        }
        this.datos.set(d);
        this.estado.set('listo');
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'No se pudo cargar la salud de los celulares.');
        this.estado.set(this.datos() ? 'listo' : 'error');
      },
    });
  }

  protected hace(iso: string | null | undefined): string {
    return haceCuanto(iso, this.ahora());
  }
}
