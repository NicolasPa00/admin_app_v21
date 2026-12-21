import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * El celular de «Tu tienda, abierta también en internet» en la landing de Tiendas.
 *
 * Es solo la pieza visual: quien decide en qué estado está (y cuándo avanza) es
 * `CelularesComponent`, que la representa una vez cuando se ve. Estados: 0 la vitrina arriba ·
 * 1 baja hasta los productos · 2 el Galaxy A56 entra al pedido y sube la hoja · 3 toca «Pedir por
 * WhatsApp» · 4 se abre WhatsApp · 5 el mensaje sale escrito, con el mismo formato que arma la
 * vitrina real (`catalogo_app`, `core/utils/codigo-catalogo.ts`, `mensajeWhatsApp`).
 *
 * Va aparte para que sus estilos no cuenten en el presupuesto de estilos de la página.
 */
@Component({
  selector: 'es-vitrina-celular',
  standalone: true,
  templateUrl: './vitrina-celular.component.html',
  styleUrl: './vitrina-celular.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VitrinaCelularComponent {
  /** El estado de la escena, de 0 a 5. */
  readonly paso = input(0);
  /** La captura de la página pública (390 × 844). */
  readonly imagen = input.required<string>();
}
