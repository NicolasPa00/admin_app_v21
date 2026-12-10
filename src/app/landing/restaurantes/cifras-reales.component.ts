import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Una cifra real de producción, con lo que significa exactamente. */
export interface CifraReal {
  valor: number;
  titulo: string;
  /** De dónde sale. Sin esto una cifra es una afirmación, no un dato. */
  definicion: string;
}

/**
 * Las cifras reales del asistente en /restaurantes (2026-12-09): cuatro al mismo tamaño —también
 * la que dice que el asistente no pudo— y, aparte, la proporción que resolvió solo.
 *
 * Solo pinta. Los valores los pone la página: en el servidor llegan ya terminados (un buscador o
 * una vista previa de enlace leen «615», no «0») y en el navegador la página los cuenta al entrar
 * en pantalla, si aún no se veían.
 *
 * Vive en su propio componente para que la hoja de estilos de la página no pase su presupuesto.
 */
@Component({
  selector: 'es-cifras-reales',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cifras__tarjeta">
      <ul class="cifras__lista">
        @for (c of cifras(); track c.titulo) {
          <li class="cifra">
            <p class="cifra__valor">{{ numero(valores()[$index] ?? c.valor) }}</p>
            <p class="cifra__titulo">{{ c.titulo }}</p>
            <p class="cifra__definicion">{{ c.definicion }}</p>
          </li>
        }
      </ul>

      <div class="proporcion">
        <p class="proporcion__texto">
          <strong>El {{ resueltoSolo() }} % lo resolvió él solo.</strong>
          De todas las conversaciones del mes, las que terminaron sin que nadie del equipo tuviera
          que intervenir.
        </p>
        <div
          class="proporcion__barra"
          role="img"
          [attr.aria-label]="
            resueltoSolo() + ' % resuelto por el asistente, ' + (100 - resueltoSolo()) + ' % con una persona'
          "
        >
          <span class="proporcion__solo" [style.width.%]="resueltoSolo()">
            <span>Solo · {{ resueltoSolo() }} %</span>
          </span>
          <span class="proporcion__persona"><span>{{ 100 - resueltoSolo() }} %</span></span>
        </div>
      </div>
    </div>
  `,
  styleUrl: './cifras-reales.component.scss',
})
export class CifrasRealesComponent {
  readonly cifras = input.required<CifraReal[]>();
  /** Lo que se ve ahora en cada cifra (cuenta hacia `valor` al entrar en pantalla). */
  readonly valores = input<number[]>([]);
  readonly resueltoSolo = input.required<number>();

  protected numero(valor: number): string {
    return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(valor);
  }
}
