import {
  DestroyRef,
  Directive,
  ElementRef,
  OnInit,
  PLATFORM_ID,
  inject,
  input,
  output,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** Lo que se puede enfocar con Tab dentro de un modal. */
const ENFOCABLES = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Los campos que reciben el foco al abrir, si los hay (antes que la X de cerrar). */
const CAMPOS =
  'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

/**
 * ModalTecladoDirective — el teclado y el foco de TODOS los modales del panel (2026-12-06).
 *
 * Vive en `<app-modal-cabecera>` (la cabecera común), así que basta con que un modal la use para
 * que:
 *  - **Esc** pida cerrarlo (lo mismo que su X), salvo con un guardado en curso (`bloqueado`).
 *  - **El foco entre** al abrir: al primer campo, o a la tarjeta si no hay campos (nunca a la X:
 *    un Enter de más cerraría el modal).
 *  - **Tab y Mayús+Tab den la vuelta** dentro de la tarjeta (el foco no se escapa a la página).
 *  - **Al cerrar, el foco vuelva** al botón que lo abrió, si sigue en la página.
 *
 * Solo el modal de ARRIBA atiende (pila): un modal abierto encima de otro no cierra los dos.
 *
 * El clic en el fondo lo escucha cada plantilla en su `.es-modal` (`(click)` con la tarjeta
 * parando la propagación, o comparando `$event.target === $event.currentTarget`): ahí se sabe si
 * hay un guardado en curso y qué hacer. La directiva no lo escucha para no cerrar dos veces.
 *
 * Un `<dialog>` nativo abierto con `showModal()` ya hace casi todo esto solo: ahí la directiva solo
 * pasa el foco inicial de la X al primer campo (Portal del contador, 2026-12-06). Si la plantilla también escucha `(keydown.escape)` en el fondo, no se llama dos veces: el
 * Esc se atiende en la tarjeta y no sigue subiendo.
 */
@Directive({
  selector: '[appModalTeclado]',
  standalone: true,
})
export class ModalTecladoDirective implements OnInit {
  /** Con algo guardándose, ni Esc ni el fondo cierran. */
  readonly bloqueado = input(false);
  /** Pide cerrar el modal (la cabecera lo conecta con su `cerrar`). */
  readonly pedirCierre = output<void>();

  private static readonly pila: ModalTecladoDirective[] = [];

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  private tarjeta: HTMLElement | null = null;
  private abridor: HTMLElement | null = null;

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const el = this.host.nativeElement as HTMLElement;
    const tarjeta = el.closest<HTMLElement>('[role="dialog"], [role="alertdialog"], dialog');
    // El <dialog> nativo ya atrapa el foco, cierra con Esc y devuelve el foco. Lo único que no
    // hace a gusto: `showModal()` enfoca lo primero enfocable, que es la X de la cabecera (un Enter
    // de más cerraría el modal). Al abrirse, el foco pasa al primer campo si lo hay.
    if (tarjeta?.tagName === 'DIALOG') {
      this.vigilarDialogo(tarjeta as HTMLDialogElement);
      return;
    }
    if (!tarjeta) return;
    this.tarjeta = tarjeta;

    const activo = document.activeElement;
    this.abridor = activo instanceof HTMLElement && activo !== document.body ? activo : null;

    // Un clic en una zona sin nada enfocable de la tarjeta deja el foco en ella, no en el body.
    if (!tarjeta.hasAttribute('tabindex')) tarjeta.setAttribute('tabindex', '-1');

    ModalTecladoDirective.pila.push(this);
    tarjeta.addEventListener('keydown', this.alTeclear);
    document.addEventListener('keydown', this.alTeclearFuera);

    // Tras pintar: el contenido del modal (campos, botones) ya existe.
    queueMicrotask(() => this.enfocarInicio());

    this.destroyRef.onDestroy(() => this.soltar());
  }

  private vigilarDialogo(d: HTMLDialogElement): void {
    if (typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
      if (!d.open) return;
      // Tras pintar: el contenido que depende de la apertura ya existe.
      queueMicrotask(() => {
        const activo = document.activeElement;
        if (activo instanceof HTMLElement && activo.matches(CAMPOS) && d.contains(activo)) return;
        const campo = [...d.querySelectorAll<HTMLElement>(CAMPOS)].find((e) => this.visible(e));
        campo?.focus({ preventScroll: true });
      });
    });
    obs.observe(d, { attributes: true, attributeFilter: ['open'] });
    this.destroyRef.onDestroy(() => obs.disconnect());
  }

  private esElDeArriba(): boolean {
    const pila = ModalTecladoDirective.pila;
    return pila[pila.length - 1] === this;
  }

  private enfocarInicio(): void {
    const t = this.tarjeta;
    if (!t || !t.isConnected || t.contains(document.activeElement)) return;
    const campo = [...t.querySelectorAll<HTMLElement>(CAMPOS)].find((e) => this.visible(e));
    (campo ?? t).focus({ preventScroll: true });
  }

  private visible(e: HTMLElement): boolean {
    // `checkVisibility` en el navegador; donde no existe (pruebas), basta con no estar oculto.
    return typeof e.checkVisibility === 'function'
      ? e.checkVisibility({ visibilityProperty: true })
      : !e.closest('[hidden]');
  }

  private pedir(): void {
    if (this.bloqueado()) return;
    this.pedirCierre.emit();
  }

  private readonly alTeclear = (ev: KeyboardEvent): void => {
    if (!this.esElDeArriba()) return;
    if (ev.key === 'Escape') {
      // No sigue subiendo: un `(keydown.escape)` en el fondo no cierra otra vez.
      ev.stopPropagation();
      ev.preventDefault();
      this.pedir();
      return;
    }
    if (ev.key === 'Tab') this.atrapar(ev);
  };

  /** Esc con el foco fuera de la tarjeta (p. ej. tras pulsar el fondo sin cerrar). */
  private readonly alTeclearFuera = (ev: KeyboardEvent): void => {
    if (!this.esElDeArriba() || !this.tarjeta) return;
    if (this.tarjeta.contains(ev.target as Node)) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      this.pedir();
    } else if (ev.key === 'Tab') {
      // El foco se había ido fuera: vuelve dentro.
      ev.preventDefault();
      this.enfocarInicio();
    }
  };

  private atrapar(ev: KeyboardEvent): void {
    const t = this.tarjeta!;
    const lista = [...t.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((e) => this.visible(e));
    if (!lista.length) {
      ev.preventDefault();
      t.focus();
      return;
    }
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    const activo = document.activeElement;
    if (ev.shiftKey && (activo === primero || activo === t)) {
      ev.preventDefault();
      ultimo.focus();
    } else if (!ev.shiftKey && activo === ultimo) {
      ev.preventDefault();
      primero.focus();
    }
  }

  private soltar(): void {
    const pila = ModalTecladoDirective.pila;
    const i = pila.indexOf(this);
    if (i >= 0) pila.splice(i, 1);
    this.tarjeta?.removeEventListener('keydown', this.alTeclear);
    document.removeEventListener('keydown', this.alTeclearFuera);
    // El foco vuelve a quien abrió el modal, si sigue en la página y el foco quedó huérfano.
    const abridor = this.abridor;
    if (abridor) {
      queueMicrotask(() => {
        const a = document.activeElement;
        const huerfano = !a || a === document.body || !(a as HTMLElement).isConnected;
        if (abridor.isConnected && huerfano) abridor.focus({ preventScroll: true });
      });
    }
  }
}
