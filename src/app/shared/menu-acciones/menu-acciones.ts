import { signal } from '@angular/core';

/**
 * Menú «Más acciones» de una fila (rediseño 2026-12, tanda 2).
 *
 * El mismo comportamiento que el menú de Negocios, sacado a una clase para no copiarlo en cada
 * pantalla: UN solo menú por página, con `position: fixed` junto al botón «···» que lo abrió (dentro
 * de una tabla desplazable uno absoluto quedaba recortado). Flechas, Inicio y Fin recorren las
 * opciones; Escape cierra y devuelve el foco al botón; un clic fuera, Tab, desplazar la página o
 * cambiar el tamaño de la ventana lo cierran.
 *
 * Uso en el componente:
 *   protected readonly menu = new MenuAcciones('usr-menu');
 *   host: { '(document:pointerdown)': 'menu.clicFuera($event)', '(window:resize)': 'menu.cerrar(false)' }
 * y en la plantilla el contenedor lleva `id` igual al de la clase, `role="menu"`,
 * `[style.top.px]`, `[style.left.px]` y `(keydown)="menu.tecla($event)"`.
 */
export class MenuAcciones {
  /** Fila del menú abierto y dónde se pinta. `null` = cerrado. */
  readonly abierto = signal<{ id: number; top: number; left: number; arriba: boolean } | null>(
    null,
  );

  private boton: HTMLElement | null = null;
  private readonly alDesplazar = () => this.cerrar(false);

  /**
   * @param idMenu `id` del contenedor del menú en la plantilla.
   * @param ancho  ancho del menú en px (el de `.es-menu--fijo`).
   */
  constructor(
    private readonly idMenu: string,
    private readonly ancho = 240,
  ) {}

  /** ¿Está abierto el menú de esta fila? */
  esDe(id: number): boolean {
    return this.abierto()?.id === id;
  }

  /**
   * Abre (o cierra, si ya era el suyo) el menú de la fila `id`.
   * @param opciones cuántas opciones tiene, para decidir si cabe debajo del botón.
   */
  alternar(id: number, ev: Event, opciones: number, foco: 'primero' | 'ultimo' = 'primero'): void {
    if (this.esDe(id)) {
      this.cerrar(true);
      return;
    }
    const boton = ev.currentTarget as HTMLElement;
    this.boton = boton;
    const r = boton.getBoundingClientRect();
    const alto = opciones * 38 + 21;
    const abajoCabe = r.bottom + 4 + alto <= window.innerHeight - 8;
    this.abierto.set({
      id,
      left: Math.max(8, Math.min(r.right - this.ancho, window.innerWidth - this.ancho - 8)),
      top: abajoCabe ? r.bottom + 4 : Math.max(8, r.top - 4 - alto),
      arriba: !abajoCabe,
    });
    window.addEventListener('scroll', this.alDesplazar, { capture: true, once: true });
    setTimeout(() => {
      const lista = this.items();
      (foco === 'ultimo' ? lista[lista.length - 1] : lista[0])?.focus();
    });
  }

  /** En el botón «···»: flecha abajo abre en la primera opción; flecha arriba, en la última. */
  teclaBoton(id: number, ev: KeyboardEvent, opciones: number): void {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    ev.preventDefault();
    if (!this.esDe(id)) {
      this.alternar(id, ev, opciones, ev.key === 'ArrowUp' ? 'ultimo' : 'primero');
    }
  }

  /** Teclado dentro del menú. */
  tecla(ev: KeyboardEvent): void {
    const lista = this.items();
    const i = lista.indexOf(document.activeElement as HTMLElement);
    let destino: number;
    switch (ev.key) {
      case 'ArrowDown':
        destino = (i + 1) % lista.length;
        break;
      case 'ArrowUp':
        destino = i <= 0 ? lista.length - 1 : i - 1;
        break;
      case 'Home':
        destino = 0;
        break;
      case 'End':
        destino = lista.length - 1;
        break;
      case 'Escape':
        ev.preventDefault();
        this.cerrar(true);
        return;
      case 'Tab':
        this.cerrar(false);
        return;
      default:
        return;
    }
    ev.preventDefault();
    lista[destino]?.focus();
  }

  cerrar(devolverFoco: boolean): void {
    if (!this.abierto()) return;
    this.abierto.set(null);
    window.removeEventListener('scroll', this.alDesplazar, { capture: true });
    if (devolverFoco) this.boton?.focus();
  }

  clicFuera(ev: Event): void {
    if (!this.abierto()) return;
    const t = ev.target as Node;
    if (document.getElementById(this.idMenu)?.contains(t) || this.boton?.contains(t)) return;
    this.cerrar(false);
  }

  private items(): HTMLElement[] {
    return Array.from(
      document.querySelectorAll<HTMLElement>(`#${this.idMenu} [role="menuitem"]:not(:disabled)`),
    );
  }
}
