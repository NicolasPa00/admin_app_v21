import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { ChevronDown, Search } from '../../core/icons/phosphor';

/** Hasta cuántos negocios se muestran como tira de fichas; con más, campo con buscador. */
export const MAX_FICHAS_SELECTOR = 6;

/** Estado que pinta el punto de color de cada negocio. `neutro` = sin dato o sin importancia. */
export type EstadoNegocioSelector = 'ok' | 'aviso' | 'error' | 'neutro';

export interface NegocioSelector {
  id: number;
  nombre: string;
  estado?: EstadoNegocioSelector;
  /** Cuántas cosas esperan en ese negocio (cobros pendientes, conversaciones…). 0 o vacío = nada. */
  contador?: number;
  /** Lo que dice el punto, en palabras: tooltip y texto para lectores de pantalla. */
  titulo?: string;
  /** El estado pide actuar ya: en la lista con buscador su sello va relleno (`--accion`). */
  urgente?: boolean;
}

/**
 * SelectorNegocioComponent — elegir de qué negocio se habla, en todas las pantallas del panel.
 *
 * Es el único formato para esto: antes cada sección tenía el suyo (un `<select>`, un `<select>`
 * más una pastilla de estado, chips…) y el mismo gesto se veía distinto según dónde se hiciera.
 * Un chip por negocio con su punto de estado; se desplazan en horizontal si no caben.
 *
 * Con uno o ningún negocio **no pinta nada**: no hay nada que elegir.
 *
 * Con MÁS de `MAX_FICHAS_SELECTOR` (6) negocios la tira dejaba los últimos escondidos a la
 * derecha. Ahí se muestra como un campo desplegable con buscador (rediseño 2026-12, aprobado por
 * el dueño): el campo dice el negocio elegido y «N negocios»; la lista tiene «Buscar negocio…» y
 * cada negocio con su punto y su sello. Patrón combobox de WAI-ARIA: el campo de búsqueda es el
 * `combobox`, la opción activa se anuncia con `aria-activedescendant`; flechas, Inicio/Fin,
 * Intro elige, Escape cierra y devuelve el foco al campo, y un clic fuera cierra.
 *
 * Accesibilidad: patrón WAI-ARIA de tablist. Solo el chip activo entra en el orden del tabulador y
 * los demás se alcanzan con las flechas, Inicio y Fin (que además eligen, como en cualquier
 * tablist de activación automática). Si el contenido de debajo es un panel de cada negocio,
 * `conPanel` enlaza cada chip con `<idBase>-panel-<id>`; quien lo use es quien pone ese `id`.
 *
 * Solo tokens `--color-*` del tema.
 */
