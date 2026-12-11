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
  Plus,
  Trash2,
  TriangleAlert,
  UserPlus,
} from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../../../shared/toast/toast.service';
import { diaCorto, dinero } from '../../contador-utils';
import { errorDeEmision, nuevaLlave } from '../../emitir/emision.service';
import { SoporteContadorService } from '../soporte.service';
import {
  MEDIOS_PAGO,
  OrigenGastoSoporte,
  ResumenSoporte,
  TerceroFiscal,
  VerticalCompra,
} from '../soporte.models';
import { TerceroDialogoComponent } from '../tercero-dialogo/tercero-dialogo.component';
import { CATEGORIAS_GASTO } from '../../registros/registros.models';
import { ClaseSoporte } from '../soporte.models';

/** Lo que el diálogo necesita de una compra para hacerle su documento soporte. */
export interface CompraParaSoporte {
  id: number;
  /** De una compra: su vertical. De un gasto: no se usa (va `gasto`). */
  vertical?: VerticalCompra;
  /** Si es un gasto (de caja o de EscalApp) y no una compra. */
  gasto?: OrigenGastoSoporte;
  /** Si es un registro del libro propio del portal (compra o gasto que anotó la contadora). */
  registro?: boolean;
  /** El proveedor del registro: el DS sale a su nombre y no se cambia aquí (se corrige el registro). */
  idTercero?: number | null;
  /** El registro se pagó a crédito: pide la fecha de vencimiento. */
  credito?: boolean;
  /** Lo que dice el concepto del gasto (el gasto de caja no tiene proveedor). */
  concepto?: string | null;
  fecha: string;
  referencia: string | null;
  proveedor: string | null;
  identificacion: string | null;
  total: number;
}

interface LineaForm {
  id: number;
  descripcion: string;
  cantidad: number;
  valor_unitario: number;
}

const DIAS_EXTEMPORANEO = 6;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function hoyBogota(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Días entre dos fechas `AAAA-MM-DD` (sin horas: sin desfase de zona). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round(
    (Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86400000,
  );
}

/**
 * «Documento soporte»: sobre una compra del negocio (sus líneas y su fecha salen de la compra, que no
 * se modifica) o SUELTO (el contador escribe lo comprado). En los dos el vendedor es un tercero NO
 * obligado a facturar. Cada apertura crea UNA Idempotency-Key, que se reutiliza en sus reintentos.
 */
@Component({
  selector: 'app-ds-dialogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent, TerceroDialogoComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        Info,
        Loader2,
        Plus,
        Trash2,
        TriangleAlert,
        UserPlus,
      }),
    },
  ],
  templateUrl: './ds-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss', './ds-dialogo.component.scss'],
})
export class DsDialogoComponent {
  private readonly soporte = inject(SoporteContadorService);
  private readonly toast = inject(ToastService);

  readonly idNegocio = input.required<number>();
  readonly emitido = output<ResumenSoporte>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly dialogoTercero = viewChild(TerceroDialogoComponent);

  protected readonly MEDIOS_PAGO = MEDIOS_PAGO;
  protected readonly dinero = dinero;
  protected readonly diaCorto = diaCorto;
  protected readonly hoy = signal(hoyBogota());

  protected readonly compra = signal<CompraParaSoporte | null>(null);
  protected readonly terceros = signal<TerceroFiscal[]>([]);
  protected readonly cargandoTerceros = signal(false);
  protected readonly idTercero = signal<number | null>(null);
  protected readonly fecha = signal(hoyBogota());
  protected readonly lineas = signal<LineaForm[]>([]);
  protected readonly formaPago = signal<'1' | '2'>('1');
  protected readonly medioPago = signal('10');
  protected readonly venceEn = signal('');
  protected readonly nota = signal('');
  /** DS suelto: ¿respalda una compra o un gasto? Y si es gasto, su categoría. */
  protected readonly clase = signal<ClaseSoporte | null>(null);
  protected readonly categoria = signal('');
  protected readonly CATEGORIAS_GASTO = CATEGORIAS_GASTO;
  protected readonly motivoObligado = signal('');
  protected readonly pideMotivo = signal(false);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Segundo paso: el resumen y «Sí, emitir» (el documento no se deshace ante la DIAN). */
  protected readonly revisando = signal(false);
  private secuencia = 0;
  private llave = '';

