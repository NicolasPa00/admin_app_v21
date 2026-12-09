import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { CircleAlert, Loader2 } from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { nuevaLlave } from '../../emitir/emision.service';
import { ContabilidadService } from '../contabilidad.service';
import { CentroCosto, CentroCostoPeticion } from '../contabilidad.models';
import { errorDeContabilidad } from '../contabilidad-utils';

const CODIGO = /^[A-Za-z0-9._-]{1,20}$/;

/** Crear o editar un centro de costo (código corto + nombre). */
@Component({
  selector: 'app-centro-dialogo',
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
      aria-labelledby="ccd-titulo"
      (cancel)="$event.preventDefault(); cerrar()"
    >
      <app-modal-cabecera
        [icono]="editando() ? 'pencil' : 'plus'"
        [titulo]="editando() ? 'Editar centro de costo' : 'Nuevo centro de costo'"
        subtitulo="Para repartir gastos e ingresos por sede, área o proyecto"
        tituloId="ccd-titulo"
        [bloqueado]="enviando()"
        (cerrar)="cerrar()"
      />
      <form class="em-cuerpo" (submit)="$event.preventDefault(); guardar()">
        <div class="em-rejilla">
          <label class="em-campo">
            <span>Código</span>
            <input
              type="text"
              maxlength="20"
              autocomplete="off"
              placeholder="ADM"
              [attr.aria-invalid]="codigo() && !codigoValido() ? 'true' : null"
              [value]="codigo()"
              (input)="codigo.set($any($event.target).value.toUpperCase())"
            />
          </label>
          <label class="em-campo em-campo--ancho">
            <span>Nombre</span>
            <input
              type="text"
              maxlength="120"
              autocomplete="off"
              placeholder="Administración"
              [value]="nombre()"
              (input)="nombre.set($any($event.target).value)"
            />
          </label>
        </div>
        <p class="em-ayuda">Hasta 20 letras, dígitos, punto, guion o guion bajo.</p>
        @if (editando()) {
          <label class="em-check">
            <input
              type="checkbox"
              [checked]="activo()"
              (change)="activo.set($any($event.target).checked)"
            />
            <span>Activo (un centro inactivo no se ofrece en los comprobantes)</span>
          </label>
        }
        @if (error(); as texto) {
          <div class="em-aviso em-aviso--error" role="alert">
            <lucide-icon name="circle-alert" [size]="16" aria-hidden="true" />
            <div>{{ texto }}</div>
          </div>
        }
      </form>
      <footer class="em-pie es-modal__pie">
        <button type="button" class="btn btn--outline" [disabled]="enviando()" (click)="cerrar()">
          Cancelar
        </button>
        <button
          type="button"
          class="btn btn--primary"
          [disabled]="!valido() || enviando()"
          (click)="guardar()"
        >
          @if (enviando()) {
            <lucide-icon name="loader-2" [size]="16" class="em-girar" aria-hidden="true" />
            Guardando…
          } @else {
            {{ editando() ? 'Guardar cambios' : 'Crear centro' }}
          }
        </button>
      </footer>
    </dialog>
  `,
  styleUrls: ['../../emitir/emitir-comun.scss'],
})
export class CentroDialogoComponent {
  private readonly api = inject(ContabilidadService);

  readonly idNegocio = input.required<number>();
  readonly guardado = output<CentroCosto>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly codigo = signal('');
  protected readonly nombre = signal('');
  protected readonly activo = signal(true);
  protected readonly editando = signal<CentroCosto | null>(null);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  private llave = '';

  protected readonly codigoValido = computed(() => CODIGO.test(this.codigo().trim()));
  protected readonly valido = computed(
    () => this.codigoValido() && this.nombre().trim().length > 0,
  );

  abrir(centro: CentroCosto | null = null): void {
    this.editando.set(centro);
    this.codigo.set(centro?.codigo ?? '');
    this.nombre.set(centro?.nombre ?? '');
    this.activo.set(centro ? centro.estado === 'A' : true);
    this.error.set(null);
    this.enviando.set(false);
    this.llave = nuevaLlave();
    this.dialogo()?.nativeElement.showModal();
  }

  protected cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected guardar(): void {
    if (!this.valido() || this.enviando()) return;
    const actual = this.editando();
    const datos: CentroCostoPeticion = {
      codigo: this.codigo().trim(),
      nombre: this.nombre().trim(),
      ...(actual ? { estado: this.activo() ? 'A' : 'I' } : {}),
    };
    this.enviando.set(true);
    this.error.set(null);
    const peticion = actual
      ? this.api.actualizarCentro(this.idNegocio(), actual.id_centro_costo, datos, this.llave)
      : this.api.crearCentro(this.idNegocio(), datos, this.llave);
    peticion.subscribe({
      next: (c) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        this.guardado.emit(c);
      },
      error: (err) => {
        this.enviando.set(false);
        this.error.set(errorDeContabilidad(err, 'No se pudo guardar el centro de costo.').message);
      },
    });
  }
}