@Component({
  selector: 'app-selector-negocio',
  standalone: true,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ ChevronDown, Search }),
    },
  ],
  host: {
    '(document:pointerdown)': 'fuera($event)',
  },
  template: `
    <!-- Más de 6 negocios: campo con buscador. De 2 a 6: tira de fichas (ver «envolver»). -->
    @if (negocios().length > max) {
      <div class="snc">
        <button
          #campo
          type="button"
          class="snc__campo"
          aria-haspopup="listbox"
          [attr.aria-expanded]="abierta()"
          [attr.aria-controls]="abierta() ? idBase() + '-lista' : null"
          [attr.aria-label]="
            etiqueta() +
            ': ' +
            (elegido()?.nombre ?? 'ninguno') +
            ', ' +
            negocios().length +
            ' negocios'
          "
          (click)="alternar()"
          (keydown)="teclaCampo($event)"
        >
          <span class="snc__rotulo" aria-hidden="true">Negocio:</span>
          @if (elegido(); as e) {
            <span
              [class]="'sn__punto sn__punto--' + (e.estado ?? 'neutro')"
              aria-hidden="true"
            ></span>
            <span class="snc__nombre">{{ e.nombre }}</span>
          }
          <span class="snc__total num" aria-hidden="true">{{ negocios().length }} negocios</span>
          <lucide-icon name="chevron-down" [size]="16" class="snc__flecha" aria-hidden="true" />
        </button>

        @if (abierta()) {
          <div class="snc__pop es-menu">
            <div class="snc__buscar">
              <lucide-icon name="search" [size]="16" aria-hidden="true" />
              <input
                #buscador
                type="search"
                class="snc__input"
                role="combobox"
                placeholder="Buscar negocio…"
                aria-label="Buscar negocio"
                aria-autocomplete="list"
                aria-expanded="true"
                autocomplete="off"
                [attr.aria-controls]="idBase() + '-lista'"
                [attr.aria-activedescendant]="
                  activa() !== null ? idBase() + '-op-' + activa() : null
                "
                [value]="filtro()"
                (input)="escribir($event)"
                (keydown)="teclaLista($event)"
              />
            </div>
            <ul
              class="snc__lista"
              role="listbox"
              [id]="idBase() + '-lista'"
              [attr.aria-label]="etiqueta()"
            >
              @for (n of filtrados(); track n.id) {
                <li
                  role="option"
                  class="snc__op"
                  [id]="idBase() + '-op-' + n.id"
                  [class.is-activa]="n.id === activa()"
                  [class.is-elegida]="n.id === seleccionado()"
                  [attr.aria-selected]="n.id === seleccionado()"
                  (pointerdown)="$event.preventDefault()"
                  (pointermove)="activa.set(n.id)"
                  (click)="elegir(n.id)"
                >
                  <span
                    [class]="'sn__punto sn__punto--' + (n.estado ?? 'neutro')"
                    aria-hidden="true"
                  ></span>
                  <span class="snc__op-nombre">{{ n.nombre }}</span>
                  @if (n.contador) {
                    <span class="sn__num" [attr.aria-label]="n.contador + ' pendientes'">{{
                      n.contador
                    }}</span>
                  }
                  @if (n.titulo) {
                    <span [class]="claseSello(n)">{{ n.titulo }}</span>
                  }
                </li>
              } @empty {
                <li class="snc__vacio" role="presentation">
                  Ningún negocio coincide con «{{ filtro() }}».
                </li>
              }
            </ul>
          </div>
        }
      </div>
    } @else if (negocios().length > 1) {
      <div
        class="sn"
        [class.sn--envuelve]="envolver()"
        role="tablist"
        [attr.aria-label]="etiqueta()"
        (keydown)="tecla($event)"
      >
        @for (n of negocios(); track n.id) {
          <button
            type="button"
            role="tab"
            class="sn__tab"
            [id]="idBase() + '-tab-' + n.id"
            [class.is-on]="n.id === seleccionado()"
            [attr.aria-selected]="n.id === seleccionado()"
            [attr.aria-controls]="conPanel() ? idBase() + '-panel-' + n.id : null"
            [attr.tabindex]="n.id === activoId() ? 0 : -1"
            [attr.title]="n.titulo ?? null"
            (click)="cambiar.emit(n.id)"
          >
            <span
              [class]="'sn__punto sn__punto--' + (n.estado ?? 'neutro')"
              aria-hidden="true"
            ></span>
            <span class="sn__nombre">{{ n.nombre }}</span>
            @if (n.titulo) {
              <span class="sn__sr">, {{ n.titulo }}</span>
            }
            @if (n.contador) {
              <span class="sn__num" [attr.aria-label]="n.contador + ' pendientes'">{{
                n.contador
              }}</span>
            }
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    /* Una fila que se desplaza en horizontal si hay muchos negocios. */
    .sn {
      /* Contiene el texto oculto (.sn__sr, absoluto) de cada ficha: sin esto se escapaba de la
         barra desplazable y ensanchaba la página en el celular (Mis pagos, WhatsApp, 2026-10-14). */
      position: relative;
      display: flex;
      gap: 0.5rem;
      overflow-x: auto;
      /* 4 px de aire alrededor (y el mismo margen negativo) para que el anillo de foco no se
         recorte en la barra desplazable. El alto total no cambia: la bandeja lo resta. */
      padding: 0.25rem;
      margin: -0.25rem -0.25rem 0;
      scrollbar-width: thin;
      -webkit-overflow-scrolling: touch;
      /* Rediseño 2026-12: mientras queden fichas a la derecha, el borde se desvanece (40 px). Lo
         mueve el propio desplazamiento; si todas caben, o al llegar al final, no hay desvanecido. */
      mask-image: linear-gradient(to left, transparent 0, black var(--sn-fade));
    }
    @property --sn-fade {
      syntax: '<length>';
      inherits: false;
      initial-value: 0px;
    }
    @keyframes sn-fade {
      from {
        --sn-fade: 40px;
      }
      to {
        --sn-fade: 0px;
      }
    }
    @supports (animation-timeline: scroll()) {
      .sn {
        animation: sn-fade linear both;
        animation-timeline: scroll(self inline);
      }
    }

    /* En escritorio, con \`envolver\`: varias líneas, sin desplazamiento ni desvanecido. En el
       celular sigue desplazándose con el borde desvanecido. */
    @media (min-width: 900px) {
      .sn.sn--envuelve {
        flex-wrap: wrap;
        overflow-x: visible;
        mask-image: none;
        animation: none;
      }
    }

    /* Alto fijo: otras pantallas (la bandeja) restan exactamente este alto de su propio tamaño. */
    .sn__tab {
      display: inline-flex;
      flex: none;
      align-items: center;
      box-sizing: border-box;
      gap: 0.5rem;
      min-height: 2.5rem;
      max-width: 16rem;
      padding: 0 0.9rem;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-pieza, 6px);
      background: var(--color-surface);
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 600;
      cursor: pointer;
      transition:
        border-color 0.15s,
        color 0.15s,
        background 0.15s;
    }
    @media (hover: hover) and (pointer: fine) {
      .sn__tab:hover:not(.is-on) {
        border-color: var(--color-border-strong);
        background: var(--color-surface-hover);
        color: var(--color-text-primary);
      }
    }
    .sn__tab:focus-visible {
      outline: none;
      box-shadow: var(--focus-ring);
    }
    /* El elegido, en azul noche (como los filtros de la opción B): se ve de lejos cuál es. */
    .sn__tab.is-on {
      border-color: var(--color-sidebar-bg);
      background: var(--color-sidebar-bg);
      color: var(--color-sidebar-text-strong);
    }
    /* El punto de estado se despega del azul noche con un anillo claro. */
    .sn__tab.is-on .sn__punto {
      box-shadow: 0 0 0 2px var(--color-sidebar-text);
    }

    .sn__nombre {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .sn__punto {
      flex: none;
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 50%;
      background: var(--color-text-muted);
    }
    .sn__punto--ok {
      background: var(--color-success);
    }
    .sn__punto--aviso {
      background: var(--color-warning);
    }
    .sn__punto--error {
      background: var(--color-error);
    }

    .sn__num {
      display: inline-grid;
      place-items: center;
      flex: none;
      min-width: 1.25rem;
      height: 1.25rem;
      padding: 0 0.3rem;
      border-radius: var(--radius-pieza, 6px);
      background: var(--color-primary);
      color: var(--color-on-primary);
      font-size: 0.7rem;
      font-variant-numeric: tabular-nums;
    }

    /* Solo para lectores de pantalla: lo que el punto dice con color. */
    .sn__sr {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    /* ── Más de 6 negocios: campo desplegable con buscador ──
       Mismo alto total que la tira (40 px + el aire del anillo de foco): la bandeja lo resta. */
    .snc {
      position: relative;
      max-width: 28rem;
      padding: 0.25rem;
      margin: -0.25rem -0.25rem 0;
    }
    .snc__campo {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      width: 100%;
      min-height: 2.5rem;
      padding: 0 0.75rem;
      border: 0;
      border-radius: var(--radius-pieza, 6px);
      background: var(--color-surface);
      box-shadow: inset 0 0 0 1px var(--color-border-strong);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 600;
      text-align: left;
      cursor: pointer;
      transition: box-shadow 0.15s;
    }
    @media (hover: hover) and (pointer: fine) {
      .snc__campo:hover {
        box-shadow: inset 0 0 0 1px var(--color-primary-light);
      }
    }
    .snc__campo:focus-visible {
      outline: none;
      box-shadow:
        inset 0 0 0 1px var(--color-border-strong),
        var(--focus-ring);
    }
    .snc__campo[aria-expanded='true'] {
      box-shadow: inset 0 0 0 1px var(--color-primary);
    }
    .snc__rotulo {
      flex: none;
      font-weight: 500;
      color: var(--color-text-muted);
    }
    .snc__nombre {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .snc__total {
      flex: none;
      margin-left: auto;
      font-size: 0.75rem;
      font-weight: 500;
      color: var(--color-text-muted);
    }
    /* En un celular angosto el nombre elegido es lo que importa: «Negocio:» y «N negocios» se
       ocultan a la vista (el lector de pantalla ya los oye en la etiqueta del campo). */
    @media (max-width: 400px) {
      .snc__rotulo,
      .snc__total {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
    .snc__flecha {
      flex: none;
      color: var(--color-text-secondary);
      transition: transform 200ms var(--ease-out);
    }
    .snc__campo[aria-expanded='true'] .snc__flecha {
      transform: rotate(180deg);
    }

    .snc__pop {
      position: absolute;
      z-index: 30;
      top: calc(100% + 2px);
      left: 0.25rem;
      right: 0.25rem;
      transform-origin: top left;
    }
    .snc__buscar {
      position: relative;
      display: flex;
      align-items: center;
      margin-bottom: 4px;
    }
    .snc__buscar lucide-icon {
      position: absolute;
      left: 10px;
      color: var(--color-text-muted);
      pointer-events: none;
    }
    .snc__input {
      width: 100%;
      height: 2.25rem;
      padding: 0 10px 0 34px;
      border: 0;
      border-radius: var(--radius-pieza, 6px);
      background: var(--color-surface-sunken);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.875rem;
    }
    .snc__input::placeholder {
      color: var(--color-text-muted);
    }
    /* La equis azul del navegador desentona; Escape ya cierra y borrar es borrar. */
    .snc__input::-webkit-search-cancel-button {
      appearance: none;
    }
    .snc__input:focus-visible {
      outline: none;
      box-shadow: inset 0 0 0 1px var(--color-primary);
    }
    .snc__lista {
      display: grid;
      gap: 2px;
      max-height: min(20rem, 55vh);
      margin: 0;
      padding: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      list-style: none;
    }
    .snc__op {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 2.25rem;
      padding: 0 10px;
      border-radius: var(--radius-pieza, 6px);
      font-size: 0.875rem;
      color: var(--color-text-primary);
      cursor: pointer;
    }
    .snc__op.is-activa {
      background: var(--color-surface-sunken);
    }
    .snc__op.is-elegida {
      font-weight: 650;
    }
    .snc__op-nombre {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .snc__op .es-sello {
      margin-left: auto;
      min-height: 20px;
      font-size: 0.75rem;
    }
    .snc__op .sn__num + .es-sello {
      margin-left: 0;
    }
    .snc__op .sn__num {
      margin-left: auto;
    }
    .snc__vacio {
      padding: 0.5rem 10px;
      font-size: 0.875rem;
      color: var(--color-text-secondary);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectorNegocioComponent {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly platformId = inject(PLATFORM_ID);

  readonly negocios = input.required<NegocioSelector[]>();
  readonly seleccionado = input<number | null>(null);
  /** Prefijo de los `id` de chips y paneles; cambiarlo si hay dos selectores en la misma página. */
  readonly idBase = input('selneg');
  /** El contenido de debajo es un panel por negocio (`<idBase>-panel-<id>`): enlazarlo. */
  readonly conPanel = input(false);
  readonly etiqueta = input('Tus negocios');
  /**
   * En escritorio (≥ 900 px) la tira pasa a varias líneas en vez de desplazarse: así no se corta
   * la sexta ficha. Opcional porque la bandeja resta un alto fijo de una sola línea.
   */
  readonly envolver = input(false);

  readonly cambiar = output<number>();

  protected readonly max = MAX_FICHAS_SELECTOR;

  // ── Campo con buscador (más de 6 negocios) ──────────────────
  protected readonly abierta = signal(false);
  protected readonly filtro = signal('');
  /** Id de la opción activa (la que marca el teclado o el ratón), no la elegida. */
  protected readonly activa = signal<number | null>(null);

  protected readonly elegido = computed<NegocioSelector | null>(
    () => this.negocios().find((n) => n.id === this.seleccionado()) ?? this.negocios()[0] ?? null,
  );

  protected readonly filtrados = computed(() => {
    const q = normalizar(this.filtro());
    const lista = this.negocios();
    return q ? lista.filter((n) => normalizar(n.nombre).includes(q)) : lista;
  });

  /** El sello de cada opción: el mismo color que el punto; relleno solo si es urgente. */
  protected claseSello(n: NegocioSelector): string {
    const variante = { ok: 'success', aviso: 'warning', error: 'error', neutro: 'neutral' }[
      n.estado ?? 'neutro'
    ];
    return `es-sello es-sello--${variante}${n.urgente ? ' es-sello--accion' : ''}`;
  }

  protected alternar(): void {
    if (this.abierta()) this.cerrar(false);
    else this.abrir();
  }

  private abrir(): void {
    this.filtro.set('');
    this.activa.set(this.elegido()?.id ?? null);
    this.abierta.set(true);
    if (isPlatformBrowser(this.platformId)) {
      setTimeout(() => {
        const raiz = this.host.nativeElement as HTMLElement;
        raiz.querySelector<HTMLInputElement>('.snc__input')?.focus();
        this.verActiva();
      });
    }
  }

  private cerrar(devolverFoco: boolean): void {
    this.abierta.set(false);
    if (devolverFoco && isPlatformBrowser(this.platformId)) {
      (this.host.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('.snc__campo')
        ?.focus();
    }
  }

  protected elegir(id: number): void {
    this.cambiar.emit(id);
    this.cerrar(true);
  }

  protected escribir(ev: Event): void {
    this.filtro.set((ev.target as HTMLInputElement).value);
    this.activa.set(this.filtrados()[0]?.id ?? null);
  }

  /** En el campo cerrado: flechas, Intro y Espacio abren (como un `<select>`). */
  protected teclaCampo(ev: KeyboardEvent): void {
    if (['ArrowDown', 'ArrowUp'].includes(ev.key) && !this.abierta()) {
      ev.preventDefault();
      this.abrir();
    }
  }

  protected teclaLista(ev: KeyboardEvent): void {
    const lista = this.filtrados();
    const i = lista.findIndex((n) => n.id === this.activa());
    let destino: number | null = null;
    switch (ev.key) {
      case 'ArrowDown':
        destino = lista.length ? (i + 1) % lista.length : null;
        break;
      case 'ArrowUp':
        destino = lista.length ? (i <= 0 ? lista.length - 1 : i - 1) : null;
        break;
      case 'PageDown':
      case 'End':
        if (ev.key === 'End' && !ev.ctrlKey) return; // Fin mueve el cursor del texto
        destino = lista.length - 1;
        break;
      case 'PageUp':
      case 'Home':
        if (ev.key === 'Home' && !ev.ctrlKey) return;
        destino = 0;
        break;
      case 'Enter':
        ev.preventDefault();
        if (i >= 0) this.elegir(lista[i].id);
        return;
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
    if (destino !== null && lista[destino]) {
      this.activa.set(lista[destino].id);
      this.verActiva();
    }
  }

  /** La opción activa siempre a la vista dentro de la lista. */
  private verActiva(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const id = this.activa();
    if (id === null) return;
    setTimeout(() =>
      (this.host.nativeElement as HTMLElement)
        .querySelector(`[id="${this.idBase()}-op-${id}"]`)
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  /** Un clic fuera del selector cierra la lista. */
  protected fuera(ev: Event): void {
    if (!this.abierta()) return;
    if (!(this.host.nativeElement as HTMLElement).contains(ev.target as Node)) this.cerrar(false);
  }

  /** El único chip que entra en el orden del tabulador: el elegido, o el primero si no hay. */
  protected readonly activoId = computed(() => {
    const lista = this.negocios();
    return lista.find((n) => n.id === this.seleccionado())?.id ?? lista[0]?.id ?? null;
  });

  protected tecla(ev: KeyboardEvent): void {
    const lista = this.negocios();
    const actual = lista.findIndex((n) => n.id === this.activoId());
    if (actual < 0) return;

    let destino: number;
    switch (ev.key) {
      case 'ArrowRight':
        destino = (actual + 1) % lista.length;
        break;
      case 'ArrowLeft':
        destino = (actual - 1 + lista.length) % lista.length;
        break;
      case 'Home':
        destino = 0;
        break;
      case 'End':
        destino = lista.length - 1;
        break;
      default:
        return;
    }
    ev.preventDefault();
    this.cambiar.emit(lista[destino].id);
    if (isPlatformBrowser(this.platformId)) {
      (this.host.nativeElement as HTMLElement)
        .querySelector<HTMLElement>(`[id="${this.idBase()}-tab-${lista[destino].id}"]`)
        ?.focus();
    }
  }
}

/** Para buscar sin que importen mayúsculas ni tildes («Pasto» encuentra «pastó»). */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .trim();
}
