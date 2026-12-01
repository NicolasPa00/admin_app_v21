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
import { SoporteContadorService } from '../soporte.service';
import {
  CONCEPTOS_AJUSTE,
  LineasSoporte,
  NotaAjustePeticion,
  ResumenSoporte,
} from '../soporte.models';

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Nota de ajuste (tipo 95) a un documento soporte aceptado: anulación (concepto 2, va el documento
 * completo) o un ajuste por líneas, nunca por más de lo que queda de cada una. El motivo va a la
 * DIAN y tiene mínimo 20 caracteres (regla NSAF02 del anexo).
 */
@Component({
  selector: 'app-nota-ajuste-dialogo',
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
  templateUrl: './nota-ajuste-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss'],
})
export class NotaAjusteDialogoComponent {
  private readonly soporte = inject(SoporteContadorService);
  private readonly toast = inject(ToastService);

  readonly idNegocio = input.required<number>();
  readonly emitido = output<ResumenSoporte>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly CONCEPTOS = CONCEPTOS_AJUSTE;
  protected readonly dinero = dinero;
  protected readonly datos = signal<LineasSoporte | null>(null);
  protected readonly cargando = signal(false);
  protected readonly concepto = signal<NotaAjustePeticion['concepto']>('2');
  protected readonly motivo = signal('');
  /** orden → cantidad a ajustar. */
  protected readonly cantidades = signal<Record<number, number>>({});
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Segundo paso: el resumen y «Sí, emitir». */
  protected readonly revisando = signal(false);
  protected readonly nombreConcepto = computed(
    () => this.CONCEPTOS.find((c) => c.codigo === this.concepto())?.texto ?? this.concepto(),
  );
  private llave = '';

  protected readonly esAnulacion = computed(() => this.concepto() === '2');
  protected readonly total = computed(() => {
    const d = this.datos();
    if (!d) return 0;
    if (this.esAnulacion()) return r2(d.lineas.reduce((a, l) => a + l.total, 0));
    const c = this.cantidades();
    return r2(d.lineas.reduce((a, l) => a + (c[l.orden] || 0) * l.valor_unitario, 0));
  });
  protected readonly valido = computed(() => {
    const d = this.datos();
    if (!d || d.anulado || this.motivo().trim().length < 20) return false;
    if (this.esAnulacion()) return true;
    const c = this.cantidades();
    const elegidas = d.lineas.filter((l) => (c[l.orden] || 0) > 0);
    return elegidas.length > 0 && elegidas.every((l) => c[l.orden] <= l.disponible + 1e-9);
  });

  abrir(idDocumento: string): void {
    this.datos.set(null);
    this.concepto.set('2');
    this.motivo.set('');
    this.cantidades.set({});
    this.error.set(null);
    this.enviando.set(false);
    this.revisando.set(false);
    this.llave = nuevaLlave();
    this.cargando.set(true);
    this.dialogo()?.nativeElement.showModal();
    this.soporte.lineas(this.idNegocio(), idDocumento).subscribe({
      next: (d) => {
        this.datos.set(d);
        this.cargando.set(false);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(errorDeEmision(err, 'No se pudo leer el documento soporte.').message);
      },
    });
  }

  protected cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected cambiarCantidad(orden: number, valor: string): void {
    this.cantidades.update((c) => ({ ...c, [orden]: Math.max(0, Number(valor) || 0) }));
  }

  protected emitir(): void {
    const d = this.datos();
    if (!d || !this.valido() || this.enviando()) return;
    if (!this.revisando()) {
      this.error.set(null);
      this.revisando.set(true);
      return;
    }
    const c = this.cantidades();
    const peticion: NotaAjustePeticion = {
      concepto: this.concepto(),
      motivo: this.motivo().trim(),
      ...(this.esAnulacion()
        ? {}
        : {
            lineas: d.lineas
              .filter((l) => (c[l.orden] || 0) > 0)
              .map((l) => ({ orden: l.orden, cantidad: c[l.orden] })),
          }),
    };
    this.enviando.set(true);
    this.error.set(null);
    this.soporte.notaAjuste(this.idNegocio(), d.id_documento, peticion, this.llave).subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        if (r.estado === 'ACEPTADO') this.toast.exito(r.mensaje || 'Nota de ajuste creada');
        else if (r.estado === 'RECHAZADO' || r.estado === 'ERROR')
          this.toast.error(r.mensaje || 'La DIAN no lo aceptó. Corrígelo desde la lista.');
        else this.toast.info(r.mensaje || 'Se está procesando.');
        this.emitido.emit(r);
      },
      error: (err) => {
        this.enviando.set(false);
        this.revisando.set(false);
        this.error.set(errorDeEmision(err, 'No se pudo crear la nota de ajuste.').message);
      },
    });
  }
}
