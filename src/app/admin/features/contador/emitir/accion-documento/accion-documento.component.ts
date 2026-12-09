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
  Info,
  Loader2,
  Search,
  TriangleAlert,
} from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../../../shared/toast/toast.service';
import { EmisionContadorService, errorDeEmision, nuevaLlave } from '../emision.service';
import { CompradorFe } from '../emision.models';

export type AccionDocumento = 'ANULAR' | 'REENVIAR' | 'COMPRADOR' | 'REINTENTAR' | 'DESCARTAR';

export interface DocumentoAccion {
  id: string;
  numero: string | null;
  estado: string;
  /** El correo que tiene el documento (para reenviar). */
  correo?: string | null;
  ultimo_error?: string | null;
}

const TITULOS: Record<AccionDocumento, { titulo: string; icono: string }> = {
  ANULAR: { titulo: 'Anular factura manual', icono: 'trash-2' },
  REENVIAR: { titulo: 'Reenviar por correo', icono: 'mail' },
  COMPRADOR: { titulo: 'Corregir el comprador', icono: 'pencil' },
  REINTENTAR: { titulo: 'Reintentar el envío', icono: 'history' },
  DESCARTAR: { titulo: 'Descartar documento', icono: 'trash-2' },
};

/**
 * Las acciones cortas sobre un documento de la empresa (matriz §1): anular una factura manual,
 * reenviar su correo, corregir el comprador de una que espera datos o fue rechazada, y reintentar
 * una en error, rechazada o en contingencia. Un solo diálogo, una llave por apertura.
 */
@Component({
  selector: 'app-accion-documento',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Info, Loader2, Search, TriangleAlert }),
    },
  ],
  templateUrl: './accion-documento.component.html',
  styleUrls: ['../emitir-comun.scss'],
})
export class AccionDocumentoComponent {
  private readonly emision = inject(EmisionContadorService);
  private readonly toast = inject(ToastService);

  readonly idNegocio = input.required<number>();
  readonly hecho = output<void>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  private llave = '';

  protected readonly accion = signal<AccionDocumento>('REINTENTAR');
  protected readonly doc = signal<DocumentoAccion | null>(null);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly motivo = signal('');
  protected readonly correo = signal('');
  protected readonly confirmarOtro = signal(false);
  protected readonly comprador = signal<CompradorFe>({
    tipo_persona: '2',
    tipo_documento: '13',
    numero_documento: '',
  });
  protected readonly buscando = signal(false);

  protected readonly cabecera = computed(() => TITULOS[this.accion()]);
  protected readonly correoDistinto = computed(() => {
    const registrado = (this.doc()?.correo ?? '').trim().toLowerCase();
    const escrito = this.correo().trim().toLowerCase();
    return !!escrito && escrito !== registrado;
  });

  protected readonly listo = computed(() => {
    switch (this.accion()) {
      case 'ANULAR': {
        const n = this.motivo().trim().length;
        return n >= 10 && n <= 250;
      }
      case 'REENVIAR': {
        const c = this.correo().trim();
        if (!c) return false;
        return !this.correoDistinto() || this.confirmarOtro();
      }
      case 'COMPRADOR': {
        const c = this.comprador();
        if (c.numero_documento.trim().length < 3) return false;
        return c.tipo_persona === '1'
          ? !!(c.razon_social ?? '').trim()
          : !!(c.nombres ?? '').trim();
      }
      default:
        return true;
    }
  });

  abrir(accion: AccionDocumento, doc: DocumentoAccion): void {
    this.llave = nuevaLlave();
    this.accion.set(accion);
    this.doc.set(doc);
    this.error.set(null);
    this.motivo.set('');
    this.correo.set(doc.correo ?? '');
    this.confirmarOtro.set(false);
    this.comprador.set({
      tipo_persona: '2',
      tipo_documento: '13',
      numero_documento: '',
      nombres: '',
      razon_social: '',
      correo: '',
    });
    const d = this.dialogo()?.nativeElement;
    if (d && !d.open) d.showModal();
  }

  cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected ponerComprador(campo: keyof CompradorFe, valor: string): void {
    this.comprador.update((c) => {
      const nuevo = { ...c, [campo]: valor } as CompradorFe;
      if (campo === 'tipo_documento') nuevo.tipo_persona = valor === '31' ? '1' : '2';
      return nuevo;
    });
  }

  protected buscarComprador(): void {
    const c = this.comprador();
    if (c.numero_documento.trim().length < 3 || this.buscando()) return;
    this.buscando.set(true);
    this.emision.buscarComprador(this.idNegocio(), c.tipo_documento, c.numero_documento).subscribe({
      next: (r) => {
        this.buscando.set(false);
        if (!r.encontrado) return;
        this.comprador.update((a) => ({
          ...a,
          tipo_persona: (r.tipo_persona as CompradorFe['tipo_persona']) ?? a.tipo_persona,
          dv: r.dv ?? a.dv,
          razon_social: r.razon_social ?? a.razon_social,
          nombres: r.nombres ?? a.nombres,
          correo: r.correo ?? a.correo,
          direccion: r.direccion ?? a.direccion,
        }));
      },
      error: () => this.buscando.set(false),
    });
  }

  protected enviar(): void {
    const doc = this.doc();
    if (!doc || this.enviando() || !this.listo()) return;
    this.enviando.set(true);
    this.error.set(null);
    const id = this.idNegocio();
    // Un 200 no es un éxito si la DIAN volvió a rechazar: el estado manda (juez UI 2026-12-01).
    const fin = (mensaje: string, estado?: string) => {
      this.enviando.set(false);
      this.dialogo()?.nativeElement.close();
      if (estado === 'RECHAZADO' || estado === 'ERROR')
        this.toast.error(mensaje || 'La DIAN no lo aceptó. Revisa el motivo en la lista.');
      else if (estado && estado !== 'ACEPTADO') this.toast.info(mensaje || 'Se está procesando.');
      else this.toast.exito(mensaje);
      this.hecho.emit();
    };
    const falla = (err: unknown) => {
      this.enviando.set(false);
      this.error.set(errorDeEmision(err, 'No se pudo completar la acción.').message);
    };
    switch (this.accion()) {
      case 'ANULAR':
        this.emision.anular(id, doc.id, this.motivo().trim(), this.llave).subscribe({
          next: (r) =>
            fin(r.nota?.mensaje ?? 'La factura se anuló antes de enviarse.', r.nota?.estado),
          error: falla,
        });
        break;
      case 'REENVIAR':
        this.emision
          .reenviarCorreo(
            id,
            doc.id,
            {
              correo: this.correo().trim(),
              confirmar_otro_correo: this.correoDistinto() ? true : undefined,
            },
            this.llave,
          )
          .subscribe({
            next: (r) => (r.enviado ? fin(`Enviado a ${r.email}.`) : falla(null)),
            error: falla,
          });
        break;
      case 'COMPRADOR': {
        const c = this.comprador();
        const limpio: CompradorFe = {
          tipo_persona: c.tipo_persona,
          tipo_documento: c.tipo_documento,
          numero_documento: c.numero_documento.trim(),
          dv: c.dv || null,
          razon_social: c.tipo_persona === '1' ? (c.razon_social ?? '').trim() : null,
          nombres: c.tipo_persona === '2' ? (c.nombres ?? '').trim() : null,
          correo: (c.correo ?? '').trim() || null,
          direccion: (c.direccion ?? '').trim() || null,
        };
        this.emision.corregirComprador(id, doc.id, limpio, this.llave).subscribe({
          next: (r) => fin(r.mensaje, r.estado),
          error: falla,
        });
        break;
      }
      case 'DESCARTAR':
        this.emision.descartar(id, doc.id, this.llave).subscribe({
          next: () => fin('Documento descartado. Ya no aparece en Errores.'),
          error: falla,
        });
        break;
      default:
        this.emision
          .reintentar(id, doc.id, this.llave)
          .subscribe({ next: (r) => fin(r.mensaje, r.estado), error: falla });
    }
  }
}
