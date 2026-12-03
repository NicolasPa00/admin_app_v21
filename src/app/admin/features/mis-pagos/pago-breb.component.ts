import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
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
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  QrCode,
  RefreshCw,
  TriangleAlert,
  Zap,
} from '../../../core/icons/phosphor';

import { CobranzaService } from '../../data-access/cobranza.service';
import { EstadoCobroBreb, FacturaPendiente, PagoBreb } from '../../models/cobranza.models';
import { ModalCabeceraComponent } from '../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../shared/toast/toast.service';

/** Cada cuánto se pregunta si ya llegó la transferencia. */
export const SONDEO_BREB_MS = 5000;

/** Lo que la ventana está mostrando. */
export type FaseBreb = 'preparando' | 'error' | 'esperando' | 'confirmado' | 'revisar' | 'vencido';

/** Estados del cobro con los que ya no tiene sentido seguir preguntando. */
const TERMINALES: ReadonlySet<EstadoCobroBreb> = new Set([
  'PAGADO',
  'VENCIDO',
  'CANCELADO',
  'REVISAR',
]);

/**
 * La fase que se pinta a partir del cobro. Un cobro PENDIENTE cuya vigencia ya pasó se trata como
 * vencido aunque el backend aún no lo haya marcado (lo marca al consultar la cuenta).
 */
export function faseDeCobro(pago: PagoBreb, ahora = Date.now()): FaseBreb {
  switch (pago.estado) {
    case 'PAGADO':
      return 'confirmado';
    case 'REVISAR':
      return 'revisar';
    case 'VENCIDO':
    case 'CANCELADO':
      return 'vencido';
    default:
      return pago.vence_en && new Date(pago.vence_en).getTime() <= ahora ? 'vencido' : 'esperando';
  }
}

/**
 * PagoBrebComponent — la ventana de «Pagar con Bre-B» de «Mis pagos».
 *
 * Pide el cobro (`POST /cobranza/breb`), muestra la llave, el QR de la cuenta de EscalApp y el
 * MONTO EXACTO, y pregunta cada 5 s si ya llegó (`GET /cobranza/breb/:id`). El pago lo confirma el
 * aviso del banco que lee nuestro celular con EscalApp Cobros: nadie aprieta «ya pagué».
 *
 * El sondeo se detiene al cerrar, al confirmarse, al vencer y al destruir el componente, y solo
 * corre en el navegador (en el servidor no hay ni intervalos ni petición).
 *
 * Diseño: `admin_ws/docs/diseno-escalapp-cobros-cuentas-y-mensualidades.md` §3.
 */
