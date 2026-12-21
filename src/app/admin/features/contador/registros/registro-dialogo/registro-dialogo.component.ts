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
  TriangleAlert,
  UserPlus,
} from '../../../../../core/icons/phosphor';

import { CategoriaGasto, FormaPagoRegistro } from '../../../../models/contador.models';
import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../../../shared/toast/toast.service';
import { dinero } from '../../contador-utils';
import { errorDeEmision, nuevaLlave } from '../../emitir/emision.service';
import { hoyBogota } from '../../soporte/ds-dialogo/ds-dialogo.component';
import { SoporteContadorService } from '../../soporte/soporte.service';
import { TerceroFiscal } from '../../soporte/soporte.models';
import { TerceroDialogoComponent } from '../../soporte/tercero-dialogo/tercero-dialogo.component';
import { RegistrosContadorService } from '../registros.service';
import {
  CATEGORIAS_GASTO,
  MEDIOS_REGISTRO,
  MedioRegistro,
  PosibleDuplicado,
  RegistroEditable,
  RegistroPeticion,
  RegistroPortal,
  TipoRegistro,
} from '../registros.models';

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Texto de un campo numérico a número (acepta coma decimal); vacío o inválido = 0. */
const aNumero = (texto: string): number => {
  const n = Number(String(texto).replace(',', '.').trim());
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * «Registrar compra» y «Registrar gasto» (y corregirlos): lo que la contadora anota en el LIBRO
 * PROPIO del portal cuando el negocio no lo registró en su caja. No cambia la caja ni el inventario.
 *
 * Una compra pide proveedor; un gasto lo admite opcional y lleva categoría. El total es la suma del
 * subtotal y el impuesto (se calcula, no se escribe). Antes de guardar hay un paso de confirmación.
 * Cada apertura crea UNA Idempotency-Key, que se reutiliza en los reintentos (doble clic protegido).
 */
@Component({
  selector: 'app-registro-dialogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent, TerceroDialogoComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Info, Loader2, TriangleAlert, UserPlus }),
    },
  ],
  templateUrl: './registro-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss', './registro-dialogo.component.scss'],
})
export class RegistroDialogoComponent {
  private readonly registros = inject(RegistrosContadorService);
  private readonly soporte = inject(SoporteContadorService);
  private readonly toast = inject(ToastService);

  readonly idNegocio = input.required<number>();
  readonly guardado = output<RegistroPortal>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly dialogoTercero = viewChild(TerceroDialogoComponent);

  protected readonly MEDIOS = MEDIOS_REGISTRO;
  protected readonly CATEGORIAS = CATEGORIAS_GASTO;
  protected readonly dinero = dinero;
  protected readonly hoy = signal(hoyBogota());

  protected readonly tipo = signal<TipoRegistro>('COMPRA');
  /** Si se está corrigiendo un registro, su id; `null` si es uno nuevo. */
  protected readonly editando = signal<number | null>(null);
  protected readonly terceros = signal<TerceroFiscal[]>([]);
  protected readonly cargandoTerceros = signal(false);
  protected readonly idTercero = signal<number | null>(null);
  protected readonly fecha = signal(hoyBogota());
  protected readonly referencia = signal('');
  protected readonly concepto = signal('');
  protected readonly categoria = signal<CategoriaGasto | ''>('');
  protected readonly subtotal = signal('');
  protected readonly impuesto = signal('');
  protected readonly medioPago = signal<MedioRegistro>('10');
  protected readonly formaPago = signal<FormaPagoRegistro>('CONTADO');
  protected readonly conFactura = signal(false);
  protected readonly cufe = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Segundo paso: el resumen y «Sí, guardar». */
  protected readonly revisando = signal(false);
  /** Lo ya anotado que se parece (se consulta al pasar a la confirmación). Avisa, no bloquea. */
  protected readonly parecidos = signal<PosibleDuplicado[]>([]);
  /**
   * Primera pregunta, «¿Qué pagó el negocio?», cuando se abre sin saber si es compra o gasto (el botón
   * único «Registrar compra o gasto»). Con el tipo ya dicho —o al corregir— no se pregunta.
   */
  protected readonly eligiendo = signal(false);
  private llave = '';

