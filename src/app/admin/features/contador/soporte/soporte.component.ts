import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, combineLatest, filter, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Ban,
  CircleAlert,
  CircleCheck,
  Clock,
  CalendarDays,
  FilePlus2,
  FileText,
  Info,
  Loader2,
  Pencil,
  Receipt,
  RefreshCw,
  Send,
  Tag,
  TriangleAlert,
  XCircle,
} from '../../../../core/icons/phosphor';

import { FichaEstado } from '../ficha-empresa/ficha-estado';
import {
  ESTADO_DOCUMENTO,
  dinero,
  fechaHora,
  mensajeDeError,
  mensajeDeErrorDescarga,
} from '../contador-utils';
import { guardarArchivo } from '../../../data-access/contador.service';
import { CATEGORIAS_GASTO, textoCategoria } from '../registros/registros.models';
import { SoporteContadorService } from './soporte.service';
import {
  CONCEPTOS_AJUSTE,
  ClaseSoporte,
  DocumentoSoporte,
  ListaSoporte,
  TipoSoporte,
} from './soporte.models';
import { DsDialogoComponent } from './ds-dialogo/ds-dialogo.component';
import { DsSemanalDialogoComponent } from './ds-semanal-dialogo/ds-semanal-dialogo.component';
import { NotaAjusteDialogoComponent } from './nota-ajuste-dialogo/nota-ajuste-dialogo.component';
import { EstadoDocumentoFe } from '../../../models/contador.models';
import { ModalCabeceraComponent } from '../../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../../shared/toast/toast.service';
import { errorDeEmision, nuevaLlave } from '../emitir/emision.service';
import { ResumenSoporte, TerceroFiscal } from './soporte.models';

type Filtro = 'todos' | TipoSoporte;

const ORIGEN: Record<string, string> = {
  'RESTAURANTE:COMPRA': 'Compra',
  'CELULARES:COMPRA': 'Compra',
  'CONTADOR:SOPORTE': 'Suelto',
};
const MODO: Record<string, string> = {
  LIGADO: 'Contador del negocio',
  PROPIO: 'Contador independiente',
  ADMIN: 'Administrador',
};

/**
 * Pestaña «Soporte» de la ficha (ADR-034 Enmienda 1 §6): los documentos soporte (DS, 05) y sus notas
 * de ajuste (NAS, 95) del periodo, el DS suelto y la nota de ajuste. Si el documento soporte no está
 * habilitado para la empresa, un estado vacío explica qué falta (la habilitación ante la DIAN es por
 * negocio y la enciende EscalApp). El DS sobre una compra se hace desde la pestaña Compras.
 */
@Component({
  selector: 'app-soporte-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LucideAngularModule,
    DsDialogoComponent,
    DsSemanalDialogoComponent,
    NotaAjusteDialogoComponent,
    ModalCabeceraComponent,
  ],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Ban,
        CircleAlert,
        CircleCheck,
        CalendarDays,
        Clock,
        FilePlus2,
        FileText,
        Info,
        Loader2,
        Pencil,
        Receipt,
        RefreshCw,
        Send,
        Tag,
        TriangleAlert,
        XCircle,
      }),
    },
  ],
  templateUrl: './soporte.component.html',
  styleUrls: ['../contador-comun.scss', '../emitir/emitir-comun.scss', './soporte.component.scss'],
})
export class SoporteEmpresaComponent {
  private readonly soporte = inject(SoporteContadorService);
  private readonly toast = inject(ToastService);
  protected readonly estado = inject(FichaEstado);
  private readonly dialogoVendedor = viewChild<ElementRef<HTMLDialogElement>>('dialogoVendedor');
  private readonly dialogoClase = viewChild<ElementRef<HTMLDialogElement>>('dialogoClase');

  /** «Clasificar»: compra o gasto (y categoría) de un DS suelto. */
  protected readonly clasificando = signal<DocumentoSoporte | null>(null);
  protected readonly claseElegida = signal<ClaseSoporte | null>(null);
  protected readonly categoriaElegida = signal('');
  protected readonly errorClase = signal<string | null>(null);
  protected readonly CATEGORIAS_GASTO = CATEGORIAS_GASTO;
  protected readonly textoCategoria = textoCategoria;
  protected readonly claseValida = computed(
    () =>
      this.claseElegida() === 'COMPRA' ||
      (this.claseElegida() === 'GASTO' && !!this.categoriaElegida()),
  );
  /** Cuántos DS sueltos del periodo aún no dicen si son compra o gasto. */
  protected readonly sinClasificar = computed(
    () => (this.datos()?.documentos ?? []).filter((d) => this.esSuelto(d) && !d.clase).length,
  );

