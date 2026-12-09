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
import { ToastService } from '../../../../../shared/toast/toast.service';
import { dinero } from '../../contador-utils';
import { errorDeEmision, nuevaLlave } from '../../emitir/emision.service';
import { RegistrosContadorService } from '../registros.service';
import { RegistroPortal } from '../registros.models';

/** Lo que el diálogo muestra del registro que se va a anular. */
export interface RegistroParaAnular {
  id_registro: number;
  concepto: string;
  total: number;
}

/**
 * «Anular» un registro del portal. Pide el motivo (mínimo 5 caracteres) y confirma. El servidor
 * responde 409 si el registro ya tiene documento soporte: ahí hay que hacer primero la nota de ajuste.
 */
@Component({
  selector: 'app-registro-anular-dialogo',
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
  templateUrl: './anular-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss'],
})
export class RegistroAnularDialogoComponent {
  private readonly registros = inject(RegistrosContadorService);
  private readonly toast = inject(ToastService);

  readonly idNegocio = input.required<number>();
  readonly anulado = output<RegistroPortal>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly dinero = dinero;
  protected readonly registro = signal<RegistroParaAnular | null>(null);
  protected readonly motivo = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly valido = computed(() => this.motivo().trim().length >= 5);
  private llave = '';

  abrir(registro: RegistroParaAnular): void {
    this.registro.set(registro);
    this.motivo.set('');
    this.error.set(null);
    this.enviando.set(false);
    this.llave = nuevaLlave();
    this.dialogo()?.nativeElement.showModal();
  }

  protected cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected anular(): void {
    const r = this.registro();
    if (!r || !this.valido() || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    this.registros
      .anular(this.idNegocio(), r.id_registro, this.motivo().trim(), this.llave)
      .subscribe({
        next: (res) => {
          this.enviando.set(false);
          this.dialogo()?.nativeElement.close();
          this.toast.exito('Registro anulado');
          this.anulado.emit(res);
        },
        error: (err) => {
          this.enviando.set(false);
          this.error.set(errorDeEmision(err, 'No se pudo anular el registro.').message);
        },
      });
  }
}
