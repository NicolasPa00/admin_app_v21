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
import { CircleAlert, Info, Loader2 } from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { errorDeEmision, nuevaLlave } from '../../emitir/emision.service';
import { SoporteContadorService } from '../soporte.service';
import {
  DOCUMENTOS_NO_RESIDENTE,
  TerceroFiscal,
  TerceroPeticion,
  TipoDocumentoTercero,
  VERSION_DECLARACION,
} from '../soporte.models';

interface Formulario {
  residente: boolean;
  tipo_persona: '1' | '2';
  tipo_documento: TipoDocumentoTercero;
  numero_documento: string;
  nombre: string;
  municipio_dane: string;
  direccion: string;
  pais: string;
  ciudad: string;
  correo: string;
  responsable_iva: boolean;
  obligado_facturar: boolean | null;
}

/** Pasto (Nariño): de donde son los negocios que hoy emiten documento soporte. */
const MUNICIPIO_POR_DEFECTO = '52001';
/** La dirección es opcional en pantalla; el servidor y la DIAN piden una para el residente. */
const SIN_DIRECCION = 'No informada';

const VACIO: Formulario = {
  residente: true,
  tipo_persona: '2',
  tipo_documento: '31',
  numero_documento: '',
  nombre: '',
  municipio_dane: MUNICIPIO_POR_DEFECTO,
  direccion: '',
  pais: '',
  ciudad: '',
  correo: '',
  responsable_iva: false,
  obligado_facturar: null,
};

/**
 * Registrar o corregir un VENDEDOR no obligado a facturar (tercero fiscal del documento soporte).
 * Las reglas del anexo DS v1.1 (tabla 16.2.1): residente en Colombia ⇒ NIT (para una persona natural,
 * su cédula: el dígito de verificación lo calcula el servidor), municipio y dirección; no residente ⇒
 * país, ciudad y su documento extranjero. Que NO está obligado a facturar es una declaración que
 * queda registrada con quién la hizo.
 */
@Component({
  selector: 'app-tercero-dialogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Info, Loader2 }),
    },
  ],
  templateUrl: './tercero-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss'],
})
export class TerceroDialogoComponent {
  private readonly soporte = inject(SoporteContadorService);

  readonly idNegocio = input.required<number>();
  readonly guardado = output<TerceroFiscal>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly DOCUMENTOS_NO_RESIDENTE = DOCUMENTOS_NO_RESIDENTE;
  protected readonly form = signal<Formulario>({ ...VACIO });
  protected readonly editando = signal<TerceroFiscal | null>(null);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  private llave = '';

  protected readonly titulo = computed(() =>
    this.editando() ? 'Corregir vendedor' : 'Nuevo vendedor',
  );
  protected readonly valido = computed(() => {
    const f = this.form();
    if (
      f.nombre.trim().length < 2 ||
      f.numero_documento.trim().length < 3 ||
      f.obligado_facturar === null
    )
      return false;
    if (f.residente) return /^\d{5}$/.test(f.municipio_dane);
    return (
      /^[A-Za-z]{2}$/.test(f.pais) && f.pais.toUpperCase() !== 'CO' && f.ciudad.trim().length >= 2
    );
  });

  /** Abre vacío o con los datos de un vendedor (y, opcional, lo que se sabe del proveedor de la compra). */
  abrir(tercero: TerceroFiscal | null = null, sugerido: Partial<Formulario> = {}): void {
    this.editando.set(tercero);
    this.error.set(null);
    this.enviando.set(false);
    this.llave = nuevaLlave();
    this.form.set(
      tercero
        ? {
            residente: tercero.residente,
            tipo_persona: tercero.tipo_persona,
            tipo_documento: tercero.tipo_documento,
            numero_documento: tercero.numero_documento,
            nombre: tercero.nombre,
            municipio_dane: tercero.municipio_dane || MUNICIPIO_POR_DEFECTO,
            direccion: tercero.direccion ?? '',
            pais: tercero.residente ? '' : tercero.pais,
            ciudad: tercero.ciudad ?? '',
            correo: tercero.correo ?? '',
            responsable_iva: tercero.responsabilidades.includes('O-48'),
            obligado_facturar: tercero.obligado_facturar,
          }
        : { ...VACIO, ...sugerido },
    );
    this.dialogo()?.nativeElement.showModal();
  }

  protected cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected campo<K extends keyof Formulario>(clave: K, valor: Formulario[K]): void {
    this.form.update((f) => ({ ...f, [clave]: valor }));
  }

  protected guardar(): void {
    if (!this.valido() || this.enviando()) return;
    const f = this.form();
    const datos: TerceroPeticion = {
      residente: f.residente,
      tipo_persona: f.tipo_persona,
      numero_documento: f.numero_documento.trim(),
      nombre: f.nombre.trim(),
      correo: f.correo.trim() || null,
      responsabilidades: f.responsable_iva ? ['O-48'] : [],
      obligado_facturar: f.obligado_facturar === true,
      declaracion_texto_version: VERSION_DECLARACION,
      ...(f.residente
        ? { municipio_dane: f.municipio_dane, direccion: f.direccion.trim() || SIN_DIRECCION }
        : {
            tipo_documento: f.tipo_documento,
            pais: f.pais.toUpperCase(),
            ciudad: f.ciudad.trim(),
          }),
    };
    const actual = this.editando();
    this.enviando.set(true);
    this.error.set(null);
    const peticion = actual
      ? this.soporte.actualizarTercero(this.idNegocio(), actual.id_tercero, datos, this.llave)
      : this.soporte.crearTercero(this.idNegocio(), datos, this.llave);
    peticion.subscribe({
      next: (t) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        this.guardado.emit(t);
      },
      error: (err) => {
        this.enviando.set(false);
        // La misma llave sirve para el siguiente intento: un 4xx la libera en el servidor, y si la
        // respuesta se perdió (sin conexión), repetirla no crea un segundo vendedor.
        this.error.set(errorDeEmision(err, 'No se pudo guardar el vendedor.').message);
      },
    });
  }
}
