import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { MESES_GRATIS } from './ciclo';

/**
 * Lo que hay que saber antes de pagar, al pie de la sección de precios (2026-11-22).
 *
 * Tres cosas que antes no se decían o estaban sueltas en una línea gris:
 *
 * 1. **Cambiar de plan.** Subir cobra solo la diferencia por los días que quedan del período y,
 *    desde la siguiente renovación, el plan nuevo; bajar entra en la siguiente renovación, sin
 *    cobro. Es como ya funciona la cobranza: aquí solo se cuenta, con un ejemplo de números reales.
 * 2. **Usuarios y cajas de más**, que vivían en un párrafo aparte.
 * 3. **Lo que va aparte** del plan y no lleva los 2 meses gratis del pago anual: el certificado
 *    digital de la DIAN y lo que cobra Meta por los mensajes, con los paquetes de mensajes extra.
 *    En letra pequeña, pero a la vista: esconderlo es lo que hace que un cliente se sienta engañado.
 *
 * Los precios de los dos planes los pone la página (`[base]`, `[asistente]`), que es donde viven;
 * el ejemplo se calcula con ellos, así que no puede quedarse con una cifra vieja.
 *
 * Mismo orden y mismas palabras en `/restaurantes`, `/reservas` y `/celulares`.
 */