@Component({
  selector: 'app-pago-breb',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        AlertCircle,
        CheckCircle2,
        Clock,
        Copy,
        Loader2,
        QrCode,
        RefreshCw,
        TriangleAlert,
        Zap,
      }),
    },
  ],
  templateUrl: './pago-breb.component.html',
  styleUrl: './pago-breb.component.scss',
})
export class PagoBrebComponent implements OnInit {
  private readonly api = inject(CobranzaService);
  private readonly toast = inject(ToastService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  /** Las facturas que se pagan juntas en UNA transferencia. */
  readonly facturas = input.required<FacturaPendiente[]>();
  readonly moneda = input('COP');

  readonly cerrar = output<void>();
  /** Se emite una vez, cuando el banco confirmó el pago: la pantalla de atrás se recarga. */
  readonly pagado = output<PagoBreb>();

  protected readonly pago = signal<PagoBreb | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly qrImagen = signal<string | null>(null);

  /** Se recalcula en cada respuesta: la fase de un PENDIENTE depende de la hora. */
  private readonly ahora = signal(Date.now());

  protected readonly fase = computed<FaseBreb>(() => {
    const p = this.pago();
    if (!p) return this.error() ? 'error' : 'preparando';
    return faseDeCobro(p, this.ahora());
  });

  /** Unos pesos menos que la factura: a propósito, para distinguir este pago de otro igual. */
  protected readonly descuento = computed(() => {
    const p = this.pago();
    return p ? Math.max(0, Math.round(p.total_facturas - p.monto)) : 0;
  });

  protected readonly referencias = computed(() =>
    this.facturas()
      .map((f) => f.referencia)
      .join(' · '),
  );

  private intervalo: ReturnType<typeof setInterval> | null = null;
  private consultando = false;
  private avisoEmitido = false;
  private cerrado = false;
  private qrDe: string | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.detenerSondeo());
  }

  ngOnInit(): void {
    this.preparar();
  }

  /** Pide el cobro (o recupera el vivo con las mismas facturas) y arranca el sondeo. */
  protected preparar(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const ids = this.facturas()
      .map((f) => f.id_factura)
      .filter((id): id is number => typeof id === 'number' && id > 0);
    if (!ids.length) {
      this.error.set('No encontramos las facturas a pagar.');
      return;
    }

    this.detenerSondeo();
    this.pago.set(null);
    this.error.set(null);
    this.avisoEmitido = false;

    this.api.iniciarBreb(ids).subscribe({
      next: (p) => {
        if (this.cerrado) return;
        this.aplicar(p);
        if (this.fase() === 'esperando') this.iniciarSondeo();
      },
      error: (err) => {
        if (this.cerrado) return;
        this.error.set(err?.error?.message ?? 'No pudimos preparar el pago por Bre-B.');
      },
    });
  }

  /** ¿Sigue preguntando? Lo leen las pruebas y la pantalla («Esperando tu transferencia…»). */
  get sondeando(): boolean {
    return this.intervalo !== null;
  }

  private iniciarSondeo(): void {
    if (this.intervalo !== null || this.cerrado || !isPlatformBrowser(this.platformId)) return;
    this.intervalo = setInterval(() => this.consultar(), SONDEO_BREB_MS);
  }

  private detenerSondeo(): void {
    if (this.intervalo !== null) clearInterval(this.intervalo);
    this.intervalo = null;
  }

  private consultar(): void {
    const p = this.pago();
    if (!p || this.consultando) return;

    // Vencido en el reloj: no se pregunta más (el backend lo marcará VENCIDO al consultarlo).
    this.ahora.set(Date.now());
    if (this.fase() !== 'esperando') {
      this.detenerSondeo();
      return;
    }

    this.consultando = true;
    this.api.estadoBreb(p.id_cobro).subscribe({
      next: (nuevo) => {
        this.consultando = false;
        if (this.cerrado) return;
        this.aplicar(nuevo);
      },
      // Un fallo suelto (señal, servidor reiniciando) no detiene nada: se reintenta en 5 s.
      error: () => {
        this.consultando = false;
      },
    });
  }

  private aplicar(p: PagoBreb): void {
    this.ahora.set(Date.now());
    this.pago.set(p);
    if (TERMINALES.has(p.estado) || this.fase() !== 'esperando') this.detenerSondeo();
    if (p.estado === 'PAGADO' && !this.avisoEmitido) {
      this.avisoEmitido = true;
      this.pagado.emit(p);
    }
    void this.pintarQr(p.qr);
  }

  /** El QR de la cuenta (sin monto) como imagen. La librería solo se carga en el navegador. */
  private async pintarQr(texto: string | null): Promise<void> {
    if (!texto || texto === this.qrDe || !isPlatformBrowser(this.platformId)) return;
    this.qrDe = texto;
    try {
      const QR = await import('qrcode');
      const url = await QR.toDataURL(texto, { margin: 1, width: 240, errorCorrectionLevel: 'M' });
      if (this.qrDe === texto) this.qrImagen.set(url);
    } catch {
      this.qrImagen.set(null);
    }
  }

  protected cerrarVentana(): void {
    this.cerrado = true;
    this.detenerSondeo();
    this.cerrar.emit();
  }

  protected async copiar(texto: string | number | null | undefined, que: string): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || texto === null || texto === undefined) return;
    try {
      await navigator.clipboard.writeText(String(texto));
      this.toast.exito(`${que} copiado.`);
    } catch {
      this.toast.error('No se pudo copiar: selecciónalo y cópialo a mano.');
    }
  }

  protected dinero(valor: number | string): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: this.moneda() || 'COP',
      maximumFractionDigits: 0,
    }).format(Number(valor ?? 0));
  }

  /** «5 de diciembre, 2:30 p. m.» en hora de Bogotá. */
  protected fechaHora(iso: string | null | undefined): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('es-CO', {
      day: 'numeric',
      month: 'long',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/Bogota',
    });
  }
}
