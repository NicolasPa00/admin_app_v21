import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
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
import { FacturaPendiente, PagoBreb } from '../../models/cobranza.models';
import { ModalCabeceraComponent } from '../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../shared/toast/toast.service';

/** Cada cuánto se pregunta si ya llegó la transferencia. */
export const SONDEO_BREB_MS = 5000;

/** Ya pagado, cuánto se espera a verlo aplicado a la mensualidad antes de decir «tardará». */
export const ESPERA_APLICADO_MS = 60_000;

/** Respuestas 4xx seguidas tras las que se deja de preguntar. */
export const MAX_FALLOS_4XX = 3;

/** ¿El cobro es exactamente de estas facturas? (el orden no importa) */
function mismasFacturas(a: readonly number[], b: readonly number[]): boolean {
  const x = [...a].map(Number).sort((m, n) => m - n);
  const y = [...b].map(Number).sort((m, n) => m - n);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** Suma de los totales de las facturas, en pesos enteros (como los compara el backend). */
function sumaTotales(facturas: readonly FacturaPendiente[]): number {
  return Math.round(facturas.reduce((s, f) => s + Number(f.total ?? 0), 0));
}

/**
 * La clave con la que se decide si hay que pedir OTRO cobro: las facturas Y su total. Solo con los
 * ids, al pasar a anual (misma factura, otro total) el panel seguía pidiendo el monto mensual.
 */
export function claveDeFacturas(facturas: readonly FacturaPendiente[]): string {
  return facturas
    .filter((f) => typeof f.id_factura === 'number' && f.id_factura > 0)
    .map((f) => `${f.id_factura}:${Math.round(Number(f.total ?? 0))}`)
    .sort()
    .join(',');
}

/** Cómo se presenta: ventana encima de la pantalla o panel dentro de ella (Mis pagos). */
export type ModoBreb = 'modal' | 'en-linea';

/** Para que dos paneles en la misma pantalla (dos negocios) no repitan ids. */
let siguienteUid = 0;

/** Lo que la ventana está mostrando. */
export type FaseBreb =
  | 'preparando'
  | 'error'
  | 'esperando'
  | 'aplicando'
  | 'confirmado'
  | 'revisar'
  | 'vencido';

/**
 * La fase que se pinta a partir del cobro. Un cobro PENDIENTE cuya vigencia ya pasó se trata como
 * vencido aunque el backend aún no lo haya marcado (lo marca al consultar la cuenta).
 */
export function faseDeCobro(pago: PagoBreb, ahora = Date.now()): FaseBreb {
  switch (pago.estado) {
    case 'PAGADO':
      // Recibido pero aún no convertido en días de servicio: se sigue esperando un momento.
      return pago.aplicado ? 'confirmado' : 'aplicando';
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
 * PagoBrebComponent — «Pagar con Bre-B» de «Mis pagos», como ventana (`modo="modal"`) o como
 * panel en la pantalla (`modo="en-linea"`, la primera opción de pago desde 2026-12-03). La lógica
 * es una sola: cambia solo el marco.
 *
 * Pide el cobro (`POST /cobranza/breb`), muestra la llave, el QR de la cuenta de EscalApp y el
 * MONTO EXACTO, y pregunta cada 5 s si ya llegó (`GET /cobranza/breb/:id`). El pago lo confirma el
 * aviso del banco que lee nuestro celular con EscalApp Cobros: nadie aprieta «ya pagué».
 *
 * El cobro se pide una vez por juego de facturas y su total (si la pantalla recarga y llegan las
 * mismas, no se pide otro; si cambió el total —pasó a anual, cambió de plan— sí). El sondeo se detiene al cerrar, al confirmarse, al vencer y al destruir el
 * componente, y solo corre en el navegador (en el servidor no hay ni intervalos ni petición).
 *
 * Diseño: `admin_ws/docs/diseno-escalapp-cobros-cuentas-y-mensualidades.md` §3.
 */
@Component({
  selector: 'app-pago-breb',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent, NgTemplateOutlet],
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
export class PagoBrebComponent {
  private readonly api = inject(CobranzaService);
  private readonly toast = inject(ToastService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Las facturas que se pagan juntas en UNA transferencia. */
  readonly facturas = input.required<FacturaPendiente[]>();
  readonly moneda = input('COP');
  /** Ventana encima de la pantalla o panel dentro de ella. */
  readonly modo = input<ModoBreb>('modal');
  /**
   * Un cobro vivo que la pantalla ya tenía para ESTAS facturas: se reutiliza (se consulta su
   * estado) en vez de pedir otro. Si venció o es de otras facturas, se ignora.
   */
  readonly previo = input<PagoBreb | null>(null);

  readonly cerrar = output<void>();
  /** El cobro quedó listo (nuevo o el mismo vivo): la pantalla lo recuerda para reabrirlo. */
  readonly preparado = output<PagoBreb>();
  /** El banco confirmó el pago, aún sin aplicar a la mensualidad: hay que bloquear los botones. */
  readonly confirmado = output<PagoBreb>();
  /** Se emite una vez, cuando el pago YA es días de servicio: la pantalla de atrás se recarga. */
  readonly pagado = output<PagoBreb>();
  /** No se pudo preparar el cobro: la pantalla puede abrir las otras formas de pago. */
  readonly fallo = output<void>();
  /**
   * El cobro que se mostraba quedó cancelado porque el total de las facturas cambió (otra pestaña,
   * u otra persona, pasó a anual o cambió de plan): ya se pidió uno nuevo; la pantalla recarga
   * para que la tarjeta de la factura muestre el total nuevo.
   */
  readonly totalCambio = output<PagoBreb>();

  protected readonly uid = `pb${++siguienteUid}`;

  protected readonly pago = signal<PagoBreb | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly qrImagen = signal<string | null>(null);
  /** Pasó el tope de espera de la aplicación (`ESPERA_APLICADO_MS`) sin verla aplicada. */
  protected readonly esperaAgotada = signal(false);

  /** Se recalcula en cada respuesta: la fase de un PENDIENTE depende de la hora. */
  private readonly ahora = signal(Date.now());

  protected readonly fase = computed<FaseBreb>(() => {
    const p = this.pago();
    if (!p) return this.error() ? 'error' : 'preparando';
    const f = faseDeCobro(p, this.ahora());
    // Consultas rotas (3 respuestas 4xx seguidas): se dice, pero un pago ya recibido manda.
    if (this.error() && (f === 'esperando' || f === 'preparando')) return 'error';
    return f;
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
  private peticion: Subscription | null = null;
  private consulta: Subscription | null = null;
  private fallos4xx = 0;
  private pagadoDesde: number | null = null;
  private avisoEmitido = false;
  private cerrado = false;
  private qrDe: string | null = null;

  /**
   * Las facturas con su total, como texto («41:69999,42:27999»): cambia si cambia el juego O su
   * total (pasar a anual, volver a mensual, cambiar de plan), no si llegan objetos iguales nuevos.
   */
  private readonly claveFacturas = computed(() => claveDeFacturas(this.facturas()));
  private clavePreparada: string | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.soltarTodo());
    this.igualarQrAlTexto();
    // Un cobro por juego de facturas y total: al montar y de nuevo solo si cambia alguno.
    effect(() => {
      const clave = this.claveFacturas();
      if (clave === this.clavePreparada) return;
      this.clavePreparada = clave;
      untracked(() => this.preparar(true));
    });
  }

  /**
   * En escritorio (panel en línea) el QR va a la derecha y mide lo mismo que la columna de texto,
   * desde «Transfiere exactamente» hasta el paso 3 (pedido del dueño, 2026-12-06). CSS no puede
   * atar el ancho de una columna al alto de la otra, así que se mide el texto y el lado del QR va
   * en `--pb-qr-lado`. En el celular (una columna) no se toca: manda el tamaño por defecto.
   */
  private igualarQrAlTexto(): void {
    if (!isPlatformBrowser(this.platformId) || typeof ResizeObserver === 'undefined') return;
    const raiz = this.host.nativeElement;
    const medir = () => {
      const monto = raiz.querySelector<HTMLElement>('.pb--en-linea .pb__monto');
      const pasos = raiz.querySelector<HTMLElement>('.pb--en-linea .pb__pasos');
      const fig = raiz.querySelector<HTMLElement>('.pb--en-linea .pb__qr');
      const pie = fig?.querySelector<HTMLElement>('figcaption');
      // Solo con el QR al lado del texto (la rejilla de dos columnas del contenedor ancho).
      const alLado =
        !!monto && !!fig && fig.getBoundingClientRect().left > monto.getBoundingClientRect().left;
      if (!monto || !pasos || !fig || !alLado) {
        raiz.style.removeProperty('--pb-qr-lado');
        return;
      }
      const alto = pasos.getBoundingClientRect().bottom - monto.getBoundingClientRect().top;
      const estilo = getComputedStyle(fig);
      const relleno = parseFloat(estilo.paddingTop) + parseFloat(estilo.paddingBottom);
      const borde = parseFloat(estilo.borderTopWidth) + parseFloat(estilo.borderBottomWidth);
      const resto = (pie?.getBoundingClientRect().height ?? 0) + parseFloat(estilo.rowGap || '0');
      const lado = Math.round(Math.min(340, Math.max(160, alto - relleno - borde - resto)));
      raiz.style.setProperty('--pb-qr-lado', `${lado}px`);
    };
    const observador = new ResizeObserver(() => requestAnimationFrame(medir));
    observador.observe(raiz);
    // El texto aparece y cambia con la fase (y el aviso del descuento): se vuelve a medir.
    const mutaciones = new MutationObserver(() => requestAnimationFrame(medir));
    mutaciones.observe(raiz, { childList: true, subtree: true });
    this.destroyRef.onDestroy(() => {
      observador.disconnect();
      mutaciones.disconnect();
    });
  }

  private idsFacturas(): number[] {
    return this.facturas()
      .map((f) => f.id_factura)
      .filter((id): id is number => typeof id === 'number' && id > 0);
  }

  /**
   * Pide el cobro (o reutiliza el vivo con las mismas facturas) y arranca el sondeo.
   * `primeraVez`: solo al abrir se reutiliza el `previo`; «Preparar de nuevo» siempre pregunta.
   */
  protected preparar(primeraVez = false): void {
    if (!isPlatformBrowser(this.platformId) || this.cerrado) return;
    const ids = this.idsFacturas();
    if (!ids.length) {
      this.error.set('No encontramos las facturas a pagar.');
      return;
    }

    this.detenerSondeo();
    this.peticion?.unsubscribe();
    this.pago.set(null);
    this.error.set(null);
    this.esperaAgotada.set(false);
    this.fallos4xx = 0;
    this.pagadoDesde = null;
    this.avisoEmitido = false;

    const previo = primeraVez ? this.previo() : null;
    // El previo sirve solo si cobra lo que hoy valen las facturas (si no, pasó a anual o cambió de plan).
    const total = sumaTotales(this.facturas());
    if (
      previo &&
      mismasFacturas(previo.id_facturas, ids) &&
      Math.round(Number(previo.total_facturas)) === total
    ) {
      const f = faseDeCobro(previo);
      if (f === 'esperando' || f === 'aplicando') {
        this.aplicar(previo);
        this.consultar();
        return;
      }
    }

    this.peticion = this.api
      .iniciarBreb(ids)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          if (this.cerrado) return;
          this.preparado.emit(p);
          this.aplicar(p);
        },
        error: (err) => {
          if (this.cerrado) return;
          this.error.set(err?.error?.message ?? 'No pudimos preparar el pago por Bre-B.');
          this.fallo.emit();
        },
      });
  }

  /** ¿Sigue preguntando? Lo leen las pruebas y la pantalla («Esperando tu transferencia…»). */
  get sondeando(): boolean {
    return this.intervalo !== null;
  }

  /** Se pregunta mientras se espera la transferencia o, ya pagada, hasta verla aplicada. */
  private debePreguntar(): boolean {
    const f = this.fase();
    return f === 'esperando' || (f === 'aplicando' && !this.esperaAgotada());
  }

  private iniciarSondeo(): void {
    if (this.intervalo !== null || this.cerrado || !isPlatformBrowser(this.platformId)) return;
    this.intervalo = setInterval(() => this.consultar(), SONDEO_BREB_MS);
  }

  private detenerSondeo(): void {
    if (this.intervalo !== null) clearInterval(this.intervalo);
    this.intervalo = null;
    this.consulta?.unsubscribe();
    this.consulta = null;
  }

  private soltarTodo(): void {
    this.cerrado = true;
    this.detenerSondeo();
    this.peticion?.unsubscribe();
    this.peticion = null;
  }

  private consultar(): void {
    const p = this.pago();
    if (!p || this.consulta || this.cerrado) return;

    this.ahora.set(Date.now());
    // Pagado y sin aplicar después del tope: se deja de preguntar y se dice que tardará.
    if (
      this.fase() === 'aplicando' &&
      this.pagadoDesde !== null &&
      Date.now() - this.pagadoDesde >= ESPERA_APLICADO_MS
    ) {
      this.esperaAgotada.set(true);
    }
    // Vencido en el reloj o ya resuelto: no se pregunta más.
    if (!this.debePreguntar()) {
      this.detenerSondeo();
      return;
    }

    this.consulta = this.api
      .estadoBreb(p.id_cobro)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (nuevo) => {
          this.consulta = null;
          if (this.cerrado) return;
          this.fallos4xx = 0;
          // Cancelado porque el total cambió: no es un «venció», es «hay un monto nuevo». Se pide
          // otro cobro en silencio (el backend lo arma con el total de hoy) y la pantalla recarga.
          if (nuevo.estado === 'CANCELADO' && nuevo.motivo_cancelacion === 'TOTAL_CAMBIO') {
            this.totalCambio.emit(nuevo);
            this.preparar();
            return;
          }
          this.aplicar(nuevo);
        },
        error: (err: unknown) => {
          this.consulta = null;
          if (this.cerrado) return;
          // Un fallo suelto (señal, servidor reiniciando) no detiene nada: se reintenta en 5 s.
          // Tres 4xx seguidos sí: el cobro no es nuestro o ya no existe, y preguntar no lo arregla.
          const estado = err instanceof HttpErrorResponse ? err.status : 0;
          if (estado >= 400 && estado < 500) {
            this.fallos4xx += 1;
            if (this.fallos4xx >= MAX_FALLOS_4XX) {
              this.detenerSondeo();
              this.error.set(
                'No pudimos consultar este pago. Si ya transferiste, tranquilo: lo revisamos a mano.',
              );
            }
          }
        },
      });
  }

  private aplicar(p: PagoBreb): void {
    this.ahora.set(Date.now());
    this.pago.set(p);
    if (p.estado === 'PAGADO' && this.pagadoDesde === null) {
      this.pagadoDesde = Date.now();
      this.confirmado.emit(p);
    }
    if (p.estado === 'PAGADO' && p.aplicado && !this.avisoEmitido) {
      this.avisoEmitido = true;
      this.pagado.emit(p);
    }
    if (this.debePreguntar()) this.iniciarSondeo();
    else this.detenerSondeo();
    void this.pintarQr(p.qr);
  }

  /** El QR de la cuenta (sin monto) como imagen. La librería solo se carga en el navegador. */
  private async pintarQr(texto: string | null): Promise<void> {
    if (!texto || texto === this.qrDe || !isPlatformBrowser(this.platformId)) return;
    this.qrDe = texto;
    try {
      // `qrcode` es CommonJS: en el build de producción el import dinámico solo trae `default`
      // (en Node y en Vitest sí trae las funciones por nombre, por eso las pruebas no lo veían y
      // en producción el QR no salía, 2026-12-03).
      const modulo = await import('qrcode');
      const QR = (modulo as unknown as { default?: typeof modulo }).default ?? modulo;
      const url = await QR.toDataURL(texto, { margin: 1, width: 240, errorCorrectionLevel: 'M' });
      if (this.qrDe === texto) this.qrImagen.set(url);
    } catch {
      this.qrImagen.set(null);
    }
  }

  protected cerrarVentana(): void {
    this.soltarTodo();
    this.cerrar.emit();
  }

  protected async copiar(
    texto: string | number | null | undefined,
    que: string,
    participio = 'copiado',
  ): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || texto === null || texto === undefined) return;
    try {
      await navigator.clipboard.writeText(String(texto));
      this.toast.exito(`${que} ${participio}.`);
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
