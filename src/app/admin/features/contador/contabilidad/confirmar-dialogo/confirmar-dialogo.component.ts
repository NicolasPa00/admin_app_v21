import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { CircleAlert, Loader2 } from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';

/**
 * Confirmación de una acción de la contabilidad (eliminar una cuenta o un borrador, anular un
 * comprobante). El texto va proyectado; con `motivo` pide uno (anular: 10 a 300 caracteres).
 *
 * Quien lo usa hace la petición al recibir `confirmado` y responde con `listo()` o `fallo(texto)`:
 * mientras tanto el diálogo queda bloqueado (no se cierra con Esc ni con la X).
 */
@Component({
  selector: 'app-confirmar-dialogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Loader2 }),
    },
  ],
  template: `
    <dialog
      #dialogo
      class="em-dialogo es-modal__tarjeta em-dialogo--estrecho"
      [attr.aria-labelledby]="id + '-titulo'"
      (cancel)="$event.preventDefault(); cerrar()"
    >
      <app-modal-cabecera
        [icono]="icono()"
        [titulo]="titulo()"
        [subtitulo]="subtitulo()"
        [tituloId]="id + '-titulo'"
        [bloqueado]="enviando()"
        (cerrar)="cerrar()"
      />
      <form class="em-cuerpo" (submit)="$event.preventDefault(); confirmar()">
        <div class="cf-texto"><ng-content /></div>
        @if (motivo()) {
          <label class="em-campo">
            <span>Motivo</span>
            <textarea
              rows="3"
              maxlength="300"
              [value]="texto()"
              [attr.aria-describedby]="id + '-ayuda'"
              (input)="texto.set($any($event.target).value)"
            ></textarea>
          </label>
          <p class="em-ayuda" [id]="id + '-ayuda'">
            Entre 10 y 300 caracteres ({{ texto().trim().length }}). Queda en el comprobante.
          </p>
        }
        @if (error(); as e) {
          <div class="em-aviso em-aviso--error" role="alert">
            <lucide-icon name="circle-alert" [size]="16" aria-hidden="true" />
            <div>{{ e }}</div>
          </div>
        }
      </form>
      <footer class="em-pie es-modal__pie">
        <button type="button" class="btn btn--outline" [disabled]="enviando()" (click)="cerrar()">
          Cancelar
        </button>
        <button
          type="button"
          class="btn"
          [class.btn--primary]="!peligro()"
          [class.cf-peligro]="peligro()"
          [disabled]="!valido() || enviando()"
          (click)="confirmar()"
        >
          @if (enviando()) {
            <lucide-icon name="loader-2" [size]="16" class="em-girar" aria-hidden="true" />
            Un momento…
          } @else {
            {{ accion() }}
          }
        </button>
      </footer>
    </dialog>
  `,
  styleUrls: ['../../emitir/emitir-comun.scss'],
  styles: [
    `
      .cf-texto {
        font-size: var(--font-size-sm);
        line-height: 1.5;
        color: var(--color-text-primary);
        overflow-wrap: anywhere;
      }
      .cf-peligro {
        background: var(--color-error);
        border-color: var(--color-error);
        color: var(--color-on-primary);
      }
      .cf-peligro:hover:not(:disabled) {
        background: color-mix(in srgb, var(--color-error) 86%, var(--color-text-primary));
      }
    `,
  ],
})
export class ConfirmarDialogoComponent {
  readonly titulo = input.required<string>();
  readonly subtitulo = input('');
  readonly icono = input('trash-2');
  readonly accion = input('Confirmar');
  readonly peligro = input(true);
  readonly motivo = input(false);
  readonly confirmado = output<string>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  protected readonly id = `cf-${Math.random().toString(36).slice(2, 8)}`;
  protected readonly texto = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly valido = computed(() => {
    if (!this.motivo()) return true;
    const n = this.texto().trim().length;
    return n >= 10 && n <= 300;
  });

  abrir(): void {
    this.texto.set('');
    this.enviando.set(false);
    this.error.set(null);
    this.dialogo()?.nativeElement.showModal();
  }

  listo(): void {
    this.enviando.set(false);
    this.dialogo()?.nativeElement.close();
  }

  fallo(texto: string): void {
    this.enviando.set(false);
    this.error.set(texto);
  }

  protected cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected confirmar(): void {
    if (!this.valido() || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    this.confirmado.emit(this.texto().trim());
  }
}