  /** El documento con una petición en vuelo (un clic a la vez por fila). */
  protected readonly ocupado = signal<string | null>(null);
  /** «Cambiar vendedor» de un DS rechazado. */
  protected readonly corrigiendo = signal<DocumentoSoporte | null>(null);
  protected readonly terceros = signal<TerceroFiscal[]>([]);
  protected readonly idTercero = signal<number | null>(null);
  protected readonly motivoObligado = signal('');
  protected readonly errorVendedor = signal<string | null>(null);
  private llaveVendedor = '';
  protected readonly terceroElegido = computed(
    () => this.terceros().find((t) => t.id_tercero === this.idTercero()) ?? null,
  );
  protected readonly pideMotivo = computed(() => {
    const t = this.terceroElegido();
    return !!t && t.responsabilidades.includes('O-48') && !t.confirmado_obligado_motivo;
  });

  private readonly dialogoDs = viewChild(DsDialogoComponent);
  private readonly dialogoSemanal = viewChild(DsSemanalDialogoComponent);
  private readonly dialogoNota = viewChild(NotaAjusteDialogoComponent);

  protected readonly dinero = dinero;
  protected readonly fechaHora = fechaHora;
  protected readonly ORIGEN = ORIGEN;
  protected readonly MODO = MODO;

  protected readonly datos = signal<ListaSoporte | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly filtro = signal<Filtro>('todos');
  private readonly recargas = signal(0);

  protected readonly mes = computed(() => this.estado.lapso());
  protected readonly documentos = computed(() => {
    const lista = this.datos()?.documentos ?? [];
    const f = this.filtro();
    return f === 'todos' ? lista : lista.filter((d) => d.tipo === f);
  });
  protected readonly cuenta = computed(() => {
    const lista = this.datos()?.documentos ?? [];
    return {
      DS: lista.filter((d) => d.tipo === 'DS').length,
      NAS: lista.filter((d) => d.tipo === 'NAS').length,
    };
  });

