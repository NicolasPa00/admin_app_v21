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
  Loader2,
  Upload,
} from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { guardarArchivo } from '../../../../data-access/contador.service';
import { nuevaLlave } from '../../emitir/emision.service';
import { ContabilidadService } from '../contabilidad.service';
import {
  ArchivoPuc,
  FilaConError,
  ResultadoImportarTerceros,
  TerceroImportado,
  VistaPreviaTerceros,
} from '../contabilidad.models';
import {
  CAMPO_TERCERO,
  TIPOS_DOCUMENTO,
  archivoABase64,
  errorDeContabilidad,
  problemaDeArchivo,
} from '../contabilidad-utils';

const MUESTRA = 60;
const NOMBRE_DOCUMENTO = new Map(TIPOS_DOCUMENTO.map((d) => [d.codigo, d.texto]));

/**
 * Importar terceros desde Excel o CSV (C1): vista previa (crea, actualiza, errores por fila; no
 * escribe) y aplicar, todo o nada. Un tercero que ya existe solo cambia en lo que la fila trae con
 * valor: una celda vacía no borra nada.
 */
@Component({
  selector: 'app-importar-terceros-dialogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, CircleCheck, Download, Loader2, Upload }),
    },
  ],
  templateUrl: './importar-terceros-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss', '../plan-cuentas/importar-dialogo.component.scss'],
})
export class ImportarTercerosDialogoComponent {
  private readonly api = inject(ContabilidadService);

  readonly idNegocio = input.required<number>();
  readonly importado = output<ResultadoImportarTerceros>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly selector = viewChild<ElementRef<HTMLInputElement>>('selector');

  protected readonly MUESTRA = MUESTRA;
  protected readonly nombre = signal<string | null>(null);
  protected readonly vista = signal<VistaPreviaTerceros | null>(null);
  protected readonly ocupado = signal<'leyendo' | 'aplicando' | 'plantilla' | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly erroresDelServidor = signal<FilaConError[]>([]);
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

  protected elegirArchivo(): void {
    this.selector()?.nativeElement.click();
  }

  protected descargarPlantilla(): void {
    if (this.ocupado()) return;
    this.ocupado.set('plantilla');
    this.api.plantilla(this.idNegocio(), 'terceros.xlsx').subscribe({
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
    const problema = problemaDeArchivo(f, 'documento, nombre y datos de contacto');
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
    this.api.vistaPreviaTerceros(this.idNegocio(), this.archivo).subscribe({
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
    this.api.importarTerceros(this.idNegocio(), this.archivo, this.llave).subscribe({
      next: (r) => {
        this.ocupado.set(null);
        this.dialogo()?.nativeElement.close();
        this.importado.emit(r);
      },
      error: (err) => {
        this.ocupado.set(null);
        const e = errorDeContabilidad(err, 'No se pudieron importar los terceros.');
        this.error.set(e.message);
        const datos = e.data as { errores?: FilaConError[] } | undefined;
        this.erroresDelServidor.set(datos?.errores ?? []);
      },
    });
  }

  protected cambios(v: VistaPreviaTerceros): number {
    return v.resumen.crear + v.resumen.actualizar;
  }

  protected documento(t: TerceroImportado): string {
    const numero = t.dv ? `${t.numero_documento}-${t.dv}` : t.numero_documento;
    return `${NOMBRE_DOCUMENTO.get(t.tipo_documento) ?? t.tipo_documento} ${numero}`;
  }

  protected queCambia(campos: string[]): string {
    return campos.map((c) => CAMPO_TERCERO[c] ?? c).join(', ');
  }

  protected columnas(v: VistaPreviaTerceros): string {
    return Object.values(v.columnas)
      .map((c) => `«${c}»`)
      .join(', ');
  }
}
