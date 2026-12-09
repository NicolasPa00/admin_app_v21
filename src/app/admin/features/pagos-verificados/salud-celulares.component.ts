import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  CircleAlert,
  CircleCheck,
  History,
  Inbox,
  Loader2,
  RefreshCw,
  Smartphone,
  TriangleAlert,
} from '../../../core/icons/phosphor';

import { PagosVerificadosService } from '../../data-access/pagos-verificados.service';
import { CelularSalud, SaludPagos } from '../../models/pagos-verificados.models';
import { DiarioCelularComponent } from './diario-celular.component';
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
 * `GET /admin/pagos/salud` (contrato Cobros 1.2 §2.1). Desde la 1.2.1, cada celular tiene «Ver
 * diario» (`DiarioCelularComponent`) y avisa cuántas veces Android cerró la app en 24 h.
 *
 * Si el backend todavía no tiene el endpoint (404), la franja no aparece y nada más cambia: la
 * consola nueva puede salir antes que el backend.
 */
@Component({
  selector: 'app-salud-celulares',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, DiarioCelularComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        CircleCheck,
        History,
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

  /**
   * La página ya muestra un error de carga del buzón: si aquí también falla, no se repite el
   * mismo aviso dos veces (la tarjeta no se pinta hasta que vuelva a cargar).
   */
  readonly ocultarError = input(false);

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

  /** El celular cuyo diario está abierto (uno a la vez, a todo el ancho bajo la lista). */
  readonly diarioDe = signal<number | null>(null);
  protected readonly celularDelDiario = computed(
    () => this.celulares().find((c) => c.id_lector === this.diarioDe()) ?? null,
  );

  protected readonly resumen = computed(() => {
    const lista = this.celulares();
    const tono = (t: string) => lista.filter((c) => estadoCelular(c.estado).tono === t).length;
    return { total: lista.length, bien: tono('ok'), mal: tono('error'), aviso: tono('aviso') };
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

  /** Tono del celular → variante del sello (solo presentación). */
  protected sello(tono: string): string {
    return tono === 'ok'
      ? 'success'
      : tono === 'error'
        ? 'error'
        : tono === 'aviso'
          ? 'warning'
          : 'neutral';
  }

  /** «Ver diario» abre el de ese celular; pulsarlo otra vez lo cierra. */
  alternarDiario(c: CelularSalud): void {
    this.diarioDe.update((actual) => (actual === c.id_lector ? null : c.id_lector));
  }

  protected hace(iso: string | null | undefined): string {
    return haceCuanto(iso, this.ahora());
  }
}