  constructor() {
    combineLatest([
      toObservable(this.estado.idNegocio),
      toObservable(this.estado.periodo),
      toObservable(this.estado.rango),
      toObservable(this.recargas),
    ])
      .pipe(
        filter(([id, periodo]) => !!id && !!periodo),
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap(([id, periodo, rango]) =>
          this.soporte.listar(id as number, periodo, rango).pipe(
            catchError((err) => {
              this.error.set(mensajeDeError(err, 'No se pudieron cargar los documentos soporte.'));
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((d) => {
        this.cargando.set(false);
        if (d) this.datos.set(d);
      });
  }

  protected recargar(): void {
    this.recargas.update((n) => n + 1);
  }

  protected estadoDe(d: DocumentoSoporte) {
    return (
      ESTADO_DOCUMENTO[d.estado as EstadoDocumentoFe] ?? {
        texto: d.estado,
        tono: 'neutro' as const,
        icono: 'clock',
      }
    );
  }

  protected concepto(d: DocumentoSoporte): string {
    return CONCEPTOS_AJUSTE.find((c) => c.codigo === d.concepto_nota)?.texto ?? '';
  }

  /** Nota de ajuste: solo sobre un DS aceptado. */
  protected ajustable(d: DocumentoSoporte): boolean {
    return d.tipo === 'DS' && d.estado === 'ACEPTADO';
  }

  /** RECHAZADO, ERROR o CONTINGENCIA: se puede reintentar (mismo número). */
  protected reintentable(d: DocumentoSoporte): boolean {
    return ['RECHAZADO', 'ERROR', 'CONTINGENCIA'].includes(d.estado);
  }

  private avisarResultado(r: ResumenSoporte): void {
    if (r.estado === 'ACEPTADO') this.toast.exito(r.mensaje || 'La DIAN lo aceptó.');
    else if (r.estado === 'RECHAZADO' || r.estado === 'ERROR')
      this.toast.error(r.mensaje || 'La DIAN no lo aceptó: revisa el motivo en la fila.');
    else this.toast.info(r.mensaje || 'Se está procesando.');
  }

  protected reintentar(d: DocumentoSoporte): void {
    const id = this.estado.idNegocio();
    if (!id || this.ocupado()) return;
    this.ocupado.set(d.id_documento);
    this.soporte.reintentar(id, d.id_documento, nuevaLlave()).subscribe({
      next: (r) => {
        this.ocupado.set(null);
        this.avisarResultado(r);
        this.recargar();
      },
      error: (err) => {
        this.ocupado.set(null);
        this.toast.error(errorDeEmision(err, 'No se pudo reintentar.').message);
      },
    });
  }

  protected abrirVendedor(d: DocumentoSoporte): void {
    const id = this.estado.idNegocio();
    if (!id) return;
    this.corrigiendo.set(d);
    this.idTercero.set(null);
    this.motivoObligado.set('');
    this.errorVendedor.set(null);
    this.llaveVendedor = nuevaLlave();
    this.dialogoVendedor()?.nativeElement.showModal();
    this.soporte.terceros(id).subscribe({
      next: (lista) => this.terceros.set(lista.filter((t) => !t.obligado_facturar && !t.es_generico)),
      error: (err) =>
        this.errorVendedor.set(
          errorDeEmision(err, 'No se pudieron cargar los vendedores.').message,
        ),
    });
  }

  protected cerrarVendedor(): void {
    if (this.ocupado()) return;
    this.dialogoVendedor()?.nativeElement.close();
  }

  protected guardarVendedor(): void {
    const id = this.estado.idNegocio();
    const d = this.corrigiendo();
    const t = this.idTercero();
    if (!id || !d || !t || this.ocupado()) return;
    if (this.pideMotivo() && this.motivoObligado().trim().length < 10) return;
    this.ocupado.set(d.id_documento);
    this.errorVendedor.set(null);
    this.soporte
      .corregirVendedor(
        id,
        d.id_documento,
        {
          id_tercero: t,
          confirmar_obligado_motivo: this.pideMotivo() ? this.motivoObligado().trim() : null,
        },
        this.llaveVendedor,
      )
      .subscribe({
        next: (r) => {
          this.ocupado.set(null);
          this.dialogoVendedor()?.nativeElement.close();
          this.avisarResultado(r);
          this.recargar();
        },
        error: (err) => {
          this.ocupado.set(null);
          this.errorVendedor.set(errorDeEmision(err, 'No se pudo corregir el vendedor.').message);
        },
      });
  }

  /** DS suelto: el que se hizo sin compra ni gasto detrás (pestaña Soporte → «Nuevo»). */
  protected esSuelto(d: DocumentoSoporte): boolean {
    return d.tipo === 'DS' && d.origen === 'CONTADOR:SOPORTE';
  }

  /** «Compra», «Gasto · Arriendo» o null si no está clasificado. */
  protected textoClase(d: DocumentoSoporte): string | null {
    if (d.clase === 'COMPRA') return 'Compra';
    if (d.clase === 'GASTO') return d.categoria ? `Gasto · ${textoCategoria(d.categoria)}` : 'Gasto';
    return null;
  }

  protected abrirClasificar(d: DocumentoSoporte): void {
    this.clasificando.set(d);
    this.claseElegida.set(d.clase ?? null);
    this.categoriaElegida.set(d.categoria ?? '');
    this.errorClase.set(null);
    this.dialogoClase()?.nativeElement.showModal();
  }

  protected cerrarClasificar(): void {
    if (this.ocupado()) return;
    this.dialogoClase()?.nativeElement.close();
  }

  protected guardarClasificar(): void {
    const id = this.estado.idNegocio();
    const d = this.clasificando();
    const clase = this.claseElegida();
    if (!id || !d || !clase || !this.claseValida() || this.ocupado()) return;
    this.ocupado.set(d.id_documento);
    this.errorClase.set(null);
    this.soporte
      .clasificar(id, d.id_documento, {
        clase,
        categoria: clase === 'GASTO' ? this.categoriaElegida() : null,
      })
      .subscribe({
        next: () => {
          this.ocupado.set(null);
          this.dialogoClase()?.nativeElement.close();
          this.toast.exito('Documento soporte clasificado.');
          this.recargar();
        },
        error: (err) => {
          this.ocupado.set(null);
          this.errorClase.set(mensajeDeError(err, 'No se pudo clasificar el documento.'));
        },
      });
  }

  /** El PDF solo existe cuando la DIAN ya lo recibió (aceptado o en contingencia) y tiene número. */
  protected conPdf(d: DocumentoSoporte): boolean {
    return !!d.numero && ['ACEPTADO', 'CONTINGENCIA'].includes(d.estado);
  }

  /**
   * Abre el PDF en una pestaña nueva para imprimirlo; si el navegador bloquea la ventana, lo
   * descarga. La pestaña se abre ANTES de pedirlo (en el mismo clic) para que no la bloquee.
   */
  protected verPdf(d: DocumentoSoporte): void {
    const id = this.estado.idNegocio();
    if (!id || this.ocupado()) return;
    const ventana = typeof window !== 'undefined' ? window.open('', '_blank') : null;
    this.ocupado.set(d.id_documento);
    this.soporte.pdf(id, d.id_documento).subscribe({
      next: (blob) => {
        this.ocupado.set(null);
        const archivo = new Blob([blob], { type: 'application/pdf' });
        if (ventana) {
          const url = URL.createObjectURL(archivo);
          ventana.location.href = url;
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } else {
          guardarArchivo({ blob: archivo, nombre: `${d.numero || 'documento-soporte'}.pdf` });
        }
      },
      error: async (err) => {
        this.ocupado.set(null);
        ventana?.close();
        this.toast.error(await mensajeDeErrorDescarga(err, 'No se pudo abrir el PDF.'));
      },
    });
  }

  protected nuevoSuelto(): void {
    this.dialogoDs()?.abrirSuelto();
  }

  protected nuevoSemanal(): void {
    this.dialogoSemanal()?.abrir();
  }

  protected notaAjuste(d: DocumentoSoporte): void {
    this.dialogoNota()?.abrir(d.id_documento);
  }
}