@Component({
  selector: 'es-precios-condiciones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="condiciones">
      <article class="condicion condicion--cambio" aria-labelledby="condicion-cambio">
        <h3 class="condicion__titulo" id="condicion-cambio">Cambia de plan cuando quieras</h3>
        <p class="condicion__texto">
          Si pasas a un plan más grande, solo pagas la diferencia por los días que te quedan. Desde
          tu siguiente mensualidad pagas el plan nuevo.
        </p>

        <ol class="ejemplo" aria-label="Un ejemplo con números">
          <li class="ejemplo__paso">
            <span class="ejemplo__que">Tienes Emprendedor</span>
            <span class="ejemplo__cifra">{{ pesos(base()) }}</span>
          </li>
          <li class="ejemplo__paso">
            <span class="ejemplo__que">A mitad de mes pasas al plan con asistente</span>
            <span class="ejemplo__cifra">{{ pesos(asistente()) }}</span>
          </li>
          <li class="ejemplo__paso ejemplo__paso--hoy">
            <span class="ejemplo__que">Hoy pagas solo la mitad de la diferencia</span>
            <span class="ejemplo__cifra">{{ pesos(mitadDiferencia()) }}</span>
          </li>
        </ol>

        <p class="condicion__texto">
          Desde tu próxima mensualidad pagas {{ pesos(asistente()) }}. Si bajas de plan, el cambio
          entra en tu siguiente renovación y no te cobramos nada.
        </p>
      </article>

      <div class="condiciones__lado">
        <article class="condicion" aria-labelledby="condicion-equipo">
          <h3 class="condicion__titulo" id="condicion-equipo">¿Más gente o más cajas?</h3>
          <p class="condicion__texto">
            Tu plan ya trae usuarios y cajas. Si te faltan, los sumas y los quitas cuando quieras.
          </p>
          <ul class="ejemplo ejemplo--dos">
            <li class="ejemplo__paso">
              <span class="ejemplo__que">Usuario adicional, al mes</span>
              <span class="ejemplo__cifra">{{ pesos(usuario()) }}</span>
            </li>
            <li class="ejemplo__paso">
              <span class="ejemplo__que">Caja adicional, al mes</span>
              <span class="ejemplo__cifra">{{ pesos(caja()) }}</span>
            </li>
          </ul>
        </article>

        <article class="condicion condicion--aparte" aria-labelledby="condicion-aparte">
          <h3 class="condicion__titulo" id="condicion-aparte">Lo que va aparte</h3>
          <p class="condicion__texto">
            Los {{ mesesGratis }} meses gratis del pago anual son del plan. No incluyen:
          </p>
          <ul class="condicion__lista">
            <li>
              El certificado digital de la DIAN, si facturas electrónicamente. Lo adquiere tu
              negocio con la entidad certificadora.
            </li>
            <li>
              Los mensajes de WhatsApp desde el 1.001 del mes. Los cobra Meta a tu tarjeta, no
              nosotros.
            </li>
            <li>Los paquetes de mensajes extra del asistente.</li>
          </ul>
        </article>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      margin-top: clamp(2.5rem, 1.5rem + 2.5vw, 3.5rem);
    }

    .condiciones {
      display: grid;
      gap: 1.25rem;
    }

    .condiciones__lado {
      display: grid;
      gap: 1.25rem;
      min-width: 0;
    }

    /* En pantalla ancha: «Cambia de plan» a todo el ancho, con el texto a la izquierda y el
       ejemplo a la derecha; debajo, las otras dos lado a lado. Así ninguna tarjeta queda con un
       hueco abajo por estirarse a la altura de su vecina. */
    @media (min-width: 900px) {
      .condiciones {
        gap: 1.5rem;
      }

      .condiciones__lado {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 1.5rem;
      }

      .condicion--cambio {
        display: grid;
        grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.4fr);
        grid-template-areas:
          'titulo ejemplo'
          'texto ejemplo'
          'cierre ejemplo';
        grid-template-rows: auto auto 1fr;
        column-gap: clamp(1.5rem, 1rem + 2vw, 2.75rem);
      }

      .condicion--cambio .condicion__titulo {
        grid-area: titulo;
      }

      .condicion--cambio .condicion__texto:first-of-type {
        grid-area: texto;
      }

      .condicion--cambio .condicion__texto:last-of-type {
        grid-area: cierre;
      }

      .condicion--cambio .ejemplo {
        grid-area: ejemplo;
        align-self: center;
        margin: 0;
      }
    }

    .condicion {
      position: relative;
      min-width: 0;
      padding: clamp(1.25rem, 1rem + 1vw, 1.85rem);
      border-radius: var(--r-radio, 14px);
      background: var(--r-blanco, #ffffff);
      color: var(--r-tinta, #212142);
      box-shadow: inset 0 0 0 1px var(--r-borde, #dedaea); /* taste-skill-ignore: marco de la tarjeta, como .plan */
    }

    /* «Lo que va aparte» es letra pequeña a la vista: un escalón de tono, no otra tarjeta blanca. */
    .condicion--aparte {
      background: var(--r-superficie, #e9e7f1);
      box-shadow: none;
    }

    .condicion__titulo {
      margin: 0;
      font-size: 1.125rem;
      font-weight: 700;
      line-height: 1.3;
      text-wrap: balance;
    }

    .condicion__texto {
      margin: 0.6rem 0 0;
      font-size: 1rem;
      line-height: 1.6;
      color: var(--r-mudo, #4f4c68);
    }

    .condicion__texto strong {
      color: var(--r-tinta, #212142);
      font-variant-numeric: tabular-nums;
    }

    .condicion__lista {
      margin: 0.75rem 0 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: 0.55rem;
      font-size: 0.9375rem;
      line-height: 1.5;
      color: var(--r-mudo, #4f4c68);
    }

    .condicion__lista li {
      position: relative;
      padding-left: 1.1rem;
    }

    .condicion__lista li::before {
      content: '';
      position: absolute;
      left: 0.1rem;
      top: 0.62em;
      width: 0.4rem;
      height: 0.4rem;
      border-radius: 50%;
      background: var(--r-violeta, #5d5497);
    }

    /* El ejemplo: tres pasos en fila, la cifra grande debajo de lo que pasa. El último es el que
       importa —lo que pagas hoy— y lleva el campo violeta claro de la tarjeta recomendada. */
    .ejemplo {
      display: grid;
      gap: 0.6rem;
      margin: 1.25rem 0 0.25rem;
      padding: 0;
      list-style: none;
    }

    @media (min-width: 560px) {
      .ejemplo {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }

    /* Usuarios y cajas: dos cifras, siempre lado a lado (caben también a 390 px). */
    .ejemplo--dos {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      margin-bottom: 0;
    }

    .ejemplo__paso {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 0.5rem;
      min-width: 0;
      padding: 0.9rem 1rem;
      border-radius: calc(var(--r-radio, 14px) - 4px);
      background: var(--r-papel, #f4f3f8);
    }

    .ejemplo__paso--hoy {
      background: color-mix(in srgb, #847bb4 18%, var(--r-blanco, #ffffff));
      color: var(--r-violeta-hondo, #5d5497);
    }

    .ejemplo__que {
      font-size: 0.875rem;
      line-height: 1.4;
      font-weight: 600;
      color: var(--r-mudo, #4f4c68);
    }

    .ejemplo__paso--hoy .ejemplo__que {
      color: inherit;
    }

    .ejemplo__cifra {
      font-size: 1.5rem;
      font-weight: 800;
      line-height: 1.1;
      letter-spacing: -0.03em;
      color: var(--r-tinta, #212142);
      font-variant-numeric: tabular-nums;
    }

    .ejemplo__paso--hoy .ejemplo__cifra {
      color: inherit;
    }
  `,
})
export class PreciosCondicionesComponent {
  /** Lo que cuesta al mes el plan sin asistente. */
  readonly base = input.required<number>();
  /** Lo que cuesta al mes el plan con asistente. */
  readonly asistente = input.required<number>();
  /** Usuario y caja adicionales, al mes. */
  readonly usuario = input(5999);
  readonly caja = input(14999);

  protected readonly mesesGratis = MESES_GRATIS;

  /** El ejemplo pasa a mitad de mes: la mitad de la diferencia entre los dos planes. */
  protected readonly mitadDiferencia = computed(() =>
    Math.round((this.asistente() - this.base()) / 2),
  );

  protected pesos(valor: number): string {
    return `$${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(valor)}`;
  }
}
