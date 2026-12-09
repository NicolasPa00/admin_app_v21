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
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  CircleAlert,
  Info,
  Loader2,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
} from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../../../shared/toast/toast.service';
import { ContadorService } from '../../../../data-access/contador.service';
import { dinero, fechaHora } from '../../contador-utils';
import { EmisionContadorService, errorDeEmision, nuevaLlave } from '../emision.service';
import {
  CompradorFe,
  EstadoEmision,
  FacturaManualPeticion,
  ResumenFacturaManual,
} from '../emision.models';

interface LineaForm {
  id: number;
  descripcion: string;
  cantidad: number;
  precio: number;
  /** `codigo|tarifa`, p. ej. `01|19`. */
  impuesto: string;
  descuento: number;
}

interface PagoForm {
  id: number;
  codigo: string;
  valor: number;
}

const COMPRADOR_VACIO: CompradorFe = {
  tipo_persona: '1',
  tipo_documento: '31',
  numero_documento: '',
  dv: null,
  razon_social: '',
  nombres: '',
  correo: '',
  telefono: '',
  direccion: '',
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Hoy en Bogotá, `AAAA-MM-DD` (el servidor no acepta un vencimiento anterior). */
export function hoyBogota(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * «Facturar una venta» del Portal del contador: la factura MANUAL, una venta libre sin pedido
 * (matriz §1). No mueve caja ni inventario; si es de contado, queda como alerta para que el negocio
 * la concilie. Se abre con `abrir()`; cada apertura crea UNA Idempotency-Key que se reutiliza en
 * los reintentos del mismo formulario.
 */
@Component({
  selector: 'app-factura-manual',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent, RouterLink],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        Info,
        Loader2,
        Plus,
        Search,
        Trash2,
        TriangleAlert,
      }),
    },
  ],
  templateUrl: './factura-manual.component.html',
  styleUrls: ['../emitir-comun.scss', './factura-manual.component.scss'],
})
export class FacturaManualComponent {
  private readonly emision = inject(EmisionContadorService);
  private readonly toast = inject(ToastService);
  private readonly contador = inject(ContadorService);

  readonly idNegocio = input.required<number>();
  readonly estado = input.required<EstadoEmision>();
  readonly emitido = output<ResumenFacturaManual>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly dinero = dinero;
  protected readonly fechaHora = fechaHora;
  protected readonly hoy = signal(hoyBogota());

  private secuencia = 0;
  private llave = '';

  protected readonly consumidorFinal = signal(false);
  protected readonly comprador = signal<CompradorFe>({ ...COMPRADOR_VACIO });
  protected readonly buscando = signal(false);
  protected readonly lineas = signal<LineaForm[]>([]);
  protected readonly formaPago = signal<'1' | '2'>('1');
  protected readonly venceEn = signal('');
  protected readonly pagos = signal<PagoForm[]>([]);
  protected readonly solicitadaPor = signal('');
  protected readonly soporte = signal('');
  protected readonly nota = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly coincidencias = signal<
    { numero: string | null; fecha: string; total: number }[]
  >([]);
  protected readonly confirmarDuplicado = signal(false);
  /** Segundo paso: el resumen y «Sí, emitir». En producción no hay vuelta atrás ante la DIAN. */
  protected readonly revisando = signal(false);
  /** Precios escritos ANTES de impuesto (la base de una cotización B2B); el servidor suma el impuesto. */
  protected readonly sinImpuesto = signal(false);

  /**
   * El NIT del comprador es de un proveedor del negocio: casi seguro quería registrar una COMPRA y no
   * facturar una venta (pasó en Mi Pueblo Pastuso, 2026-12-07). Solo avisa; no bloquea, porque un
   * proveedor también puede ser cliente.
   */
  protected readonly proveedorDetectado = signal<{ nombre: string | null } | null>(null);
  private readonly documentoEscrito = new Subject<string>();

