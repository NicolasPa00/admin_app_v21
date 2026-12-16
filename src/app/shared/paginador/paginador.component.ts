import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * PaginadorComponent — pie de tabla compartido del panel.
 *
 * Es solo presentación: recibe `pagina` (1-based), `total` de filas y `tamano`, y emite la página
 * pedida y el tamaño elegido. Sirve igual para paginar en el cliente (cortar un array con
 * `paginar()`) o en el servidor (mandar limit/offset).
 */
@Component({
  selector: 'app-paginador',
  standalone: true,
  template: `
    @if (total() > 0) {
      <nav class="pag" aria-label="Paginación">
        <span class="pag__info"
          >{{ miles(desde()) }}–{{ miles(hasta()) }} de {{ miles(total()) }}</span
        >

        <div class="pag__nums">
          <button
            type="button"
            class="pag__btn"
            [disabled]="pagina() <= 1"
            (click)="cambiarPagina.emit(pagina() - 1)"
            aria-label="Página anterior"
          >
            ‹
          </button>
          @for (p of paginas(); track $index) {
            @if (p === null) {
              <span class="pag__gap">…</span>
            } @else {
              <button
                type="button"
                class="pag__btn"
                [class.pag__btn--on]="p === pagina()"
                [attr.aria-current]="p === pagina() ? 'page' : null"
                (click)="cambiarPagina.emit(p)"
              >
                {{ miles(p) }}
              </button>
            }
          }
          <button
            type="button"
            class="pag__btn"
            [disabled]="pagina() >= totalPaginas()"
            (click)="cambiarPagina.emit(pagina() + 1)"
            aria-label="Página siguiente"
          >
            ›
          </button>
        </div>

        @if (tamanos().length > 1) {
          <label class="pag__tam">
            <span>Filas</span>
            <select [value]="tamano()" (change)="elegirTamano($event)">
              @for (t of tamanos(); track t) {
                <option [value]="t" [selected]="t === tamano()">{{ t }}</option>
              }
            </select>
          </label>
        }
      </nav>
    }
  `,
  styles: `
    .pag {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      font-size: 0.8125rem;
      color: var(--color-text-secondary);
    }
    .pag__nums {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }
    .pag__btn {
      min-width: 2rem;
      height: 2rem;
      padding: 0 0.5rem;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-pieza, 6px);
      background: var(--color-surface);
      color: var(--color-text-primary);
      font: inherit;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
    }
    @media (hover: hover) and (pointer: fine) {
      .pag__btn:hover:not(:disabled) {
        border-color: var(--color-primary);
        color: var(--color-primary);
      }
    }
    .pag__btn:disabled {
      opacity: 0.4;
      cursor: default;
    }
    /* Página actual: frailejón tenue con anillo frailejón-600 de 1,5 px, como el filtro elegido
       (ronda 4); relleno de basalto parecía un botón principal. */
    .pag__btn--on {
      background: var(--color-frailejon-bg);
      border-color: transparent;
      box-shadow: inset 0 0 0 1.5px var(--color-frailejon-600);
      color: var(--color-frailejon-texto);
      font-weight: 700;
    }
    .pag__btn--on:hover:not(:disabled) {
      color: var(--color-frailejon-texto);
    }
    /* Foco: el anillo frailejón de todo el panel; la página actual conserva además el suyo. */
    .pag__btn:focus-visible {
      outline: none;
      box-shadow: var(--focus-ring);
    }
    .pag__btn--on:focus-visible {
      box-shadow:
        inset 0 0 0 1.5px var(--color-frailejon-600),
        var(--focus-ring);
    }
    .pag__gap {
      padding: 0 0.25rem;
    }
    .pag__tam {
      display: flex;
      align-items: center;
      gap: 0.375rem;
    }
    /* La flecha va aquí mismo (la caret de Phosphor, la de los demás desplegables): el paginador
       también se usa fuera del panel y no puede depender del estilo global. */
    .pag__tam select {
      appearance: none;
      -webkit-appearance: none;
      height: 2rem;
      min-width: 4.25rem;
      padding: 0 1.75rem 0 0.625rem;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-pieza, 6px);
      background-color: var(--color-surface);
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256'%3E%3Cpath fill='%236c6987' d='m213.66 101.66l-80 80a8 8 0 0 1-11.32 0l-80-80a8 8 0 0 1 11.32-11.32L128 164.69l74.34-74.35a8 8 0 0 1 11.32 11.32'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 0.5rem center;
      background-size: 12px 12px;
      color: var(--color-text-primary);
      font: inherit;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      transition:
        border-color 120ms ease,
        box-shadow 120ms ease;
    }
    /* Foco de UNA línea, como cualquier campo del panel: borde violeta + halo suave (sin el
       contorno global, que con el halo hacía doble línea). */
    .pag__tam select:focus-visible {
      outline: none;
      border-color: var(--color-primary);
      box-shadow: var(--focus-campo, 0 0 0 3px color-mix(in srgb, var(--color-frailejon) 18%, transparent));
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaginadorComponent {
  readonly pagina = input.required<number>();
  readonly total = input.required<number>();

  /** Cifras en es-CO (327.244), sin depender de registrar el locale en Angular. */
  protected miles(n: number | string): string {
    return typeof n === 'number' ? n.toLocaleString('es-CO') : n;
  }
  readonly tamano = input(10);
  /** Las filas por página que se ofrecen en «Filas». */
  readonly tamanos = input<number[]>([10, 25, 50]);

  readonly cambiarPagina = output<number>();
  readonly cambiarTamano = output<number>();

  protected readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.tamano())),
  );
  protected readonly desde = computed(() =>
    this.total() === 0 ? 0 : (this.pagina() - 1) * this.tamano() + 1,
  );
  protected readonly hasta = computed(() => Math.min(this.total(), this.pagina() * this.tamano()));

  /** Números visibles: primera, última y dos alrededor de la actual; `null` = hueco (…). */
  protected readonly paginas = computed<(number | null)[]>(() => {
    const n = this.totalPaginas();
    const p = this.pagina();
    const set = new Set([1, n, p - 1, p, p + 1].filter((x) => x >= 1 && x <= n));
    const orden = [...set].sort((a, b) => a - b);
    const out: (number | null)[] = [];
    orden.forEach((x, i) => {
      if (i > 0 && x - orden[i - 1] > 1) out.push(null);
      out.push(x);
    });
    return out;
  });

  protected elegirTamano(ev: Event): void {
    this.cambiarTamano.emit(Number((ev.target as HTMLSelectElement).value));
  }
}

/** Corta un array para paginación en el cliente. `pagina` es 1-based. */
export function paginar<T>(filas: readonly T[], pagina: number, tamano: number): T[] {
  const inicio = (pagina - 1) * tamano;
  return filas.slice(inicio, inicio + tamano);
}
