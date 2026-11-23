import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { Ciclo, MESES_GRATIS } from './ciclo';

let siguienteId = 0;

/**
 * «Mensual / Anual (2 meses gratis)»: el interruptor del ciclo de pago (2026-11-22).
 *
 * Son dos radios de verdad dentro de un `fieldset`, no dos botones con `aria-pressed`: así las
 * flechas del teclado cambian de opción sin escribir nada, el lector de pantalla dice «1 de 2» y
 * el formulario funciona aunque el JavaScript no haya llegado. El aspecto es el de un control
 * segmentado: una pista con una pieza blanca que se desliza a la opción elegida.
 *
 * Se usa en las tarjetas de planes y en la ventana de facturación de las tres landings, y en
 * `/adquirir`. Varias copias en la misma página comparten la señal del ciclo (`[(ciclo)]`), así
 * que cambiarlo en una cambia todos los precios. Cada copia lleva su propio `name` de radio.
 *
 * Colores: lee los tokens de la landing (`--r-*`) y, en `/adquirir`, los de allá (`--es-*`).
 */
@Component({
  selector: 'es-ciclo-selector',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="ciclo" [class.ciclo--anual]="ciclo() === 'anual'">
      <legend class="ciclo__leyenda">{{ leyenda() }}</legend>
      <label class="ciclo__opcion">
        <input
          type="radio"
          [name]="nombre"
          value="mensual"
          [checked]="ciclo() === 'mensual'"
          (change)="ciclo.set('mensual')"
        />
        <span>Mensual</span>
      </label>
      <label class="ciclo__opcion">
        <input
          type="radio"
          [name]="nombre"
          value="anual"
          [checked]="ciclo() === 'anual'"
          (change)="ciclo.set('anual')"
        />
        <span
          >Anual <span class="ciclo__regalo">{{ mesesGratis }} meses gratis</span></span
        >
      </label>
    </fieldset>
  `,
  styles: `
    :host {
      --ciclo-tinta: var(--r-tinta, var(--es-text-primary, #212142));
      --ciclo-pista: var(--r-superficie, var(--es-surface-alt, #e9e7f1));
      --ciclo-pieza: var(--r-blanco, var(--es-bg-card, #ffffff));
      --ciclo-mudo: var(--r-mudo, var(--es-text-secondary, #4f4c68));
      --ciclo-regalo: #17734f;
      --ciclo-foco: var(--r-violeta, #5d5497);
      display: inline-flex;
      max-width: 100%;
    }

    .ciclo {
      position: relative;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      width: 100%;
      min-width: 0;
      margin: 0;
      padding: 4px;
      border: 0;
      border-radius: 999px;
      background: var(--ciclo-pista);
    }

    /* La pieza que se desliza: mide media pista y viaja su propio ancho. */
    .ciclo::before {
      content: '';
      position: absolute;
      top: 4px;
      bottom: 4px;
      left: 4px;
      width: calc(50% - 4px);
      border-radius: 999px;
      background: var(--ciclo-pieza);
      box-shadow:
        0 1px 2px rgb(33 33 66 / 0.12),
        0 2px 8px rgb(33 33 66 / 0.08);
      transition: transform 240ms cubic-bezier(0.23, 1, 0.32, 1);
    }

    .ciclo--anual::before {
      transform: translateX(100%);
    }

    .ciclo__leyenda {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }

    .ciclo__opcion {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 0.45rem 1.1rem;
      border-radius: 999px;
      font-size: 0.9375rem;
      font-weight: 650;
      line-height: 1.2;
      color: var(--ciclo-mudo);
      text-align: center;
      cursor: pointer;
      transition: color 160ms ease;
      -webkit-tap-highlight-color: transparent;
    }

    .ciclo__opcion:has(input:checked) {
      color: var(--ciclo-tinta);
    }

    .ciclo__opcion:has(input:focus-visible) {
      outline: 2px solid var(--ciclo-foco);
      outline-offset: 2px;
    }

    .ciclo__opcion input {
      position: absolute;
      inset: 0;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }

    .ciclo__regalo {
      display: inline-block;
      margin-left: 0.3rem;
      white-space: nowrap;
      color: var(--ciclo-regalo);
      font-weight: 700;
    }

    @media (max-width: 380px) {
      .ciclo__opcion {
        padding-inline: 0.8rem;
        font-size: 0.875rem;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ciclo::before {
        transition: none;
      }
    }
  `,
})
export class CicloSelectorComponent {
  /** El ciclo elegido; con `[(ciclo)]` varias copias comparten la misma señal. */
  readonly ciclo = model<Ciclo>('mensual');

  /** Lo que lee el lector de pantalla antes de las dos opciones. */
  readonly leyenda = input('Cómo quieres pagar');

  protected readonly nombre = `ciclo-${++siguienteId}`;
  protected readonly mesesGratis = MESES_GRATIS;
}
