import {
  Component,
  OnInit,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
} from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Wallet,
  Search,
  RotateCcw,
  Loader2,
  FilePlus2,
  CheckCircle2,
  Ban,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  TrendingUp,
  CreditCard,
  Zap,
  DotsThree,
} from '../../../core/icons/phosphor';

import { AssetService } from '../../../core/services/asset.service';
import { CobranzaService } from '../../data-access/cobranza.service';
import {
  EstadoFactura,
  EstadoSuscripcion,
  Factura,
  FilaCartera,
  IngresoMes,
  ResumenCobro,
} from '../../models/cobranza.models';
import { LoadingState } from '../../models/admin.models';
import { PaginadorComponent, paginar } from '../../../shared/paginador/paginador.component';
import { ToastService } from '../../../shared/toast/toast.service';
import { MenuAcciones } from '../../../shared/menu-acciones/menu-acciones';

/** Etiquetas legibles de los estados de suscripción. */
const ESTADOS: Record<EstadoSuscripcion, string> = {
  trial: 'Prueba',
  activa: 'Al día',
  en_gracia: 'Vencido con plazo',
  suspendida: 'Suspendida',
  cancelada: 'Cancelada',
};

/** Cómo se pinta cada estado de la suscripción: solo lo vencido pide actuar ya (relleno). */
const TONO_SUSCRIPCION: Record<EstadoSuscripcion, { tono: string; accion: boolean }> = {
  trial: { tono: 'info', accion: false },
  activa: { tono: 'success', accion: false },
  en_gracia: { tono: 'warning', accion: false },
  suspendida: { tono: 'error', accion: true },
  cancelada: { tono: 'neutral', accion: false },
};

const ESTADO_FACTURA: Record<EstadoFactura, { texto: string; tono: string }> = {
  pendiente: { texto: 'Pendiente', tono: 'warning' },
  pagada: { texto: 'Pagada', tono: 'success' },
  fallida: { texto: 'Fallida', tono: 'error' },
  anulada: { texto: 'Anulada', tono: 'neutral' },
};

interface EstadoVisible {
  clase: string;
  texto: string;
  tono: string;
  accion: boolean;
}

/**
 * CobranzaComponent — la cartera de EscalApp: quién nos paga, quién nos debe y cuánto llegó
 * de verdad al banco.
 *
 * Ver `admin_ws/docs/cobro-mensualidades.md`. Hoy solo existe el modo `manual` (F0): un
 * administrador genera la factura del período y confirma la transferencia cuando entra.
 *
 * ## Por qué la tabla muestra «facturado» y «neto» por separado
 *
 * Porque no son lo mismo y confundirlos es el error que hace que las cuentas no cuadren: entre
 * uno y otro están la comisión de la pasarela y —sobre todo— la retención en la fuente que
 * practica cualquier cliente persona jurídica. Facturamos $59.999 y consignan menos, y eso es
 * normal (`docs/obligaciones-escalapp.md` §3).
 */
@Component({
  selector: 'app-cobranza',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, PaginadorComponent],
  host: {
    '(document:pointerdown)': 'menu.clicFuera($event)',
    '(window:resize)': 'menu.cerrar(false)',
  },
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Wallet,
        Search,
        RotateCcw,
        Loader2,
        FilePlus2,
        CheckCircle2,
        Ban,
        ChevronDown,
        ChevronRight,
        AlertCircle,
        TrendingUp,
        CreditCard,
        Zap,
        DotsThree,
      }),
    },
  ],
  templateUrl: './cobranza.component.html',
  styleUrl: './cobranza.component.scss',
})
export class CobranzaComponent implements OnInit {
  readonly pulpo = inject(AssetService).getAssetPath('marca/magma/pulpo-descanso-480-magma.webp');
  private readonly api = inject(CobranzaService);
  private readonly toast = inject(ToastService);

  // ── Estado ──────────────────────────────────────────────
  protected readonly estado = signal<LoadingState>('loading');
  protected readonly cartera = signal<FilaCartera[]>([]);
  protected readonly ingresos = signal<IngresoMes[]>([]);
  protected readonly error = signal<string | null>(null);
  /** Link de pago devuelto por un cobro que quedó pendiente, para copiárselo al cliente. */
  protected readonly linkPago = signal<string | null>(null);

  protected readonly fEstado = signal<EstadoSuscripcion | ''>('');
  protected readonly busqueda = signal('');