  protected readonly tercero = computed(
    () => this.terceros().find((t) => t.id_tercero === this.idTercero()) ?? null,
  );
  protected readonly total = computed(() =>
    this.compra()
      ? this.compra()!.total
      : r2(
          this.lineas().reduce(
            (a, l) => a + (Number(l.cantidad) || 0) * (Number(l.valor_unitario) || 0),
            0,
          ),
        ),
  );
  protected readonly diasAtras = computed(() =>
    diasEntre(this.compra()?.fecha ?? this.fecha(), this.hoy()),
  );
  protected readonly extemporaneo = computed(() => this.diasAtras() > DIAS_EXTEMPORANEO);
  /** El tercero tiene IVA (O-48) y nadie ha explicado por qué no factura. */
  protected readonly necesitaMotivo = computed(() => {
    const t = this.tercero();
    return (
      this.pideMotivo() ||
      (!!t && t.responsabilidades.includes('O-48') && !t.confirmado_obligado_motivo)
    );
  });
  protected readonly valido = computed(() => {
    const t = this.tercero();
    if (!t || t.obligado_facturar) return false;
    if (this.necesitaMotivo() && this.motivoObligado().trim().length < 10) return false;
    if (this.formaPago() === '2' && !/^\d{4}-\d{2}-\d{2}$/.test(this.venceEn())) return false;
    if (this.compra()) return true;
    if (!this.clase() || (this.clase() === 'GASTO' && !this.categoria())) return false;
    if (this.diasAtras() < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(this.fecha())) return false;
    const ls = this.lineas();
    return (
      ls.length > 0 &&
      ls.every((l) => l.descripcion.trim() && l.cantidad > 0 && l.valor_unitario > 0)
    );
  });

  abrirSuelto(): void {
    this.compra.set(null);
    this.reiniciar();
    this.lineas.set([this.lineaVacia()]);
    this.mostrar();
  }

  abrirCompra(compra: CompraParaSoporte): void {
    this.compra.set(compra);
    this.reiniciar();
    this.mostrar();
  }

  /**
   * DS sobre un gasto de caja o de EscalApp: igual que sobre una compra, pero el tercero siempre se
   * elige (la caja no tiene proveedor; el de EscalApp se escoge entre los vendedores del exterior).
   */
  abrirGasto(gasto: Omit<CompraParaSoporte, 'vertical'> & { gasto: OrigenGastoSoporte }): void {
    this.compra.set(gasto);
    this.reiniciar();
    this.mostrar();
  }

  /**
   * DS sobre un registro del portal: el proveedor ya viene elegido (si lo hay) y el servidor usa el
   * del registro; a crédito se pide cuándo vence.
   */
  abrirRegistro(registro: Omit<CompraParaSoporte, 'vertical' | 'gasto'>): void {
    this.compra.set({ ...registro, registro: true });
    this.reiniciar();
    if (registro.credito) this.formaPago.set('2');
    this.mostrar();
  }

  protected readonly esGasto = computed(() => !!this.compra()?.gasto);
  protected readonly esRegistro = computed(() => !!this.compra()?.registro);
  /** El proveedor del registro está fijo: no se elige otro desde el diálogo. */
  protected readonly terceroFijo = computed(() => !!this.compra()?.idTercero);

  private reiniciar(): void {
    this.hoy.set(hoyBogota());
    this.fecha.set(this.hoy());
    this.idTercero.set(null);
    this.formaPago.set('1');
    this.medioPago.set('10');
    this.venceEn.set('');
    this.nota.set('');
    this.clase.set(null);
    this.categoria.set('');
    this.motivoObligado.set('');
    this.pideMotivo.set(false);
    this.error.set(null);
    this.enviando.set(false);
    this.revisando.set(false);
    this.llave = nuevaLlave();
  }

  private mostrar(): void {
    this.dialogo()?.nativeElement.showModal();
    this.cargarTerceros();
  }

  private cargarTerceros(elegir: number | null = null): void {
    this.cargandoTerceros.set(true);
    this.soporte.terceros(this.idNegocio()).subscribe({
      next: (lista) => {
        // «Consumidor final / Otros» no tiene documento soporte: no se ofrece como vendedor.
        this.terceros.set(lista.filter((t) => !t.es_generico));
        this.cargandoTerceros.set(false);
        if (elegir) this.idTercero.set(elegir);
        else if (this.compra()?.idTercero) this.idTercero.set(this.compra()!.idTercero!);
        else if (this.compra()?.identificacion) {
          // Si el proveedor de la compra ya está registrado como tercero, se propone.
          const ident = this.compra()!.identificacion!.replace(/\D/g, '');
          const igual = lista.find((t) => ident && t.numero_documento.replace(/\D/g, '') === ident);
          if (igual) this.idTercero.set(igual.id_tercero);
        }
      },
      error: (err) => {
        this.cargandoTerceros.set(false);
        this.error.set(errorDeEmision(err, 'No se pudieron cargar los vendedores.').message);
      },
    });
  }

