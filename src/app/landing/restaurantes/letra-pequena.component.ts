import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from '@angular/core';

import { MESES_GRATIS } from '../shared/ciclo';

/**
 * Lo que hay que saber antes de pagar, en la página de restaurantes (2026-12-09).
 *
 * Mismas palabras y mismas cifras que `es-precios-condiciones` (que siguen usando /reservas y
 * /celulares): cambiar de plan con un ejemplo, usuarios y cajas de más, y lo que va aparte. Aquí se
 * compone como la última página de una carta —tres columnas con filete y precios con puntos guía—
 * en vez de tres tarjetas. Si cambia el texto allá, cambia aquí.
 *
 * Vive en su propio componente para que la hoja de estilos de la página no pase su presupuesto.
 */
@Component({
  selector: 'es-letra-pequena',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="letra">
      <details class="letra__bloque" open>
        <summary class="letra__resumen"><h3 class="letra__titulo">Cambia de plan cuando quieras</h3></summary>
        <p class="letra__texto">
          Si pasas a un plan más grande, solo pagas la diferencia por los días que te quedan.
        </p>
        <ol class="renglones" aria-label="Un ejemplo con números">
          <li class="renglon">
            <span class="renglon__que">Tienes Emprendedor</span>
            <span class="renglon__cifra">{{ pesos(base()) }}</span>
          </li>
          <li class="renglon">
            <span class="renglon__que">A mitad de mes pasas al plan con asistente</span>
            <span class="renglon__cifra">{{ pesos(asistente()) }}</span>
          </li>
          <li class="renglon renglon--hoy">
            <span class="renglon__que">Hoy pagas solo la mitad de la diferencia</span>
            <span class="renglon__cifra">{{ pesos(mitadDiferencia()) }}</span>
          </li>
        </ol>
        <p class="letra__texto">
          Desde tu próxima mensualidad pagas {{ pesos(asistente()) }}. Si bajas de plan, el cambio
          entra en tu siguiente renovación y no te cobramos nada.
        </p>
      </details>

      <details class="letra__bloque" open>
        <summary class="letra__resumen"><h3 class="letra__titulo">¿Más gente o más cajas?</h3></summary>
        <p class="letra__texto">
          Tu plan ya trae usuarios y cajas. Si te faltan, los sumas y los quitas cuando quieras.
        </p>
        <ul class="renglones">
          <li class="renglon">
            <span class="renglon__que">Usuario adicional, al mes</span>
            <span class="renglon__cifra">{{ pesos(usuario()) }}</span>
          </li>
          <li class="renglon">
            <span class="renglon__que">Caja adicional, al mes</span>
            <span class="renglon__cifra">{{ pesos(caja()) }}</span>
          </li>
        </ul>
      </details>

      <details class="letra__bloque" open>
        <summary class="letra__resumen"><h3 class="letra__titulo">Lo que va aparte</h3></summary>
        <p class="letra__texto">
          Los {{ mesesGratis }} meses gratis del pago anual son del plan. No incluyen:
        </p>
        <ul class="letra__lista">
          <li>
            El certificado digital de la DIAN, si facturas electrónicamente. Lo adquiere tu negocio
            con la entidad certificadora.
          </li>
          <li>
            Los mensajes de WhatsApp desde el 1.001 del mes. Los cobra Meta a tu tarjeta, no
            nosotros.
          </li>
          <li>Los paquetes de mensajes extra del asistente.</li>
        </ul>
      </details>
    </div>
  `,
  styleUrl: './letra-pequena.component.scss',
})
export class LetraPequenaComponent {
  /** Precio mensual de cada plan: lo pone la página, que es donde viven. */
  readonly base = input.required<number>();
  readonly asistente = input.required<number>();
  /** Usuario y caja adicionales, al mes (los mismos de `es-precios-condiciones`). */
  readonly usuario = input(5999);
  readonly caja = input(14999);

  protected readonly mesesGratis = MESES_GRATIS;

  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // En el celular cada bloque arranca cerrado (la sección no se alarga 1.000 px de letra
    // pequeña); en escritorio las tres columnas van abiertas. Sin JS quedan abiertas.
    afterNextRender(() => {
      if (!window.matchMedia('(max-width: 959px)').matches) return;
      this.raiz.nativeElement
        .querySelectorAll('details')
        .forEach((d) => d.removeAttribute('open'));
    });
  }

  /** El ejemplo pasa a mitad de mes: la mitad de la diferencia entre los dos planes. */
  protected readonly mitadDiferencia = computed(() =>
    Math.round((this.asistente() - this.base()) / 2),
  );

  protected pesos(valor: number): string {
    return `$${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(valor)}`;
  }
}