  // ── Paginación (en el cliente, sobre lo que devolvió el filtro del servidor) ──
  private readonly _pagina = signal(1);
  protected readonly tamano = signal(10);

  /** Negocio con el detalle abierto, o null. */
  protected readonly expandido = signal<number | null>(null);
  protected readonly detalle = signal<ResumenCobro | null>(null);
  protected readonly cargandoDetalle = signal(false);

  /** Factura sobre la que se está registrando un pago, o null. */
  protected readonly pagando = signal<Factura | null>(null);
  protected readonly guardando = signal(false);

  // Campos del formulario de pago. Se teclean: nada de esto se deduce.
  protected readonly fFecha = signal('');
  protected readonly fMedio = signal('');
  protected readonly fComision = signal('0');
  protected readonly fRetencion = signal('0');
  protected readonly fNumeroFactura = signal('');

  protected readonly ESTADOS = ESTADOS;

  /** Opciones del filtro, ya tipadas: el template no debe hacer casts. */
  protected readonly opcionesEstado = (
    ['activa', 'en_gracia', 'suspendida', 'trial', 'cancelada'] as const
  ).map((valor) => ({ valor, etiqueta: ESTADOS[valor] }));

  // ── Derivados ───────────────────────────────────────────
  protected readonly totalDeuda = computed(() =>
    this.cartera().reduce((suma, f) => suma + Number(f.deuda ?? 0), 0),
  );

  protected readonly morosos = computed(
    () => this.cartera().filter((f) => Number(f.deuda ?? 0) > 0).length,
  );

  protected readonly facturasPendientes = computed(() =>
    this.cartera().reduce((suma, f) => suma + Number(f.facturas_pendientes ?? 0), 0),
  );

  protected readonly activos = computed(
    () => this.cartera().filter((f) => f.estado === 'activa' || f.estado === 'trial').length,
  );

  /** Página efectiva: si al recargar la cartera hay menos filas, baja a la última que exista. */
  protected readonly pagina = computed(() => {
    const ultima = Math.max(1, Math.ceil(this.cartera().length / this.tamano()));
    return Math.min(this._pagina(), ultima);
  });

  protected readonly filasPagina = computed<FilaCartera[]>(() =>
    paginar(this.cartera(), this.pagina(), this.tamano()),
  );

  /**
   * ¿Alguna fila de la página admite «Generar cobro»? Si ninguna, la columna «Cobro» no se pinta:
   * una cabecera sobre diez celdas vacías parecía un dato sin cargar.
   */
  protected readonly hayCobroGenerable = computed(() =>
    this.filasPagina().some((f) => this.puedeGenerar(f)),
  );

  /** Columnas de la tabla principal (para el `colspan` del detalle). */
  protected readonly columnas = computed(() => (this.hayCobroGenerable() ? 7 : 6));

  /** El mes corriente es el primero: el backend ordena por mes descendente. */
  protected readonly mesActual = computed<IngresoMes | null>(() => this.ingresos()[0] ?? null);

  /**
   * Lo que se quedaron por el camino este mes: comisiones + retenciones. Se muestra explícito
   * porque es justo lo que nadie espera al mirar el extracto bancario.
   */
  protected readonly fugaMes = computed(() => {
    const mes = this.mesActual();
    if (!mes) return 0;
    return Number(mes.comisiones ?? 0) + Number(mes.retenciones ?? 0);
  });

  ngOnInit(): void {
    this.cargar();
  }

  // ── Carga ───────────────────────────────────────────────
  protected cargar(): void {
    this.estado.set('loading');
    this.error.set(null);

    this.api.getCartera({ estado: this.fEstado(), q: this.busqueda().trim() }).subscribe({
      next: (filas) => {
        this.cartera.set(filas);
        this.estado.set('success');
      },
      error: (err) => {
        this.error.set(this.mensajeDeError(err, 'No se pudo cargar la cartera.'));
        this.estado.set('error');
      },
    });

    this.api.getIngresos(6).subscribe({
      next: (meses) => this.ingresos.set(meses),
      // Los ingresos son contexto, no el contenido principal: si fallan, la cartera sigue útil.
      error: () => this.ingresos.set([]),
    });
  }

  /** Cambiar la búsqueda o el estado es otra lista: se vuelve a la página 1. */
  protected aplicarFiltros(): void {
    this._pagina.set(1);
    this.cargar();
  }

  protected limpiarFiltros(): void {
    this.fEstado.set('');
    this.busqueda.set('');
    this.aplicarFiltros();
  }

