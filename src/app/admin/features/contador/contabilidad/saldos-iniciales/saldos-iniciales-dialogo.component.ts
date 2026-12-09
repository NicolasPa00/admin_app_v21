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
import {
  CircleAlert,
  CircleCheck,
  Download,
  Loader2,
  TriangleAlert,
  Upload,
} from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { guardarArchivo } from '../../../../data-access/contador.service';
import { nuevaLlave } from '../../emitir/emision.service';
import { ContabilidadService } from '../contabilidad.service';
import {
  ArchivoPuc,
  FilaConError,
  ResultadoSaldos,
  VistaPreviaSaldos,
} from '../contabilidad.models';
import {
  archivoABase64,
  corteSugerido,
  cuadreDeSaldos,
  errorDeContabilidad,
  esDia,
  fechaContable,
  formatoMonto,
  hoyBogota,
  montoOVacio,
  problemaDeArchivo,
  textoFilas,
} from '../contabilidad-utils';

const MUESTRA = 60;

/**
 * Saldos iniciales (C1): la empresa llega desde otro programa con sus saldos a una fecha de corte.
 * Elegir la fecha, subir el archivo, ver la vista previa (líneas, terceros que se crean, errores,
 * totales y diferencia al centavo) y crear UN comprobante AP en borrador, que se abre enseguida
 * para revisarlo y contabilizarlo con el flujo normal.
 */
@Component({
  selector: 'app-saldos-iniciales-dialogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        CircleCheck,
        Download,
        Loader2,
        TriangleAlert,
        Upload,
      }),
    },
  ],
  templateUrl: './saldos-iniciales-dialogo.component.html',
  styleUrls: [
    '../../emitir/emitir-comun.scss',
    '../plan-cuentas/importar-dialogo.component.scss',
    './saldos-iniciales-dialogo.component.scss',
  ],
})
export class SaldosInicialesDialogoComponent {
  private readonly api = inject(ContabilidadService);

  readonly idNegocio = input.required<number>();
  readonly creado = output<ResultadoSaldos>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly selector = viewChild<ElementRef<HTMLInputElement>>('selector');

  protected readonly MUESTRA = MUESTRA;
  protected readonly formatoMonto = formatoMonto;
  protected readonly montoOVacio = montoOVacio;
  protected readonly textoFilas = textoFilas;
  protected readonly fechaContable = fechaContable;

  protected readonly corte = signal('');
  protected readonly nombre = signal<string | null>(null);
  protected readonly vista = signal<VistaPreviaSaldos | null>(null);
  protected readonly ocupado = signal<'leyendo' | 'aplicando' | 'plantilla' | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly erroresDelServidor = signal<FilaConError[]>([]);
  private archivo: ArchivoPuc | null = null;
  private llave = '';

  protected readonly corteValido = computed(() => esDia(this.corte()));
  protected readonly cuadre = computed(() => {
    const v = this.vista();
    return v ? cuadreDeSaldos(v.totales) : null;
  });
  protected readonly sePuedeCrear = computed(() => {
    const v = this.vista();
    return !!v && !v.errores.length && v.lineas.length > 0 && this.corteValido() && !this.ocupado();
  });

  abrir(): void {
    this.corte.set(corteSugerido(hoyBogota()));
    this.nombre.set(null);
    this.vista.set(null);
    this.ocupado.set(null);
    this.error.set(null);
    this.erroresDelServidor.set([]);
    this.archivo = null;
    this.llave = nuevaLlave();
    const s = this.selector()?.nativeElement;
    if (s) s.value = '';
    this.dialogo()?.nativeElement.showModal();
  }

  protected cerrar(): void {
    if (this.ocupado() === 'leyendo' || this.ocupado() === 'aplicando') return;
    this.dialogo()?.nativeElement.close();
  }

  protected elegirArchivo(): void {
    this.selector()?.nativeElement.click();
  }

  protected cambiarCorte(valor: string): void {
    this.corte.set(valor);
    // Otra fecha: otro comprobante, otra llave.
    this.llave = nuevaLlave();
  }

  protected descargarPlantilla(): void {
    if (this.ocupado()) return;
    this.ocupado.set('plantilla');
    this.api.plantilla(this.idNegocio(), 'saldos-iniciales.xlsx').subscribe({
      next: (a) => {
        this.ocupado.set(null);
        guardarArchivo(a);
      },
      error: (err) => {
        this.ocupado.set(null);
        this.error.set(errorDeContabilidad(err, 'No se pudo descargar la plantilla.').message);
      },
    });
  }

  protected async alElegir(campo: HTMLInputElement): Promise<void> {
    const f = campo.files?.[0];
    if (!f) return;
    this.vista.set(null);
    this.error.set(null);
    this.erroresDelServidor.set([]);
    this.nombre.set(f.name);
    if (!this.corteValido()) {
      this.error.set('Elige primero la fecha de corte.');
      return;
    }
    const problema = problemaDeArchivo(f, 'cuenta, tercero, centro, débito y crédito');
    if (problema) {
      this.error.set(problema);
      return;
    }
    this.ocupado.set('leyendo');
    try {
      this.archivo = {
        archivo_base64: await archivoABase64(f),
        nombre_archivo: f.name.slice(0, 200),
      };
    } catch {
      this.ocupado.set(null);
      this.error.set('No se pudo leer el archivo.');
      return;
    }
    this.llave = nuevaLlave();
    this.api
      .vistaPreviaSaldos(this.idNegocio(), { ...this.archivo, fecha_corte: this.corte() })
      .subscribe({
        next: (v) => {
          this.ocupado.set(null);
          this.vista.set(v);
        },
        error: (err) => {
          this.ocupado.set(null);
          this.error.set(errorDeContabilidad(err, 'No se pudo leer el archivo.').message);
        },
      });
  }

  protected crear(): void {
    if (!this.archivo || !this.sePuedeCrear()) return;
    this.ocupado.set('aplicando');
    this.error.set(null);
    this.api
      .aplicarSaldos(this.idNegocio(), { ...this.archivo, fecha_corte: this.corte() }, this.llave)
      .subscribe({
        next: (r) => {
          this.ocupado.set(null);
          this.dialogo()?.nativeElement.close();
          this.creado.emit(r);
        },
        error: (err) => {
          this.ocupado.set(null);
          const e = errorDeContabilidad(err, 'No se pudo crear el comprobante de apertura.');
          this.error.set(e.message);
          const datos = e.data as { errores?: FilaConError[] } | undefined;
          this.erroresDelServidor.set(datos?.errores ?? []);
        },
      });
  }
}
