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
import { CircleAlert, Info, Loader2, UserPlus } from '../../../../../core/icons/phosphor';

import { CategoriaGasto } from '../../../../models/contador.models';
import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../../../shared/toast/toast.service';
import { dinero } from '../../contador-utils';
import { errorDeEmision, nuevaLlave } from '../../emitir/emision.service';
import { SoporteContadorService } from '../../soporte/soporte.service';
import { TerceroFiscal } from '../../soporte/soporte.models';
import { TerceroDialogoComponent } from '../../soporte/tercero-dialogo/tercero-dialogo.component';
import { CATEGORIAS_GASTO, EgresoParaAnotar } from '../registros.models';
import { RegistrosContadorService } from '../registros.service';

/**
 * «Completar» un egreso de caja: la caja del restaurante solo sabe el concepto y el valor. Aquí la
 * contadora anota la categoría y el proveedor (o «Consumidor final / Otros» si no hay NIT) para que
 * el gasto cuente bien en los reportes y en el documento soporte. Se guarda solo en el portal: no
 * cambia la caja del negocio. Dejar todo vacío quita lo anotado.
 */
@Component({
  selector: 'app-egreso-dialogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent, TerceroDialogoComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Info, Loader2, UserPlus }),
    },
  ],
  templateUrl: './egreso-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss', './egreso-dialogo.component.scss'],
})
export class EgresoDialogoComponent {
  private readonly registros = inject(RegistrosContadorService);
  private readonly soporte = inject(SoporteContadorService);
  private readonly toast = inject(ToastService);

  readonly idNegocio = input.required<number>();
  readonly guardado = output<void>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly dialogoTercero = viewChild(TerceroDialogoComponent);

  protected readonly CATEGORIAS = CATEGORIAS_GASTO;
  protected readonly dinero = dinero;
  protected readonly egreso = signal<EgresoParaAnotar | null>(null);
  protected readonly terceros = signal<TerceroFiscal[]>([]);
  protected readonly cargandoTerceros = signal(false);
  protected readonly categoria = signal<CategoriaGasto | ''>('');
  protected readonly idTercero = signal<number | null>(null);
  protected readonly nota = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  private llave = '';

  /** El proveedor se bloquea si el egreso ya tiene documento soporte (primero la nota de ajuste). */
  protected readonly terceroFijo = computed(() => !!this.egreso()?.conDocumentoSoporte);

  abrir(e: EgresoParaAnotar): void {
    this.egreso.set(e);
    this.categoria.set(e.categoria ?? '');
    this.idTercero.set(e.id_tercero);
    this.nota.set(e.nota ?? '');
    this.error.set(null);
    this.enviando.set(false);
    this.llave = nuevaLlave();
    this.dialogo()?.nativeElement.showModal();
    this.cargarTerceros();
  }

  private cargarTerceros(elegir: number | null = null): void {
    this.cargandoTerceros.set(true);
    this.soporte.terceros(this.idNegocio()).subscribe({
      next: (lista) => {
        this.terceros.set(lista);
        this.cargandoTerceros.set(false);
        if (elegir) this.idTercero.set(elegir);
      },
      error: (err) => {
        this.cargandoTerceros.set(false);
        this.error.set(errorDeEmision(err, 'No se pudieron cargar los proveedores.').message);
      },
    });
  }

  protected nuevoProveedor(): void {
    this.dialogoTercero()?.abrir(null, {});
  }

  protected terceroGuardado(t: TerceroFiscal): void {
    this.cargarTerceros(t.id_tercero);
  }

  protected cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected guardar(): void {
    const e = this.egreso();
    if (!e || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    this.registros
      .anotarEgreso(
        this.idNegocio(),
        e.id_movimiento,
        {
          categoria: this.categoria() || null,
          id_tercero: this.idTercero(),
          nota: this.nota().trim() || null,
        },
        this.llave,
      )
      .subscribe({
        next: () => {
          this.enviando.set(false);
          this.dialogo()?.nativeElement.close();
          this.toast.exito('Egreso completado en el portal');
          this.guardado.emit();
        },
        error: (err) => {
          this.enviando.set(false);
          this.error.set(errorDeEmision(err, 'No se pudo guardar.').message);
        },
      });
  }
}