  protected irAPagina(p: number): void {
    this._pagina.set(p);
  }

  protected cambiarTamano(t: number): void {
    this.tamano.set(t);
    this._pagina.set(1);
  }

  // ── Bre-B por cliente ───────────────────────────────────
  //
  // `cob_suscripcion.breb_habilitado` nace apagado: el dueño lo enciende cliente por cliente
  // (primero 2–3 elegidos). Encendido, ese cliente ve «Pagar con Bre-B» en Mis pagos.

  /** Lo que se cambió en esta sesión manda sobre lo que trajo la carga. */
  private readonly brebCambiado = signal<Record<number, boolean>>({});
  protected readonly cambiandoBreb = signal<number | null>(null);

  /**
   * ¿Bre-B encendido para este negocio? Lo dice la cartera y, si no, el resumen del detalle (que
   * es siempre el de la fila desplegada). `null` = un backend anterior que no manda el dato.
   */
  protected brebDe(fila: FilaCartera): boolean | null {
    const cambiado = this.brebCambiado()[fila.id_negocio];
    if (cambiado !== undefined) return cambiado;
    if (typeof fila.breb_habilitado === 'boolean') return fila.breb_habilitado;
    const d = this.detalle();
    return typeof d?.breb_habilitado === 'boolean' ? d.breb_habilitado : null;
  }

  /**
   * Un retenedor no puede ENCENDER Bre-B: paga menos que el total y el cobro exige el monto
   * exacto. Apagarlo sí (por si quedó encendido de antes).
   */
  protected puedeEncenderBreb(fila: FilaCartera): boolean {
    return !fila.es_retenedor;
  }

  protected cambiarBreb(fila: FilaCartera, habilitado: boolean): void {
    if (this.cambiandoBreb() !== null) return;
    if (habilitado && !this.puedeEncenderBreb(fila)) return;
    this.cambiandoBreb.set(fila.id_negocio);
    this.api.habilitarBreb(fila.id_negocio, habilitado).subscribe({
      next: (r) => {
        this.cambiandoBreb.set(null);
        this.brebCambiado.update((m) => ({ ...m, [fila.id_negocio]: r.habilitado }));
        this.toast.exito(
          r.habilitado
            ? `Bre-B encendido para ${fila.negocio}.`
            : `Bre-B apagado para ${fila.negocio}.`,
        );
      },
      error: (err) => {
        this.cambiandoBreb.set(null);
        this.toast.errorHttp(err, 'No se pudo cambiar el pago por Bre-B.');
      },
    });
  }

  // ── Detalle por negocio ─────────────────────────────────
  protected alternarDetalle(fila: FilaCartera): void {
    if (this.expandido() === fila.id_negocio) {
      this.expandido.set(null);
      this.detalle.set(null);
      return;
    }

    this.expandido.set(fila.id_negocio);
    this.detalle.set(null);
    this.cargandoDetalle.set(true);
    this.pagando.set(null);

    this.api.getResumen(fila.id_negocio).subscribe({
      next: (resumen) => {
        this.detalle.set(resumen);
        this.cargandoDetalle.set(false);
      },
      error: (err) => {
        this.toast.errorHttp(err, 'No se pudo cargar el detalle del negocio.');
        this.cargandoDetalle.set(false);
      },
    });
  }

  // ── Acciones ────────────────────────────────────────────
  /**
   * ¿Se le puede generar un cobro? Solo si el plan venció o vence dentro de los próximos 5 días,
   * la misma ventana del cobro automático. El backend lo valida igual; aquí se apaga el botón para
   * que el error no sea la primera señal de que no tocaba.
   */
  protected puedeGenerar(fila: FilaCartera): boolean {
    if (!fila.plan_hasta) return false;
    const limite = new Date();
    limite.setDate(limite.getDate() + 5);
    return String(fila.plan_hasta).slice(0, 10) <= limite.toISOString().slice(0, 10);
  }

  protected generarFactura(fila: FilaCartera): void {
    this.guardando.set(true);
    this.error.set(null);

    this.api.generarFactura(fila.id_negocio).subscribe({
      next: (factura) => {
        this.guardando.set(false);
        this.toast.exito(
          factura
            ? `Factura ${factura.referencia} lista (${factura.periodo_inicio} → ${factura.periodo_fin}).`
            : 'Factura generada.',
        );
        this.refrescar(fila.id_negocio);
      },
      error: (err) => {
        this.guardando.set(false);
        this.toast.errorHttp(err, 'No se pudo generar la factura.');
      },
    });
  }