  protected nuevoTercero(): void {
    const c = this.compra();
    this.dialogoTercero()?.abrir(
      null,
      c
        ? {
            nombre: c.proveedor ?? '',
            numero_documento: (c.identificacion ?? '').replace(/\D/g, ''),
          }
        : {},
    );
  }

  protected terceroGuardado(t: TerceroFiscal): void {
    this.cargarTerceros(t.id_tercero);
  }

  protected cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  private lineaVacia(): LineaForm {
    this.secuencia += 1;
    return { id: this.secuencia, descripcion: '', cantidad: 1, valor_unitario: 0 };
  }

  protected agregarLinea(): void {
    this.lineas.update((ls) => [...ls, this.lineaVacia()]);
  }

  protected quitarLinea(id: number): void {
    this.lineas.update((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls));
  }

  protected cambiarLinea(id: number, campo: keyof Omit<LineaForm, 'id'>, valor: string): void {
    this.lineas.update((ls) =>
      ls.map((l) =>
        l.id === id ? { ...l, [campo]: campo === 'descripcion' ? valor : Number(valor) || 0 } : l,
      ),
    );
  }

  protected emitir(): void {
    if (!this.valido() || this.enviando()) return;
    if (!this.revisando()) {
      this.error.set(null);
      this.revisando.set(true);
      return;
    }
    const motivo = this.necesitaMotivo() ? this.motivoObligado().trim() : null;
    const vence = this.formaPago() === '2' ? this.venceEn() : null;
    const c = this.compra();
    const cuerpoCompra = {
      id_tercero: this.idTercero()!,
      confirmar_obligado_motivo: motivo,
      medio_pago: this.medioPago(),
      vence_en: vence,
    };
    const peticion = c?.registro
      ? this.soporte.emitirDesdeRegistro(
          this.idNegocio(),
          c.id,
          // Con proveedor en el registro, el DS sale a su nombre: no se manda otro.
          { ...cuerpoCompra, id_tercero: c.idTercero ? undefined : this.idTercero()! },
          this.llave,
        )
      : c?.gasto
        ? this.soporte.emitirDesdeGasto(this.idNegocio(), c.gasto, c.id, cuerpoCompra, this.llave)
        : c
        ? this.soporte.emitirDesdeCompra(
            this.idNegocio(),
            c.vertical ?? 'restaurante',
            c.id,
            cuerpoCompra,
            this.llave,
          )
        : this.soporte.emitirSuelto(
            this.idNegocio(),
            {
              id_tercero: this.idTercero()!,
              fecha_operacion: this.fecha(),
              items: this.lineas().map((l) => ({
                descripcion: l.descripcion.trim(),
                cantidad: l.cantidad,
                valor_unitario: l.valor_unitario,
              })),
              forma_pago: this.formaPago(),
              medio_pago: this.medioPago(),
              vence_en: vence,
              nota: this.nota().trim() || null,
              confirmar_obligado_motivo: motivo,
              clase: this.clase()!,
              categoria: this.clase() === 'GASTO' ? this.categoria() : null,
            },
            this.llave,
          );
    this.enviando.set(true);
    this.error.set(null);
    peticion.subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        if (r.estado === 'ACEPTADO') this.toast.exito(r.mensaje || 'Documento soporte creado');
        else if (r.estado === 'RECHAZADO' || r.estado === 'ERROR')
          this.toast.error(r.mensaje || 'La DIAN no lo aceptó. Corrígelo desde la lista.');
        else this.toast.info(r.mensaje || 'Se está procesando.');
        if (r.aviso_extemporaneo) {
          this.toast.aviso(
            'La compra tiene más de 6 días: el documento soporte quedó extemporáneo.',
          );
        }
        this.emitido.emit(r);
      },
      error: (err) => {
        this.enviando.set(false);
        this.revisando.set(false);
        const e = errorDeEmision(err, 'No se pudo crear el documento soporte.');
        if (
          e.code === 'FE_DS_VENDEDOR_OBLIGADO' &&
          (e.data as unknown as { requiere_motivo?: boolean } | null)?.requiere_motivo
        ) {
          this.pideMotivo.set(true);
        }
        this.error.set(e.message);
      },
    });
  }
}
