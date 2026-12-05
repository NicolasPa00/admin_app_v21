import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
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
  Info,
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
  FilaImportacion,
  ResultadoImportar,
  VistaPreviaPuc,
} from '../contabilidad.models';
import {
  NATURALEZA,
  NIVEL,
  archivoABase64,
  errorDeContabilidad,
  problemaDeArchivo,
} from '../contabilidad-utils';

/** Cuántas filas de cada lista se enseñan antes de «y N más». */
const MUESTRA = 60;

/**
 * Importar el plan de cuentas de la empresa desde Excel (.xlsx) o CSV, en dos pasos: vista previa
 * (qué crea, a qué le cambia el nombre, avisos y errores por fila; no escribe nada) y aplicar,
 * que es todo o nada. Solo crea y renombra: nunca borra ni cambia la naturaleza de lo que ya hay.
 */
@Component({
  selector: 'app-importar-dialogo',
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
        Info,
        Loader2,
        TriangleAlert,
        Upload,
      }),
    },
  ],
  templateUrl: './importar-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss', './importar-dialogo.component.scss'],
})
export class ImportarDialogoComponent {
  private readonly api = inject(ContabilidadService);

  readonly idNegocio = input.required<number>();
  readonly importado = output<ResultadoImportar>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly selector = viewChild<ElementRef<HTMLInputElement>>('selector');

  protected readonly NIVEL = NIVEL;
  protected readonly NATURALEZA = NATURALEZA;
  protected readonly MUESTRA = MUESTRA;
  protected readonly nombre = signal<string | null>(null);
  protected readonly vista = signal<VistaPreviaPuc | null>(null);
  protected readonly ocupado = signal<'leyendo' | 'aplicando' | 'plantilla' | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly erroresDelServidor = signal<FilaImportacion[]>([]);
  private archivo: ArchivoPuc | null = null;
  private llave = '';

  abrir(): void {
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

  protected descargarPlantilla(): void {
    if (this.ocupado()) return;
    this.ocupado.set('plantilla');
    this.api.plantilla(this.idNegocio(), 'puc.xlsx').subscribe({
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

  protected elegirArchivo(): void {
    this.selector()?.nativeElement.click();
  }

  protected async alElegir(campo: HTMLInputElement): Promise<void> {
    const f = campo.files?.[0];
    if (!f) return;
    this.vista.set(null);
    this.error.set(null);
    this.erroresDelServidor.set([]);
    this.nombre.set(f.name);
    const problema = problemaDeArchivo(f, 'código, nombre y naturaleza');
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
    // Otro archivo: otra acción, otra llave.
    this.llave = nuevaLlave();
    this.api.vistaPreviaPuc(this.idNegocio(), this.archivo).subscribe({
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

  protected aplicar(): void {
    const v = this.vista();
    if (!this.archivo || !v || v.resumen.errores > 0 || this.ocupado()) return;
    this.ocupado.set('aplicando');
    this.error.set(null);
    this.api.importarPuc(this.idNegocio(), this.archivo, this.llave).subscribe({
      next: (r) => {
        this.ocupado.set(null);
        this.dialogo()?.nativeElement.close();
        this.importado.emit(r);
      },
      error: (err) => {
        this.ocupado.set(null);
        const e = errorDeContabilidad(err, 'No se pudo importar el plan de cuentas.');
        this.error.set(e.message);
        const datos = e.data as { errores?: FilaImportacion[] } | undefined;
        this.erroresDelServidor.set(datos?.errores ?? []);
      },
    });
  }

  protected cambios(v: VistaPreviaPuc): number {
    return v.resumen.crear + v.resumen.actualizar_nombre;
  }
}