  protected abrirPago(factura: Factura): void {
    this.pagando.set(factura);
    this.fFecha.set(new Date().toISOString().slice(0, 10));
    this.fMedio.set('');
    this.fComision.set('0');
    this.fRetencion.set('0');
    this.fNumeroFactura.set(factura.numero_factura ?? '');
    this.error.set(null);
  }

  protected cancelarPago(): void {
    this.pagando.set(null);
  }

  protected confirmarPago(): void {
    const factura = this.pagando();
    if (!factura) return;

    this.guardando.set(true);
    this.error.set(null);

    this.api
      .registrarPago(factura.id_factura, {
        fecha_pago: this.fFecha() || null,
        medio_pago_texto: this.fMedio().trim() || null,
        comision_pasarela: Number(this.fComision() || 0),
        retencion_declarada: Number(this.fRetencion() || 0),
        numero_factura: this.fNumeroFactura().trim() || null,
      })
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.pagando.set(null);
          this.toast.exito(`Pago de ${factura.referencia} registrado. El plan quedó extendido.`);
          this.refrescar(factura.id_negocio);
        },
        error: (err) => {
          this.guardando.set(false);
          this.toast.errorHttp(err, 'No se pudo registrar el pago.');
        },
      });
  }

  /**
   * Cobra por la pasarela. Los tres desenlaces se cuentan distinto a propósito: un `pendiente`
   * con link NO es un cobro hecho, y decir «cobrado» ahí es cómo se regalan meses de servicio.
   */
  protected cobrarPorPasarela(factura: Factura): void {
    this.guardando.set(true);
    this.error.set(null);

    this.api.cobrarPorPasarela(factura.id_factura).subscribe({
      next: (r) => {
        this.guardando.set(false);
        if (!r) return;

        if (r.estado === 'aprobada') {
          this.toast.exito(
            `Cobro aprobado. ${factura.referencia} queda pagada y el plan extendido.`,
          );
        } else if (r.estado === 'pendiente') {
          // El link se queda a la vista en la página: hay que copiárselo al cliente.
          this.linkPago.set(r.urlPago);
          this.toast.aviso(
            r.urlPago
              ? `Cobro creado: falta que el cliente pague. Envíale el link.`
              : `Cobro creado, pendiente de confirmación de la pasarela.`,
          );
        } else {
          this.toast.error(`La pasarela rechazó el cobro: ${r.mensaje ?? 'sin detalle'}`);
        }
        this.refrescar(factura.id_negocio);
      },
      error: (err) => {
        this.guardando.set(false);
        this.toast.errorHttp(err, 'No se pudo cobrar por la pasarela.');
      },
    });
  }

  /** Id de transacción de Wompi a verificar (se pega desde el panel o la pantalla de resultado). */
  protected readonly fIdTransaccion = signal('');
  /** Se pulsó «Verificar pago» con el campo vacío: lo dice junto al campo, no con el botón gris. */
  protected readonly faltaIdTransaccion = signal(false);

  /**
   * Confirma un pago de Wompi por su id. En local es la única forma de cerrar un pago de prueba;
   * en producción, la de atender a quien pagó y cuyo webhook se perdió.
   */
  protected verificarPagoWompi(): void {
    const id = this.fIdTransaccion().trim();
    if (!id) {
      this.faltaIdTransaccion.set(true);
      return;
    }

    this.guardando.set(true);
    this.error.set(null);

    this.api.verificarPagoWompi(id).subscribe({
      next: (r) => {
        this.guardando.set(false);
        switch (r?.estado) {
          case 'aprobada':
            this.toast.exito('Pago confirmado con Wompi: el plan quedó extendido.');
            this.fIdTransaccion.set('');
            this.cargar();
            break;
          case 'pendiente':
            this.toast.aviso('Wompi todavía no aprueba esa transacción. Intenta en unos minutos.');
            break;
          case 'rechazada':
            this.toast.error('Wompi rechazó esa transacción: no hay nada que activar.');
            break;
          default:
            this.toast.error(
              'Esa transacción no corresponde a una factura pendiente, o su monto no coincide.',
            );
        }
      },
      error: (err) => {
        this.guardando.set(false);
        this.toast.errorHttp(err, 'No se pudo verificar la transacción.');
      },
    });
  }

  protected anular(factura: Factura): void {
    const motivo = 'Anulada desde la consola de cobranza.';
    this.guardando.set(true);
    this.error.set(null);

    this.api.anularFactura(factura.id_factura, motivo).subscribe({
      next: () => {
        this.guardando.set(false);
        this.toast.exito(`Factura ${factura.referencia} anulada.`);
        this.refrescar(factura.id_negocio);
      },
      error: (err) => {
        this.guardando.set(false);
        this.toast.errorHttp(err, 'No se pudo anular la factura.');
      },
    });
  }

  /** Recarga la cartera y, si sigue abierto, el detalle del negocio afectado. */
  private refrescar(idNegocio: number): void {
    this.cargar();
    if (this.expandido() !== idNegocio) return;

    this.cargandoDetalle.set(true);
    this.api.getResumen(idNegocio).subscribe({
      next: (resumen) => {
        this.detalle.set(resumen);
        this.cargandoDetalle.set(false);
      },
      error: () => this.cargandoDetalle.set(false),
    });
  }

  // ── Formato ─────────────────────────────────────────────
  protected dinero(valor: string | number | null | undefined, moneda = 'COP'): string {
    const numero = Number(valor ?? 0);
    // Una sola forma en toda la consola: `$20.700`, sin espacio tras el signo (Intl pone uno duro).
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: moneda || 'COP',
      maximumFractionDigits: 0,
    })
      .format(numero)
      .replace(/\s/g, '');
  }

  /**
   * Lo que dice la columna «Estado». La suscripción sigue `activa` aunque el plan haya vencido y se
   * deba la mensualidad: con solo `ESTADOS[fila.estado]` La Esquina del Barril salía «Al día» con
   * casi 50 días de deuda (auditoría 2026-10-14). Si la suscripción está activa, manda lo que ve
   * el cliente: el vencimiento del plan y la deuda.
   */
  protected estadoVisible(fila: FilaCartera): EstadoVisible {
    if (fila.estado === 'activa' && Number(fila.deuda) > 0) {
      const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
      const vencido = !!fila.plan_hasta && fila.plan_hasta.slice(0, 10) < hoy;
      return vencido
        ? { clase: 'suspendida', texto: 'Vencido', tono: 'error', accion: true }
        : { clase: 'en_gracia', texto: 'Por pagar', tono: 'warning', accion: false };
    }
    return { clase: fila.estado, texto: ESTADOS[fila.estado], ...TONO_SUSCRIPCION[fila.estado] };
  }

  /** Sello de una factura del detalle: solo presentación (el dato no cambia). */
  protected estadoFactura(estado: EstadoFactura): { texto: string; tono: string } {
    return ESTADO_FACTURA[estado] ?? { texto: estado, tono: 'neutral' };
  }

  /** «wompi» → «Wompi»: la pasarela se lee como nombre propio. */
  protected nombrePasarela(pasarela: string | null | undefined): string {
    if (!pasarela) return '—';
    return pasarela.charAt(0).toUpperCase() + pasarela.slice(1);
  }

  // ── «Más acciones» de una factura pendiente ─────────────
  protected readonly menu = new MenuAcciones('cob-menu');

  protected readonly facturaDelMenu = computed<Factura | null>(() => {
    const m = this.menu.abierto();
    return m ? (this.detalle()?.facturas.find((f) => f.id_factura === m.id) ?? null) : null;
  });

  protected opcionesMenu(f: Factura): number {
    return f.pasarela !== 'manual' ? 2 : 1;
  }

  protected desdeMenu(accion: 'cobrar' | 'anular'): void {
    const f = this.facturaDelMenu();
    if (!f) return;
    this.menu.cerrar(false);
    if (accion === 'cobrar') this.cobrarPorPasarela(f);
    else this.anular(f);
  }

  protected fecha(valor: string | null | undefined): string {
    if (!valor) return '—';
    // `2027-08-19` → `19 ago 2027` (solo presentación; el dato no cambia).
    const [a, m, d] = String(valor).slice(0, 10).split('-').map(Number);
    if (!a || !m || !d) return String(valor).slice(0, 10);
    const meses = [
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
    ];
    return `${d} ${meses[m - 1]} ${a}`;
  }

  /** El backend manda mensajes de dominio útiles; se prefieren al texto genérico. */
  private mensajeDeError(err: unknown, porDefecto: string): string {
    const mensaje = (err as { error?: { message?: string } })?.error?.message;
    return mensaje || porDefecto;
  }
}
