import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';

/**
 * Lo que cobraría Meta por los mensajes de un mes, en la página de restaurantes (2026-12-09).
 *
 * La misma cuenta de siempre —1.000 mensajes gratis por número y unos $2,54 desde el 1.001, que
 * Meta carga a la tarjeta del negocio— compuesta como la cuenta de una mesa: papel con borde
 * picado, renglones con puntos guía y el deslizador como el hilo del pedido, con una marca donde
 * empieza el cobro y otra donde se acaba la bolsa del asistente.
 *
 * Vive en su propio componente para que la hoja de estilos de la página no pase su presupuesto.
 */
@Component({
  selector: 'es-cuenta-meta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cuenta-meta">
      <label class="cuenta-meta__pregunta" for="cal-mensajes">¿Cuántos mensajes mandas al mes?</label>
      <output class="cuenta-meta__cuantos" for="cal-mensajes">{{ numero(mensajesMes()) }}</output>
      <div class="hilo-rango" [style.--p]="avanceMensajes() + '%'">
        <input
          id="cal-mensajes"
          class="hilo-rango__control"
          type="range"
          [min]="min"
          [max]="max"
          step="500"
          [value]="mensajesMes()"
          (input)="mensajesMes.set(+$any($event.target).value)"
        />
        <span class="hilo-rango__marca hilo-rango__marca--gratis" aria-hidden="true">1.000 gratis</span>
        <span class="hilo-rango__marca hilo-rango__marca--bolsa" aria-hidden="true">6.000 del asistente</span>
      </div>
      <ul class="renglones cuenta-meta__renglones">
        <li class="renglon">
          <span class="renglon__que">Te regala WhatsApp</span>
          <span class="renglon__cifra">1.000</span>
        </li>
        <li class="renglon">
          <span class="renglon__que">Te cobra Meta, a unos $2,54</span>
          <span class="renglon__cifra">{{ numero(mensajesDePago()) }}</span>
        </li>
        <li class="renglon renglon--total">
          <span class="renglon__que">Al mes, a tu tarjeta</span>
          <span class="renglon__cifra">{{ pesos(costoMeta()) }}</span>
        </li>
      </ul>
      <p class="cuenta-meta__aviso">
        @if (mensajesMes() > 6000) {
          Pasando de 6.000, el asistente necesita un paquete nuestro: 2.000 por $4.999, 5.000 por
          $9.999 o 10.000 por $19.999. Eso va aparte de lo que cobra Meta.
        } @else {
          Tu plan ya trae 6.000 mensajes del asistente al mes, así que hasta ahí no nos pagas nada
          extra. Lo de arriba es solo lo que cobra Meta.
        }
      </p>
    </div>
  `,
  styleUrl: './cuenta-meta.component.scss',
})
export class CuentaMetaComponent {
  private readonly MENSAJES_GRATIS = 1000;
  private readonly COP_POR_MENSAJE = 2.54;
  protected readonly min = 1000;
  protected readonly max = 12000;

  protected readonly mensajesMes = signal(3000);

  protected readonly mensajesDePago = computed(() =>
    Math.max(0, this.mensajesMes() - this.MENSAJES_GRATIS),
  );

  protected readonly costoMeta = computed(() =>
    Math.round(this.mensajesDePago() * this.COP_POR_MENSAJE),
  );

  /** Dónde va el nudo del deslizador, de 0 a 100. */
  protected readonly avanceMensajes = computed(
    () => ((this.mensajesMes() - this.min) / (this.max - this.min)) * 100,
  );

  protected numero(valor: number): string {
    return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(valor);
  }

  protected pesos(valor: number): string {
    return `$${this.numero(valor)}`;
  }
}