  protected readonly esCompra = computed(() => this.tipo() === 'COMPRA');
  protected readonly total = computed(() =>
    r2(aNumero(this.subtotal()) + aNumero(this.impuesto())),
  );
  protected readonly tercero = computed(
    () => this.terceros().find((t) => t.id_tercero === this.idTercero()) ?? null,
  );
  protected readonly titulo = computed(() => {
    if (this.eligiendo()) return 'Registrar compra o gasto';
    const t = this.esCompra() ? 'compra' : 'gasto';
    return this.editando() ? `Corregir ${t}` : `Registrar ${t}`;
  });
  protected readonly fechaFutura = computed(() => this.fecha() > this.hoy());
  protected readonly valido = computed(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.fecha()) || this.fechaFutura()) return false;
    if (this.esCompra() && !this.idTercero()) return false;
    if (!this.esCompra() && !this.categoria()) return false;
    if (this.concepto().trim().length === 0) return false;
    return this.total() > 0;
  });

  /**
   * Abre vacío para anotar una compra o un gasto nuevos. Sin `tipo`, empieza preguntando
   * «¿Qué pagó el negocio?» para que la contadora no tenga que saber la diferencia de antemano.
   */
  abrirNuevo(tipo?: TipoRegistro): void {
    this.iniciar(tipo ?? 'COMPRA', null);
    this.eligiendo.set(!tipo);
    this.mostrar();
  }

  protected elegirTipo(tipo: TipoRegistro): void {
    this.tipo.set(tipo);
    this.eligiendo.set(false);
  }

  /** «Cambiar»: volver a la pregunta (solo en un registro nuevo y antes de la confirmación). */
  protected cambiarTipo(): void {
    this.eligiendo.set(true);
  }

  /** Abre con los datos de un registro del portal que todavía no tiene documento soporte. */
  abrirEditar(r: RegistroEditable): void {
    this.iniciar(r.tipo, r.id_registro);
    this.idTercero.set(r.id_tercero);
    this.fecha.set(r.fecha);
    this.referencia.set(r.referencia ?? '');
    this.concepto.set(r.concepto);
    this.categoria.set(r.categoria ?? '');
    this.subtotal.set(String(r.subtotal));
    this.impuesto.set(r.impuesto ? String(r.impuesto) : '');
    this.medioPago.set(r.medio_dian);
    this.formaPago.set(r.forma_pago);
    this.conFactura.set(r.con_factura_electronica);
    this.cufe.set(r.cufe ?? '');
    this.mostrar();
  }

  private iniciar(tipo: TipoRegistro, editando: number | null): void {
    this.tipo.set(tipo);
    this.editando.set(editando);
    this.hoy.set(hoyBogota());
    this.fecha.set(this.hoy());
    this.idTercero.set(null);
    this.referencia.set('');
    this.concepto.set('');
    this.categoria.set('');
    this.subtotal.set('');
    this.impuesto.set('');
    this.medioPago.set('10');
    this.formaPago.set('CONTADO');
    this.conFactura.set(false);
    this.cufe.set('');
    this.error.set(null);
    this.enviando.set(false);
    this.revisando.set(false);
    this.eligiendo.set(false);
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

  protected elegirForma(forma: FormaPagoRegistro): void {
    this.formaPago.set(forma);
    // A crédito todavía no se pagó: el medio de pago no aplica, el servidor lo guarda como «Otro».
    if (forma === 'CREDITO') this.medioPago.set('ZZZ');
    else if (this.medioPago() === 'ZZZ') this.medioPago.set('10');
  }

  /** Pregunta si ya hay algo igual (del negocio o del portal). Si falla, no se muestra nada. */
  private buscarParecidos(): void {
    this.parecidos.set([]);
    this.registros
      .posiblesDuplicados(this.idNegocio(), {
        total: this.total(),
        fecha: this.fecha(),
        referencia: this.referencia().trim() || null,
        excepto: this.editando(),
      })
      .subscribe({
        next: (lista) => this.parecidos.set(lista),
        error: () => this.parecidos.set([]),
      });
  }

  protected textoParecido(p: PosibleDuplicado): string {
    const [a, m, d] = p.fecha.split('-').map(Number);
    const mes = [
      'ene',
      'feb',
      'mar',
      'abr',
      'may',
      'jun',
      'jul',
      'ago',
      'sep',
      'oct',
      'nov',
      'dic',
    ][m - 1];
    const quien = p.registrado_por_negocio ? 'registrado por el negocio' : 'anotado en el portal';
    const que = p.tipo === 'GASTO' ? 'un gasto' : 'una compra';
    const extra = [p.nombre, p.categoria].filter(Boolean).join(' · ');
    return `${que[0].toUpperCase()}${que.slice(1)} del ${d}-${mes}-${a} de ${dinero(p.total)}${extra ? ` (${extra})` : ''}, ${quien}.`;
  }

  protected guardar(): void {
    if (!this.valido() || this.enviando()) return;
    if (!this.revisando()) {
      this.error.set(null);
      this.revisando.set(true);
      this.buscarParecidos();
      return;
    }
    const subtotal = aNumero(this.subtotal());
    const impuesto = aNumero(this.impuesto());
    const datos: RegistroPeticion = {
      tipo: this.tipo(),
      fecha: this.fecha(),
      id_tercero: this.idTercero(),
      referencia: this.referencia().trim() || null,
      concepto: this.concepto().trim(),
      categoria: this.esCompra() ? null : ((this.categoria() || null) as CategoriaGasto | null),
      subtotal,
      impuesto,
      total: r2(subtotal + impuesto),
      medio_pago: this.medioPago(),
      forma_pago: this.formaPago(),
      con_factura_electronica: this.conFactura(),
      cufe: this.conFactura() ? this.cufe().trim() || null : null,
    };
    const id = this.editando();
    const peticion = id
      ? this.registros.corregir(this.idNegocio(), id, datos, this.llave)
      : this.registros.crear(this.idNegocio(), datos, this.llave);
    this.enviando.set(true);
    this.error.set(null);
    peticion.subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        this.toast.exito(
          id
            ? 'Registro corregido'
            : this.esCompra()
              ? 'Compra registrada en el portal'
              : 'Gasto registrado en el portal',
        );
        this.guardado.emit(r);
      },
      error: (err) => {
        this.enviando.set(false);
        this.revisando.set(false);
        this.error.set(errorDeEmision(err, 'No se pudo guardar el registro.').message);
      },
    });
  }
}