  constructor() {
    this.documentoEscrito
      .pipe(
        debounceTime(400),
        distinctUntilChanged(),
        switchMap((doc) =>
          doc.replace(/\D/g, '').length < 5 || this.consumidorFinal()
            ? of(null)
            : this.contador.esProveedor(this.idNegocio(), doc).pipe(catchError(() => of(null))),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((r) => this.proveedorDetectado.set(r?.es_proveedor ? { nombre: r.nombre } : null));
  }

  protected readonly impuestos = computed(() => this.estado().impuestos ?? []);
  protected readonly medios = computed(() => this.estado().medios_pago ?? []);

  protected readonly total = computed(() =>
    r2(this.lineas().reduce((s, l) => s + this.totalLinea(l), 0)),
  );
  protected readonly nombreComprador = computed(() => {
    if (this.consumidorFinal()) return 'Consumidor final';
    const c = this.comprador();
    const nombre = (c.tipo_persona === '1' ? c.razon_social : c.nombres) ?? '';
    return `${nombre.trim() || 'Sin nombre'} · ${c.numero_documento}`;
  });
  protected readonly pagado = computed(() =>
    r2(this.pagos().reduce((s, p) => s + (Number(p.valor) || 0), 0)),
  );
  /** Con un solo medio de pago, su valor es el total (no hay que escribirlo dos veces). */
  protected readonly unPago = computed(() => this.pagos().length === 1);
  protected readonly cuadra = computed(
    () => this.unPago() || Math.abs(this.total() - this.pagado()) < 0.01,
  );
  protected readonly sobreTope = computed(
    () => this.total() > (this.estado().tope_aviso_manual ?? Infinity),
  );

  protected readonly faltan = computed(() => {
    const f: string[] = [];
    if (!this.consumidorFinal()) {
      const c = this.comprador();
      if ((c.numero_documento ?? '').trim().length < 3) f.push('el documento del comprador');
      if (c.tipo_persona === '1' && !(c.razon_social ?? '').trim()) f.push('la razón social');
      if (c.tipo_persona === '2' && !(c.nombres ?? '').trim()) f.push('el nombre del comprador');
    }
    if (this.lineas().some((l) => !l.descripcion.trim() || !(l.cantidad > 0) || !(l.precio > 0))) {
      f.push('descripción, cantidad y precio de cada línea');
    }
    if (this.formaPago() === '2' && !this.venceEn()) f.push('la fecha de vencimiento');
    if (!this.cuadra()) f.push('que los pagos sumen el total');
    if (this.solicitadaPor().trim().length < 3) f.push('quién la pidió');
    if (this.soporte().trim().length < 3) f.push('el soporte');
    if (this.coincidencias().length && !this.confirmarDuplicado())
      f.push('confirmar que no es un duplicado');
    return f;
  });

  abrir(): void {
    this.llave = nuevaLlave();
    this.hoy.set(hoyBogota());
    this.consumidorFinal.set(false);
    this.comprador.set({ ...COMPRADOR_VACIO });
    this.lineas.set([this.lineaNueva()]);
    this.formaPago.set('1');
    this.venceEn.set('');
    this.pagos.set([{ id: ++this.secuencia, codigo: this.medios()[0]?.codigo ?? '10', valor: 0 }]);
    this.solicitadaPor.set('');
    this.soporte.set('');
    this.nota.set('');
    this.error.set(null);
    this.coincidencias.set([]);
    this.confirmarDuplicado.set(false);
    this.revisando.set(false);
    this.sinImpuesto.set(false);
    this.proveedorDetectado.set(null);
    const d = this.dialogo()?.nativeElement;
    if (d && !d.open) d.showModal();
  }

  cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  // ── Comprador ─────────────────────────────────────────────

  protected ponerComprador(campo: keyof CompradorFe, valor: string): void {
    this.comprador.update((c) => {
      const nuevo = { ...c, [campo]: valor } as CompradorFe;
      if (campo === 'tipo_documento') nuevo.tipo_persona = valor === '31' ? '1' : '2';
      return nuevo;
    });
    this.coincidencias.set([]);
    if (campo === 'numero_documento') this.documentoEscrito.next(valor.trim());
  }

  protected consumidorFinalCambio(valor: boolean): void {
    this.consumidorFinal.set(valor);
    this.coincidencias.set([]);
    if (valor) this.proveedorDetectado.set(null);
    else this.documentoEscrito.next(this.comprador().numero_documento.trim());
  }

  protected buscarComprador(): void {
    const c = this.comprador();
    if ((c.numero_documento ?? '').trim().length < 3 || this.buscando()) return;
    this.buscando.set(true);
    this.emision.buscarComprador(this.idNegocio(), c.tipo_documento, c.numero_documento).subscribe({
      next: (r) => {
        this.buscando.set(false);
        if (!r.encontrado) {
          this.toast.info('No hay datos de ese comprador: escríbelos a mano.');
          return;
        }
        this.comprador.update((actual) => ({
          ...actual,
          tipo_persona: (r.tipo_persona as CompradorFe['tipo_persona']) ?? actual.tipo_persona,
          dv: r.dv ?? actual.dv,
          razon_social: r.razon_social ?? actual.razon_social,
          nombres: r.nombres ?? actual.nombres,
          correo: r.correo ?? actual.correo,
          telefono: r.telefono ?? actual.telefono,
          direccion: r.direccion ?? actual.direccion,
        }));
      },
      error: (err) => {
        this.buscando.set(false);
        this.toast.error(errorDeEmision(err, 'No se pudo buscar el comprador.').message);
      },
    });
  }

  // ── Líneas y pagos ────────────────────────────────────────

  private lineaNueva(): LineaForm {
    const primero = this.impuestos().find((i) => i.codigo === 'ZZ') ?? this.impuestos()[0];
    return {
      id: ++this.secuencia,
      descripcion: '',
      cantidad: 1,
      precio: 0,
      impuesto: primero ? `${primero.codigo}|${primero.tarifa}` : 'ZZ|0',
      descuento: 0,
    };
  }

  protected agregarLinea(): void {
    this.lineas.update((ls) => [...ls, this.lineaNueva()]);
  }

  protected quitarLinea(id: number): void {
    this.lineas.update((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls));
  }

  protected ponerLinea(id: number, campo: keyof LineaForm, valor: string): void {
    this.lineas.update((ls) =>
      ls.map((l) =>
        l.id !== id
          ? l
          : {
              ...l,
              [campo]: campo === 'descripcion' || campo === 'impuesto' ? valor : Number(valor) || 0,
            },
      ),
    );
    this.coincidencias.set([]);
  }

  /** Total de la línea CON impuesto (lo que se cobra), igual que lo calcula el servidor. */
  protected totalLinea(l: LineaForm): number {
    const tarifa = Number(l.impuesto.split('|')[1]) || 0;
    const factor = this.sinImpuesto() ? 1 + tarifa / 100 : 1;
    const precio = r2((Number(l.precio) || 0) * factor);
    const descuento = r2((Number(l.descuento) || 0) * factor);
    return r2((Number(l.cantidad) || 0) * precio - descuento);
  }

  protected agregarPago(): void {
    this.pagos.update((ps) => [
      ...ps,
      { id: ++this.secuencia, codigo: this.medios()[0]?.codigo ?? '10', valor: 0 },
    ]);
  }

  protected quitarPago(id: number): void {
    this.pagos.update((ps) => (ps.length > 1 ? ps.filter((p) => p.id !== id) : ps));
  }

  protected ponerPago(id: number, campo: 'codigo' | 'valor', valor: string): void {
    this.pagos.update((ps) =>
      ps.map((p) =>
        p.id !== id ? p : { ...p, [campo]: campo === 'valor' ? Number(valor) || 0 : valor },
      ),
    );
  }

  // ── Enviar ────────────────────────────────────────────────

  /** El cuerpo exacto que viaja (lo prueba el spec). */
  peticion(): FacturaManualPeticion {
    const c = this.comprador();
    const comprador = this.consumidorFinal()
      ? ({ consumidor_final: true } as const)
      : {
          tipo_persona: c.tipo_persona,
          tipo_documento: c.tipo_documento,
          numero_documento: c.numero_documento.trim(),
          dv: c.dv || null,
          razon_social: c.tipo_persona === '1' ? (c.razon_social ?? '').trim() : null,
          nombres: c.tipo_persona === '2' ? (c.nombres ?? '').trim() : null,
          correo: (c.correo ?? '').trim() || null,
          telefono: (c.telefono ?? '').trim() || null,
          direccion: (c.direccion ?? '').trim() || null,
        };
    const pagos = this.unPago()
      ? [{ codigo_dian: this.pagos()[0].codigo, valor: this.total() }]
      : this.pagos().map((p) => ({ codigo_dian: p.codigo, valor: r2(Number(p.valor) || 0) }));
    const cuerpo: FacturaManualPeticion = {
      comprador,
      items: this.lineas().map((l) => {
        const [codigo, tarifa] = l.impuesto.split('|');
        return {
          descripcion: l.descripcion.trim(),
          cantidad: Number(l.cantidad),
          precio_bruto: r2(Number(l.precio)),
          codigo_impuesto: codigo,
          tarifa_impuesto: Number(tarifa) || 0,
          ...(Number(l.descuento) > 0 ? { descuento: r2(Number(l.descuento)) } : {}),
        };
      }),
      pagos,
      forma_pago: this.formaPago(),
      solicitada_por: this.solicitadaPor().trim(),
      soporte_referencia: this.soporte().trim(),
    };
    if (this.sinImpuesto()) cuerpo.precios_sin_impuesto = true;
    if (this.formaPago() === '2') cuerpo.vence_en = this.venceEn();
    if (this.nota().trim()) cuerpo.nota = this.nota().trim();
    if (this.coincidencias().length && this.confirmarDuplicado())
      cuerpo.confirmar_posible_duplicado = true;
    return cuerpo;
  }

  /** Primer clic: muestra el resumen. Solo «Sí, emitir» manda a la DIAN. */
  protected revisar(): void {
    if (this.enviando() || this.faltan().length) return;
    this.error.set(null);
    this.revisando.set(true);
  }

  protected enviar(): void {
    if (this.enviando() || this.faltan().length) return;
    if (!this.revisando()) {
      this.revisar();
      return;
    }
    this.enviando.set(true);
    this.error.set(null);
    this.emision.crearFactura(this.idNegocio(), this.peticion(), this.llave).subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        this.emitido.emit(r);
        const num = r.numero ? ` ${r.numero}` : '';
        if (r.estado === 'ACEPTADO')
          this.toast.exito(`Factura${num} emitida y validada por la DIAN.`);
        else if (r.estado === 'RECHAZADO' || r.estado === 'ERROR')
          this.toast.error(
            r.mensaje || `La DIAN no aceptó la factura${num}. Corrígela desde la lista.`,
          );
        else this.toast.info(r.mensaje || 'La factura se está procesando.');
      },
      error: (err) => {
        this.enviando.set(false);
        this.revisando.set(false);
        const e = errorDeEmision(err, 'No se pudo emitir la factura.');
        if (e.code === 'FE_POSIBLE_DUPLICADO') {
          this.coincidencias.set(e.data?.coincidencias ?? []);
          this.confirmarDuplicado.set(false);
        }
        this.error.set(e.message);
      },
    });
  }
}
