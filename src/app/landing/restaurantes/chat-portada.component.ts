import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Una burbuja del chat. El único trozo de interfaz dibujado a mano, porque es lo que se anima. */
export interface Burbuja {
  de: 'cliente' | 'asistente';
  texto: string;
  hora: string;
}

/**
 * El chat de Esteban en la portada de /restaurantes (2026-12-09).
 *
 * Solo pinta: cuántas burbujas se ven y si el asistente está escribiendo los decide la página, que
 * es la que sabe cuándo la escena está a la vista. Los mensajes se apilan desde abajo, como en
 * WhatsApp, sobre un chat de alto fijo con su barra para escribir: con dos burbujas no queda un
 * bloque vacío y al escribir no se mueve nada alrededor.
 *
 * Lo que llega del servidor trae la conversación entera. Mientras `viva` esté apagada (antes de
 * hidratar) y haya JS, se ocultan las burbujas que se van a escribir para no verlas aparecer y
 * desaparecer; sin JS, o para un buscador, el chat está completo.
 *
 * Vive en su propio componente para que la hoja de estilos de la página no pase su presupuesto.
 */
@Component({
  selector: 'es-chat-portada',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.viva]': 'viva()' },
  template: `
    <div class="telefono">
      <div class="telefono__cabeza">
        <span class="telefono__avatar" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
            <path
              d="M12 6a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm0 9.5c3 0 5.5 1.6 5.5 3.3V20h-11v-1.2c0-1.7 2.5-3.3 5.5-3.3Z"
            />
          </svg>
        </span>
        <span class="telefono__quien">
          <span class="telefono__nombre">Tu restaurante</span>
          <span class="telefono__estado">{{ escribiendo() ? 'escribiendo…' : 'en línea' }}</span>
        </span>
      </div>

      <ol class="chat chat--fijo" aria-live="polite">
        <li class="chat__dia" aria-hidden="true">Hoy</li>
        @for (b of mensajes(); track $index) {
          @if (visibles() > $index) {
            <li class="burbuja" [class.burbuja--propia]="b.de === 'cliente'">
              <p class="burbuja__texto">{{ b.texto }}</p>
              <span class="burbuja__pie">
                <span class="burbuja__hora">{{ b.hora }}</span>
                @if (b.de === 'cliente') {
                  <svg class="burbuja__visto" viewBox="0 0 18 12" aria-hidden="true" focusable="false">
                    <path
                      d="M1 6.6 4 9.6 10.2 2.4 M6.8 6.6 9.8 9.6 16 2.4"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.6"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </svg>
                }
              </span>
            </li>
          }
        }
        @if (escribiendo()) {
          <li class="burbuja burbuja--puntos">
            <span class="punto"></span><span class="punto"></span><span class="punto"></span>
            <span class="visualmente-oculto">El asistente está escribiendo</span>
          </li>
        }
      </ol>

      <div class="telefono__escribir" aria-hidden="true">
        <span class="telefono__campo">Mensaje</span>
        <span class="telefono__enviar">
          <svg viewBox="0 0 24 24" focusable="false">
            <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" fill="currentColor" />
          </svg>
        </span>
      </div>
    </div>
  `,
  styleUrl: './chat-portada.component.scss',
})
export class ChatPortadaComponent {
  readonly mensajes = input.required<Burbuja[]>();
  /** Cuántas burbujas se ven, de la primera en adelante. */
  readonly visibles = input(0);
  readonly escribiendo = input(false);
  /** La página ya hidrató y anima: deja de ocultar lo que falta por escribir. */
  readonly viva = input(false);
}
