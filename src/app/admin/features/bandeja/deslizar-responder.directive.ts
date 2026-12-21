import {
  DestroyRef,
  Directive,
  ElementRef,
  PLATFORM_ID,
  inject,
  input,
  output,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** Cuánto hay que arrastrar para que suelte «Responder». */
export const UMBRAL_RESPONDER_PX = 56;
/** Lo que hace falta moverse antes de decidir si es arrastre o desplazamiento (histéresis). */
const DECISION_PX = 10;
/** Un golpe rápido también vale, aunque no llegue al umbral (px/ms), si pasó de la mitad. */
const VELOCIDAD_GOLPE = 0.5;
/** Hasta dónde llega la burbuja como máximo: pasado el umbral, cada píxel cuesta más. */
const MAX_PX = 96;

/**
 * Lo que se ve de la burbuja para un arrastre de `dx` px: 1:1 hasta el umbral y, de ahí, con
 * resistencia creciente (rubber-band), sin pasar de `MAX_PX`. Negativo → 0: solo a la derecha.
 */
export function desplazamientoVisible(dx: number): number {
  if (dx <= 0) return 0;
  if (dx <= UMBRAL_RESPONDER_PX) return dx;
  const extra = dx - UMBRAL_RESPONDER_PX;
  const holgura = MAX_PX - UMBRAL_RESPONDER_PX;
  return UMBRAL_RESPONDER_PX + (extra * holgura) / (holgura + extra);
}

/** ¿Al soltar se responde? Por distancia, o por un golpe rápido que ya pasó de la mitad. */
export function sueltaResponde(dx: number, velocidad: number): boolean {
  return (
    dx >= UMBRAL_RESPONDER_PX || (dx >= UMBRAL_RESPONDER_PX / 2 && velocidad >= VELOCIDAD_GOLPE)
  );
}

/**
 * Deslizar un mensaje hacia la derecha para responderlo, como en WhatsApp (2026-11-20, Azgamer).
 *
 * Solo con el dedo o el lápiz: con el ratón está el botón «Responder» al pasar por encima, y un
 * arrastre con el ratón pelearía con seleccionar texto. La burbuja sigue al dedo 1:1 desde donde se
 * tocó; el desplazamiento vertical del hilo no se toca (`touch-action: pan-y` en el CSS: el
 * navegador se queda el gesto vertical y nos entrega el horizontal). La decisión se toma tras
 * `DECISION_PX`: si domina lo vertical, se suelta el gesto y es un scroll normal.
 *
 * Al cruzar el umbral el ícono se enciende y el teléfono vibra una vez (el mismo cuadro: causa y
 * efecto juntos). Al soltar vuelve con un retroceso elástico desde donde está, y si se vuelve a
 * tocar a medio camino se agarra desde ahí (interrumpible). El estilo va directo en el `transform`
 * de la burbuja y del ícono, sin señales ni detección de cambios por cada movimiento.
 */
@Directive({
  selector: '[bdjDeslizarResponder]',
  host: { '[class.bdj__msg--deslizable]': 'bdjDeslizarResponder()' },
})
export class DeslizarResponderDirective {
  /** Si este mensaje se puede responder (tiene su id de WhatsApp y no está borrado). */
  readonly bdjDeslizarResponder = input(false);
  readonly deslizarResponder = output<void>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private puntero: number | null = null;
  private x0 = 0;
  private y0 = 0;
  /** Desde dónde se agarró (si se toca a mitad del retroceso, la burbuja no salta). */
  private base = 0;
  private estado: 'quieto' | 'posible' | 'arrastrando' = 'quieto';
  private dx = 0;
  private listo = false;
  private historial: { x: number; t: number }[] = [];
  private retroceso: Animation | null = null;
  private tragarClic = false;

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const opciones = { passive: true } as const;
    const abajo = (e: PointerEvent) => this.alBajar(e);
    const mover = (e: PointerEvent) => this.alMover(e);
    const arriba = (e: PointerEvent) => this.alSoltar(e, false);
    const cancelar = (e: PointerEvent) => this.alSoltar(e, true);
    // El clic que sigue a un arrastre no debe abrir la foto ni ir a la cita.
    const clic = (e: MouseEvent) => {
      if (!this.tragarClic) return;
      this.tragarClic = false;
      e.preventDefault();
      e.stopPropagation();
    };
    this.el.addEventListener('pointerdown', abajo, opciones);
    this.el.addEventListener('pointermove', mover, opciones);
    this.el.addEventListener('pointerup', arriba, opciones);
    this.el.addEventListener('pointercancel', cancelar, opciones);
    this.el.addEventListener('click', clic, true);
    inject(DestroyRef).onDestroy(() => {
      this.el.removeEventListener('pointerdown', abajo);
      this.el.removeEventListener('pointermove', mover);
      this.el.removeEventListener('pointerup', arriba);
      this.el.removeEventListener('pointercancel', cancelar);
      this.el.removeEventListener('click', clic, true);
      this.retroceso?.cancel();
    });
  }

  private alBajar(e: PointerEvent): void {
    // Un segundo dedo no roba el gesto; el ratón usa el botón «Responder».
    if (!this.bdjDeslizarResponder() || e.pointerType === 'mouse' || this.puntero !== null) return;
    this.puntero = e.pointerId;
    this.x0 = e.clientX;
    this.y0 = e.clientY;
    this.estado = 'posible';
    this.dx = 0;
    this.listo = false;
    this.tragarClic = false;
    this.historial = [{ x: e.clientX, t: e.timeStamp }];
    // Interrumpible: si estaba volviendo, se agarra desde donde está, no desde cero.
    this.base = 0;
    if (this.retroceso) {
      this.base = this.desplazamientoActual();
      this.retroceso.cancel();
      this.retroceso = null;
      this.pintar(this.base);
    }
  }

  private alMover(e: PointerEvent): void {
    if (e.pointerId !== this.puntero) return;
    const dx = e.clientX - this.x0;
    const dy = e.clientY - this.y0;
    if (this.estado === 'posible') {
      if (Math.abs(dy) > DECISION_PX && Math.abs(dy) >= Math.abs(dx)) {
        this.reiniciar(); // Es un scroll: se le deja al navegador.
        if (this.base) this.volver(); // Se agarró a mitad del retroceso: que termine de volver.
        return;
      }
      if (dx > DECISION_PX && dx > Math.abs(dy) * 1.5) {
        this.estado = 'arrastrando';
        // Se descuenta la histéresis: la burbuja arranca pegada al dedo, sin brinco.
        this.x0 += DECISION_PX;
        try {
          this.el.setPointerCapture(e.pointerId);
        } catch {
          /* el puntero ya no existe */
        }
      } else {
        return;
      }
    }
    this.dx = Math.max(0, this.base + e.clientX - this.x0);
    this.historial.push({ x: e.clientX, t: e.timeStamp });
    if (this.historial.length > 5) this.historial.shift();
    this.pintar(desplazamientoVisible(this.dx));

    const ahoraListo = this.dx >= UMBRAL_RESPONDER_PX;
    if (ahoraListo !== this.listo) {
      this.listo = ahoraListo;
      this.icono()?.classList.toggle('bdj__msg-deslizar--listo', ahoraListo);
      if (ahoraListo) navigator.vibrate?.(10);
    }
  }

  private alSoltar(e: PointerEvent, cancelado: boolean): void {
    if (e.pointerId !== this.puntero) return;
    const arrastraba = this.estado === 'arrastrando';
    const responde = arrastraba && !cancelado && sueltaResponde(this.dx, this.velocidad());
    this.reiniciar();
    if (!arrastraba) {
      if (this.base) this.volver();
      return;
    }
    this.tragarClic = true;
    setTimeout(() => (this.tragarClic = false), 350);
    this.volver();
    if (responde) this.deslizarResponder.emit();
  }

  /** px/ms de los últimos movimientos: un golpe rápido cuenta aunque no llegue al umbral. */
  private velocidad(): number {
    const h = this.historial;
    if (h.length < 2) return 0;
    const a = h[0];
    const b = h[h.length - 1];
    const t = b.t - a.t;
    return t > 0 ? (b.x - a.x) / t : 0;
  }

  private reiniciar(): void {
    this.puntero = null;
    this.estado = 'quieto';
    this.icono()?.classList.remove('bdj__msg-deslizar--listo');
  }

  /** La burbuja vuelve a su sitio desde donde está, con un leve rebote. */
  private volver(): void {
    const desde = this.desplazamientoActual();
    const icono = this.icono();
    const reducir =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!desde || reducir || typeof this.el.animate !== 'function') {
      this.pintar(0);
      return;
    }
    const opciones: KeyframeAnimationOptions = {
      duration: 320,
      // Ease-out fuerte con un pequeño sobrepaso: el retroceso elástico de WhatsApp.
      easing: 'cubic-bezier(0.34, 1.36, 0.64, 1)',
    };
    this.pintar(0);
    const anim = this.el.animate(
      [{ transform: `translateX(${desde}px)` }, { transform: 'translateX(0)' }],
      opciones,
    );
    icono?.animate(
      [
        {
          transform: `translate(${-desde}px, -50%) scale(${this.escalaIcono(desde)})`,
          opacity: this.opacidadIcono(desde),
        },
        { transform: 'translate(0, -50%) scale(0.6)', opacity: 0 },
      ],
      { duration: 180, easing: 'ease-out' },
    );
    this.retroceso = anim;
    anim.onfinish = () => {
      if (this.retroceso === anim) this.retroceso = null;
    };
  }

  private pintar(px: number): void {
    this.el.style.transform = px ? `translateX(${px}px)` : '';
    const icono = this.icono();
    if (!icono) return;
    // El ícono se queda quieto en pantalla mientras la burbuja se aleja de él.
    icono.style.transform = px ? `translate(${-px}px, -50%) scale(${this.escalaIcono(px)})` : '';
    icono.style.opacity = px ? String(this.opacidadIcono(px)) : '';
  }

  private escalaIcono(px: number): number {
    return 0.6 + 0.4 * Math.min(1, px / UMBRAL_RESPONDER_PX);
  }

  private opacidadIcono(px: number): number {
    // Aparece cuando ya hay sitio para él: no se monta sobre el texto de la burbuja.
    return Math.max(0, Math.min(1, (px - 16) / (UMBRAL_RESPONDER_PX - 16)));
  }

  private desplazamientoActual(): number {
    const t = getComputedStyle(this.el).transform;
    if (!t || t === 'none') return 0;
    try {
      return new DOMMatrixReadOnly(t).m41;
    } catch {
      return 0;
    }
  }

  private icono(): HTMLElement | null {
    return this.el.querySelector<HTMLElement>(':scope > .bdj__msg-deslizar');
  }
}
