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
import {
  TerceroContable,
  TerceroContablePeticion,
  TipoDocumentoTercero,
} from '../contabilidad.models';
import { TIPOS_DOCUMENTO, errorDeContabilidad } from '../contabilidad-utils';

interface Formulario {
  tipo_documento: TipoDocumentoTercero;
  numero_documento: string;
  tipo_persona: '1' | '2';
  nombre: string;
  direccion: string;
  municipio_dane: string;
  telefono: string;
  correo: string;
  activo: boolean;
}

const VACIO: Formulario = {
  tipo_documento: '13',
  numero_documento: '',
  tipo_persona: '2',
  nombre: '',
  direccion: '',
  municipio_dane: '',
  telefono: '',
  correo: '',
  activo: true,
};

/**
 * Crear o editar un tercero CONTABLE (a quien se le lleva auxiliar: clientes, proveedores,
 * empleados, la DIAN). No es el vendedor del documento soporte: aquí no hay declaraciones
 * fiscales. Con NIT, el dígito de verificación lo calcula el servidor.
 */
@Component({
  selector: 'app-tercero-conta-dialogo',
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
  templateUrl: './tercero-conta-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss'],
})
export class TerceroContaDialogoComponent {
  private readonly api = inject(ContabilidadService);

  readonly idNegocio = input.required<number>();
  readonly guardado = output<TerceroContable>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly TIPOS_DOCUMENTO = TIPOS_DOCUMENTO;
  protected readonly form = signal<Formulario>({ ...VACIO });
  protected readonly editando = signal<TerceroContable | null>(null);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  private llave = '';

  protected readonly esNit = computed(() => this.form().tipo_documento === '31');

  protected readonly valido = computed(() => {
    const f = this.form();
    const numero = f.numero_documento.trim();
    if (f.nombre.trim().length < 2 || numero.length < 3) return false;
    if ((f.tipo_documento === '31' || f.tipo_documento === '13') && !/^[\d.\s-]+$/.test(numero)) {
      return false;
    }
    if (f.municipio_dane && !/^\d{5}$/.test(f.municipio_dane)) return false;
    if (f.correo.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.correo.trim())) return false;
    return true;
  });

  abrir(tercero: TerceroContable | null = null): void {
    this.editando.set(tercero);
    this.error.set(null);
    this.enviando.set(false);
    this.llave = nuevaLlave();
    this.form.set(
      tercero
        ? {
            tipo_documento: tercero.tipo_documento,
            numero_documento: tercero.numero_documento,
            tipo_persona: tercero.tipo_persona ?? '2',
            nombre: tercero.nombre,
            direccion: tercero.direccion ?? '',
            municipio_dane: tercero.municipio_dane ?? '',
            telefono: tercero.telefono ?? '',
            correo: tercero.correo ?? '',
            activo: tercero.estado === 'A',
          }
        : { ...VACIO },
    );
    this.dialogo()?.nativeElement.showModal();
  }

  protected cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected campo<K extends keyof Formulario>(clave: K, valor: Formulario[K]): void {
    this.form.update((f) => {
      const nuevo = { ...f, [clave]: valor };
      // Un NIT es casi siempre de una empresa; una cédula, de una persona.
      if (clave === 'tipo_documento') nuevo.tipo_persona = valor === '31' ? '1' : '2';
      return nuevo;
    });
  }

  protected guardar(): void {
    if (!this.valido() || this.enviando()) return;
    const f = this.form();
    const actual = this.editando();
    const datos: TerceroContablePeticion = {
      tipo_documento: f.tipo_documento,
      numero_documento: f.numero_documento.trim(),
      tipo_persona: f.tipo_persona,
      nombre: f.nombre.trim(),
      direccion: f.direccion.trim() || null,
      municipio_dane: f.municipio_dane.trim() || null,
      telefono: f.telefono.trim() || null,
      correo: f.correo.trim() || null,
      ...(actual ? { estado: f.activo ? 'A' : 'I' } : {}),
    };
    this.enviando.set(true);
    this.error.set(null);
    const peticion = actual
      ? this.api.actualizarTercero(this.idNegocio(), actual.id_tercero, datos, this.llave)
      : this.api.crearTercero(this.idNegocio(), datos, this.llave);
    peticion.subscribe({
      next: (t) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        this.guardado.emit(t);
      },
      error: (err) => {
        this.enviando.set(false);
        this.error.set(errorDeContabilidad(err, 'No se pudo guardar el tercero.').message);
      },
    });
  }
}
