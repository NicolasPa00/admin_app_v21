import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  AlertCircle,
  Check,
  Loader2,
  RefreshCw,
  Save,
  TriangleAlert,
  ImageIcon,
  Trash2,
  ChevronDown,
  Upload,
  Eye,
  EyeOff,
  CircleCheck,
  Info,
  ArrowRight,
  CirclePlay,
} from '../../../../core/icons/phosphor';

import { FacturacionService } from '../../../data-access/facturacion.service';
import { environment } from '../../../../../environments/environment';
import {
  AmbienteFe,
  EstadoFe,
  FeCertificadoInfo,
  FeConfiguracion,
  FeCredencialesPropio,
  FeRango,
  FeVista,
  ImpuestoCatalogo,
  MotivoNoFactura,
  PROVEEDOR_FE,
  TipoRangoFe,
  TipoRangoListado,
} from '../../../models/facturacion.models';
import { conPuntos, diasHasta, fechaCorta, miles, textoDias } from '../facturacion-textos';

const PROPIO_VACIO: FeCredencialesPropio = {
  certificado_p12: '',
  clave_certificado: '',
  software_id: '',
  pin: '',
};

const REGISTRO_VACIO = {
  tipo: 'FV' as TipoRangoFe,
  prefijo: '',
  desde: '',
  hasta: '',
  resolucion: '',
  clave: '',
  vigenciaDesde: '',
  vigenciaHasta: '',
};
type RegistroRango = typeof REGISTRO_VACIO;

/** Cada tipo de rango, dicho para una persona (tarjetas de numeración y avisos). */
const NOMBRE_RANGO: Record<TipoRangoListado, string> = {
  FV: 'Factura de venta',
  NC: 'Nota crédito',
  ND: 'Nota débito',
  POS: 'Tiquete POS electrónico',
  NAP: 'Nota de ajuste al tiquete POS',
  DS: 'Documento soporte',
  NAS: 'Nota de ajuste al documento soporte',
  NI: 'Nómina electrónica',
  NA: 'Nota de ajuste de nómina',
};
const PLURAL_RANGO: Record<TipoRangoListado, string> = {
  FV: 'las facturas',
  NC: 'las notas crédito',
  ND: 'las notas débito',
  POS: 'los tiquetes POS',
  NAP: 'las notas de ajuste al POS',
  DS: 'los documentos soporte',
  NAS: 'las notas de ajuste al documento soporte',
  NI: 'la nómina electrónica',
  NA: 'las notas de ajuste de nómina',
};
/**
 * Los tipos cuya numeración autoriza la DIAN con una resolución (y por eso vence). Las notas y la
 * nómina no: su prefijo y su rango los elige el negocio y no tienen fecha de vencimiento.
 */
const CON_RESOLUCION = new Set<TipoRangoListado>(['FV', 'POS', 'DS']);

/** Las familias en que se agrupan los rangos, en el orden en que se enseñan. */
const FAMILIAS: { id: string; titulo: string; ayuda: string; tipos: TipoRangoListado[] }[] = [
  {
    id: 'factura',
    titulo: 'Factura de venta y sus notas',
    ayuda:
      'La factura usa el rango que autorizó la DIAN. Para anular o corregir una factura hacen falta las notas crédito y débito, cuya numeración elige el negocio.',
    tipos: ['FV', 'NC', 'ND'],
  },
  {
    id: 'pos',
    titulo: 'Tiquete POS electrónico',
    ayuda:
      'El tiquete POS lleva su propia resolución de la DIAN. Su nota de ajuste (para anular o devolver) la numera el negocio.',
    tipos: ['POS', 'NAP'],
  },
  {
    id: 'soporte',
    titulo: 'Documento soporte',
    ayuda: 'Se registra en la pestaña «Documento soporte».',
    tipos: ['DS', 'NAS'],
  },
  {
    id: 'nomina',
    titulo: 'Nómina electrónica',
    ayuda: 'Se registra en la pestaña «Nómina».',
    tipos: ['NI', 'NA'],
  },
];

/** Un rango listo para pintarse: cuánto se ha usado, cuánto queda y cuándo vence. */
export interface RangoVista {
  rango: FeRango;
  nombre: string;
  /** `SETP990000000` – `SETP995000000`. */
  desdeTexto: string;
  hastaTexto: string;
  total: number | null;
  usados: number;
  quedan: number | null;
  /** 0–100, para la barra. */
  porcentaje: number;
  ultimo: string | null;
  proximo: string | null;
  conResolucion: boolean;
  vence: string | null;
  dias: number | null;
  /** `ok` · `pronto` (menos de 30 días o menos del 10 % del rango) · `vencido` / `agotado`. */
  alerta: 'ok' | 'pronto' | 'vencido' | 'agotado';
  faltaClave: boolean;
}

/** Las secciones de la emisión que la pantalla de Facturación enseña por pestaña. */
export type SeccionEmision =
  | 'resumen'
  | 'habilitacion'
  | 'certificado'
  | 'numeracion'
  | 'impuestos'
  | 'cobros';

const CAJA_VACIA = { placa: '', ubicacion: '', tipo: '' };
type CajaPos = typeof CAJA_VACIA;

/** Por qué no factura todavía, dicho para una persona. */
const MOTIVOS: Record<Exclude<MotivoNoFactura, null>, string> = {
  SIN_FEATURE: 'El plan del negocio no incluye la facturación electrónica.',
  MODO_NINGUNO: 'El negocio no ha activado la facturación en sus datos fiscales.',
  DATOS_INCOMPLETOS: 'A la ficha fiscal del negocio le faltan datos.',
  NO_ACTIVO: 'La emisión no está en pruebas ni activa.',
};

/**
 * Emisión de facturación electrónica de UN negocio (FE-2). **Solo la ve el super admin**: quien
 * decide si se pinta es la pantalla que la contiene, y el backend responde 403 a cualquier otro.
 *
 * La pantalla de Facturación la reparte en pestañas: aquí se pinta solo la `seccion` elegida, con
 * una sola carga de la emisión compartida por todas (y `cambio` le avisa a la pantalla).
 *
 * Emite el emisor propio de EscalApp (ADR-032): firma con el certificado del negocio y transmite
 * directo a la DIAN. Es el alta de un cliente, en el orden en que ocurre en la vida real:
 *   1. Subir el certificado del negocio y el software que le asignó la DIAN.
 *   2. Revisar el certificado — y comprobar que es del NIT del negocio, no de otro.
 *   3. Registrar los rangos que autorizó la DIAN y elegir con cuál se factura y con cuál se anula.
 *   4. Pasar a pruebas, y después activar.
 *
 * Las credenciales se escriben y se envían; nunca se vuelven a mostrar. Lo único que el servidor
 * devuelve es si las tiene.
 */
@Component({
  selector: 'app-fe-operacion',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  templateUrl: './fe-operacion.component.html',
  styleUrl: './fe-operacion.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        AlertCircle,
        Check,
        Loader2,
        RefreshCw,
        Save,
        TriangleAlert,
        ImageIcon,
        Trash2,
        ChevronDown,
        Upload,
        Eye,
        EyeOff,
        CircleCheck,
        Info,
        ArrowRight,
        CirclePlay,
      }),
    },
  ],
})
export class FeOperacionComponent {
  private readonly api = inject(FacturacionService);

  readonly idNegocio = input.required<number>();
  /** El catálogo de impuestos ya lo cargó la pantalla que la contiene. */
  readonly impuestos = input<ImpuestoCatalogo[]>([]);
  /** Qué pestaña de Facturación se está viendo: de esta emisión solo se pinta esa parte. */
  readonly seccion = input<SeccionEmision>('resumen');
  /** El negocio es EscalApp (emisor de las mensualidades): cambia algún texto, nada más. */
  readonly esEmpresa = input(false);
  readonly nombreNegocio = input('');
  /** Pide a la pantalla que la contiene cambiar de pestaña (los «Ver» del resumen). */
  readonly irA = output<string>();
  /** Cada vez que cambia la emisión (estado, ambiente, rangos…), para que la pantalla se entere. */
  readonly cambio = output<FeVista>();

  /** Formatos para la plantilla. */
  protected readonly conPuntos = conPuntos;
  protected readonly fechaCorta = fechaCorta;
  protected readonly textoDias = textoDias;
  protected readonly miles = miles;

  readonly cargando = signal(true);
  /** Qué acción está en curso, para deshabilitar solo lo que toca. */
  readonly ocupado = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);

  readonly vista = signal<FeVista | null>(null);

  // ── Certificado ───────────────────────────────────────────────
  /** La ficha del certificado guardado, sin la clave. */
  readonly certificado = signal<FeCertificadoInfo | null>(null);
  readonly cargandoCertificado = signal(false);
  /**
   * La clave del certificado, SOLO mientras se ve (30 s). Se borra al ocultarla, al cambiar de
   * negocio y al salir de la pantalla. Cada vez que se pide, el servidor lo deja en la auditoría.
   */
  readonly contrasena = signal<string | null>(null);
  readonly segundosContrasena = signal(0);
  private temporizador: ReturnType<typeof setInterval> | null = null;

  readonly credencialesPropio = signal<FeCredencialesPropio>({ ...PROPIO_VACIO });
  /** Nombre del .p12 elegido, para enseñarlo (el contenido va en `credencialesPropio`). */
  readonly archivoCertificado = signal<string | null>(null);
  readonly registro = signal<RegistroRango>({ ...REGISTRO_VACIO });
  /** Tiquete POS electrónico: la caja que va en cada tiquete (placa, ubicación y tipo). */
  readonly caja = signal<CajaPos>({ ...CAJA_VACIA });
  readonly cajaCompleta = computed(() =>
    Object.values(this.caja()).every((v) => v.trim().length > 0),
  );
  /** Software ID y PIN del tiquete POS que se están escribiendo (el PIN nunca vuelve del servidor). */
  readonly softwarePosId = signal('');
  readonly softwarePosPin = signal('');
  /** La DIAN le da al POS su propio Software ID: sin él cada tiquete sale rechazado. */
  readonly haySoftwarePos = computed(() => !!this.vista()?.config?.software_pos?.software_id);
  /** Lo que falta para encender el tiquete POS, dicho en una frase («a, b y c»). */
  readonly faltaParaPos = computed(() => {
    const faltan = [
      !this.hayRangoPos() ? 'un rango «Tiquete POS» en uso' : null,
      !this.haySoftwarePos() ? 'el Software ID del tiquete POS' : null,
      !this.cajaCompleta() ? 'completar los datos de la caja' : null,
    ].filter((x): x is string => !!x);
    return faltan.length > 1
      ? `${faltan.slice(0, -1).join(', ')} y ${faltan[faltan.length - 1]}`
      : (faltan[0] ?? '');
  });
  readonly hayRangoPos = computed(() =>
    this.rangos().some((r) => r.tipo_documento === 'POS' && r.en_uso),
  );
  readonly ambiente = signal<AmbienteFe>('PRUEBAS');
  /** El cambio de estado que espera confirmación (dos pasos: no se activa con un clic suelto). */
  readonly porConfirmar = signal<EstadoFe | null>(null);

  readonly config = computed(() => this.vista()?.config ?? null);
  readonly estado = computed<EstadoFe>(() => this.config()?.estado ?? 'SIN_CONFIGURAR');
  readonly rangos = computed(() => this.vista()?.rangos ?? []);
  readonly motivo = computed(() => {
    const m = this.vista()?.debe_facturar.motivo;
    return m ? MOTIVOS[m] : null;
  });
  readonly faltan = computed(() => this.vista()?.puede_emitir.faltan ?? []);
  readonly credencialesCompletas = computed(() =>
    Object.values(this.credencialesPropio()).every((v) => v.trim().length > 0),
  );
  readonly registroValido = computed(() => {
    const r = this.registro();
    const desde = Number(r.desde);
    const hasta = Number(r.hasta);
    const numeros =
      r.desde !== '' &&
      r.hasta !== '' &&
      Number.isInteger(desde) &&
      Number.isInteger(hasta) &&
      desde >= 0 &&
      hasta >= desde;
    if (!numeros) return false;
    // La factura lleva resolución y clave técnica; el tiquete POS, solo su resolución (su CUDE va
    // con el PIN del software); las notas no llevan ninguna.
    if (r.tipo === 'FV') return r.resolucion.trim().length >= 5 && r.clave.trim().length >= 10;
    if (r.tipo === 'POS') return r.resolucion.trim().length >= 5;
    return true;
  });
  /** Ya emite de verdad: activo y en producción. Desde ahí las pruebas dejan de ser protagonistas. */
  readonly enProduccion = computed(
    () => this.estado() === 'ACTIVO' && this.config()?.ambiente === 'PRODUCCION',
  );
  readonly impuestoDefecto = computed(() => this.claveImpuesto('defecto'));
  readonly impuestoDomicilio = computed(() => this.claveImpuesto('domicilio'));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.ocultarContrasena());
    // Cambiar de negocio en el selector de arriba recarga todo y olvida lo escrito: unas
    // credenciales a medio pegar no pueden acabar guardadas en el negocio de al lado.
    effect(() => {
      const id = this.idNegocio();
      untracked(() => this.cargar(id));
    });
  }

  private cargar(id: number): void {
    this.cargando.set(true);
    this.error.set(null);
    this.aviso.set(null);
    this.vista.set(null);
    this.certificado.set(null);
    this.ocultarContrasena();
    this.porConfirmar.set(null);
    this.credencialesPropio.set({ ...PROPIO_VACIO });
    this.archivoCertificado.set(null);
    this.registro.set({ ...REGISTRO_VACIO });
    this.caja.set({ ...CAJA_VACIA });
    this.api.getEmision(id).subscribe({
      next: (v) => {
        if (id !== this.idNegocio()) return; // llegó tarde: ya se cambió de negocio
        this.aplicar(v);
        this.cargando.set(false);
        if (v.config?.tiene_credenciales) this.cargarCertificado();
      },
      error: (e) => {
        this.error.set(this.mensaje(e));
        this.cargando.set(false);
      },
    });
  }

  private aplicar(v: FeVista): void {
    this.vista.set(v);
    this.cambio.emit(v);
    this.ambiente.set(v.config?.ambiente ?? 'PRUEBAS');
    const c = v.config?.pos_caja;
    this.caja.set({ placa: c?.placa ?? '', ubicacion: c?.ubicacion ?? '', tipo: c?.tipo ?? '' });
    this.softwarePosId.set(v.config?.software_pos?.software_id ?? '');
    this.softwarePosPin.set('');
  }

  /** Ejecuta una acción con su indicador, su aviso de éxito y su error legible. */
  private ejecutar<T>(
    clave: string,
    llamada: Observable<T>,
    alTerminar: (r: T) => string | null,
  ): void {
    this.ocupado.set(clave);
    this.error.set(null);
    this.aviso.set(null);
    llamada.subscribe({
      next: (r) => {
        this.aviso.set(alTerminar(r));
        this.ocupado.set(null);
      },
      error: (e) => {
        this.error.set(this.mensaje(e));
        this.ocupado.set(null);
      },
    });
  }

  private mensaje(e: unknown): string {
    const cuerpo = (e as HttpErrorResponse)?.error;
    const detalle = Array.isArray(cuerpo?.errors)
      ? cuerpo.errors.map((x: { msg?: string }) => x.msg).filter(Boolean)
      : [];
    return detalle.length
      ? detalle.join(' · ')
      : cuerpo?.message || 'No se pudo completar la acción.';
  }

  private claveImpuesto(cual: 'defecto' | 'domicilio'): string {
    const c = this.config();
    const codigo = c?.[`impuesto_${cual}_codigo`] ?? 'ZZ';
    const tarifa = Number(c?.[`impuesto_${cual}_tarifa`] ?? 0);
    return `${codigo}|${tarifa}`;
  }

  claveDe(i: ImpuestoCatalogo): string {
    return `${i.codigo}|${Number(i.tarifa)}`;
  }

  etiquetaDe(i: ImpuestoCatalogo): string {
    return i.codigo === 'ZZ' ? 'Sin impuesto' : `${i.nombre} ${Number(i.tarifa)}%`;
  }

  credencialPropio(campo: keyof FeCredencialesPropio, valor: string): void {
    this.credencialesPropio.update((c) => ({ ...c, [campo]: valor }));
  }

  /** Lee el .p12 del negocio y lo deja en base64. Nunca sale del navegador salvo al guardar. */
  leerCertificado(evento: Event): void {
    const archivo = (evento.target as HTMLInputElement).files?.[0];
    if (!archivo) return;
    const lector = new FileReader();
    lector.onload = () => {
      const base64 =
        String(lector.result ?? '')
          .split(',')
          .pop() ?? '';
      this.credencialPropio('certificado_p12', base64);
      this.archivoCertificado.set(archivo.name);
    };
    lector.onerror = () => this.error.set('No se pudo leer el archivo del certificado.');
    lector.readAsDataURL(archivo);
  }

  campoRegistro(campo: keyof RegistroRango, valor: string): void {
    this.registro.update((r) => ({ ...r, [campo]: valor }));
  }

  /** Registra el rango que autorizó la DIAN, o el de notas crédito. */
  registrarRango(): void {
    const r = this.registro();
    const factura = r.tipo === 'FV';
    const conResolucion = factura || r.tipo === 'POS';
    this.ejecutar(
      'registrar-rango',
      this.api.registrarRango(this.idNegocio(), {
        tipo_documento: r.tipo,
        prefijo: r.prefijo.trim().toUpperCase() || null,
        desde: Number(r.desde),
        hasta: Number(r.hasta),
        resolucion: conResolucion ? r.resolucion.trim() : null,
        clave_tecnica: factura ? r.clave.trim() : null,
        vigencia_desde: r.vigenciaDesde || null,
        vigencia_hasta: r.vigenciaHasta || null,
      }),
      (rangos) => {
        this.ponerRangos(rangos);
        this.registro.set({ ...REGISTRO_VACIO });
        return 'Rango registrado. Elige «Usar» para facturar con él.';
      },
    );
  }

  guardarCredenciales(): void {
    const credenciales = this.credencialesPropio();
    this.ejecutar(
      'credenciales',
      this.api.guardarEmision(this.idNegocio(), {
        proveedor: PROVEEDOR_FE,
        credenciales,
        ambiente: this.ambiente(),
      }),
      (v) => {
        this.aplicar(v);
        // Se borran de la pantalla en cuanto llegan al servidor: aquí no se quedan.
        this.credencialesPropio.set({ ...PROPIO_VACIO });
        this.archivoCertificado.set(null);
        this.ocultarContrasena();
        this.cargarCertificado();
        return 'Certificado guardado: abre y está vigente. Ahora registra el rango de numeración.';
      },
    );
  }

  cambiarAmbiente(ambiente: AmbienteFe): void {
    this.ambiente.set(ambiente);
    if (!this.config()) return; // todavía no hay nada guardado: irá con las credenciales
    this.ejecutar('ambiente', this.api.guardarEmision(this.idNegocio(), { ambiente }), (v) => {
      this.aplicar(v);
      return `Ambiente cambiado a ${ambiente === 'PRODUCCION' ? 'producción' : 'pruebas'}.`;
    });
  }

  /** Lee la ficha del certificado guardado (titular, certificadora, vigencia, NIT). */
  cargarCertificado(): void {
    const id = this.idNegocio();
    this.cargandoCertificado.set(true);
    this.api.getCertificado(id).subscribe({
      next: (c) => {
        if (id !== this.idNegocio()) return;
        this.certificado.set(c);
        this.cargandoCertificado.set(false);
      },
      error: (e) => {
        this.certificado.set({ tiene: true, legible: false, error: this.mensaje(e) });
        this.cargandoCertificado.set(false);
      },
    });
  }

  /**
   * Pide la clave al servidor (que deja la huella en la auditoría) y la enseña 30 s. No se guarda
   * en ningún otro sitio: al ocultarse, se borra.
   */
  verContrasena(): void {
    const id = this.idNegocio();
    this.ejecutar('contrasena', this.api.verContrasenaCertificado(id), (r) => {
      if (id !== this.idNegocio()) return null;
      this.contrasena.set(r.contrasena);
      this.segundosContrasena.set(r.ocultar_en_segundos || 30);
      if (this.temporizador) clearInterval(this.temporizador);
      this.temporizador = setInterval(() => {
        const quedan = this.segundosContrasena() - 1;
        if (quedan <= 0) this.ocultarContrasena();
        else this.segundosContrasena.set(quedan);
      }, 1000);
      return null;
    });
  }

  ocultarContrasena(): void {
    if (this.temporizador) clearInterval(this.temporizador);
    this.temporizador = null;
    this.contrasena.set(null);
    this.segundosContrasena.set(0);
  }

  // ── Numeración ────────────────────────────────────────────────

  /** Los rangos con lo que se ha usado, lo que queda y cuándo vencen, agrupados por familia. */
  readonly familias = computed(() => {
    const vistas = this.rangos().map((r) => this.vistaDeRango(r));
    return FAMILIAS.map((f) => ({
      ...f,
      rangos: vistas
        .filter((v) => f.tipos.includes(v.rango.tipo_documento))
        // El que está en uso primero, luego por tipo en el orden de la familia.
        .sort(
          (a, b) =>
            Number(b.rango.en_uso) - Number(a.rango.en_uso) ||
            f.tipos.indexOf(a.rango.tipo_documento) - f.tipos.indexOf(b.rango.tipo_documento),
        ),
    })).filter((f) => f.id === 'factura' || f.rangos.length > 0);
  });

  /** El rango en uso de un tipo, ya calculado (para el resumen). */
  enUso(tipo: TipoRangoListado): RangoVista | null {
    const r = this.rangos().find((x) => x.tipo_documento === tipo && x.en_uso);
    return r ? this.vistaDeRango(r) : null;
  }

  vistaDeRango(r: FeRango): RangoVista {
    const num = (v: string | number | null | undefined) =>
      v === null || v === undefined || v === '' ? null : Number(v);
    const desde = num(r.rango_desde);
    const hasta = num(r.rango_hasta);
    const ultimo = num(r.consecutivo_actual);
    const prefijo = r.prefijo ?? '';
    const total = desde !== null && hasta !== null && hasta >= desde ? hasta - desde + 1 : null;
    const usados =
      total === null || ultimo === null || desde === null
        ? 0
        : Math.min(Math.max(ultimo - desde + 1, 0), total);
    const quedan = total === null ? null : total - usados;
    const conResolucion = CON_RESOLUCION.has(r.tipo_documento);
    const vence = r.vigencia_hasta ? String(r.vigencia_hasta).slice(0, 10) : null;
    const dias = diasHasta(vence);
    const vencido = r.vencida || (dias !== null && dias < 0);
    const agotado = quedan === 0;
    const pronto =
      (dias !== null && dias < 30) || (total !== null && quedan !== null && quedan / total < 0.1);
    const proximo =
      agotado || desde === null ? null : `${prefijo}${ultimo === null ? desde : ultimo + 1}`;
    return {
      rango: r,
      nombre: this.nombreRango(r.tipo_documento),
      desdeTexto: desde === null ? '—' : `${prefijo}${desde}`,
      hastaTexto: hasta === null ? '—' : `${prefijo}${hasta}`,
      total,
      usados,
      quedan,
      porcentaje: total ? Math.min(100, Math.round((usados / total) * 1000) / 10) : 0,
      ultimo: ultimo === null ? null : `${prefijo}${ultimo}`,
      proximo,
      conResolucion,
      vence,
      dias,
      alerta: vencido ? 'vencido' : agotado ? 'agotado' : pronto ? 'pronto' : 'ok',
      faltaClave: r.tipo_documento === 'FV' && !r.clave_tecnica,
    };
  }

  /** Puede «Usar» este rango desde aquí (los de DS y nómina se manejan en su pestaña). */
  usable(v: RangoVista): boolean {
    const deAqui = [...FAMILIAS[0].tipos, ...FAMILIAS[1].tipos];
    return !v.rango.en_uso && v.alerta !== 'vencido' && deAqui.includes(v.rango.tipo_documento);
  }

  sincronizar(): void {
    this.ejecutar('sincronizar', this.api.sincronizarRangos(this.idNegocio()), (rangos) => {
      this.ponerRangos(rangos);
      return `Rangos sincronizados: ${rangos.length}.`;
    });
  }

  usar(r: FeRango): void {
    this.ejecutar(
      `usar-${r.id_resolucion}`,
      this.api.usarRango(this.idNegocio(), r.id_resolucion),
      (rangos) => {
        this.ponerRangos(rangos);
        return `Se usará ${r.prefijo ?? 'el rango'} para ${PLURAL_RANGO[r.tipo_documento] ?? 'ese documento'}.`;
      },
    );
  }

  private ponerRangos(rangos: FeRango[]): void {
    this.vista.update((v) => (v ? { ...v, rangos } : v));
  }

  guardarImpuesto(cual: 'defecto' | 'domicilio', clave: string): void {
    const [codigo, tarifa] = clave.split('|');
    this.ejecutar(
      `impuesto-${cual}`,
      this.api.guardarEmision(this.idNegocio(), {
        [`impuesto_${cual}_codigo`]: codigo,
        [`impuesto_${cual}_tarifa`]: Number(tarifa),
      } as Partial<FeConfiguracion>),
      (v) => {
        this.aplicar(v);
        return 'Impuesto guardado.';
      },
    );
  }

  guardarCorreo(enviar: boolean): void {
    this.ejecutar(
      'correo',
      this.api.guardarEmision(this.idNegocio(), { enviar_correo: enviar }),
      (v) => {
        this.aplicar(v);
        return enviar
          ? 'EscalApp enviará la factura por correo al comprador.'
          : 'No se enviará correo al comprador.';
      },
    );
  }

  nombreRango(tipo: TipoRangoListado): string {
    return NOMBRE_RANGO[tipo] ?? tipo;
  }

  campoCaja(campo: keyof CajaPos, valor: string): void {
    this.caja.update((c) => ({ ...c, [campo]: valor }));
  }

  /** Guarda la caja del tiquete POS sin tocar si está encendido. */
  guardarCaja(): void {
    this.ejecutar(
      'pos-caja',
      this.api.guardarEmision(this.idNegocio(), { pos_caja: this.caja() }),
      (v) => {
        this.aplicar(v);
        return 'Datos de la caja guardados.';
      },
    );
  }

  /** La vista previa del logo de la factura (el que se subió aquí), o null. */
  readonly logoFactura = computed(() => {
    const ruta = this.config()?.logo_url;
    if (!ruta) return null;
    if (/^https?:\/\//i.test(ruta)) return ruta;
    // Lo sirve el backend: el origen del API sin `/admin`.
    return `${environment.apiUrl.replace(/\/admin\/?$/, '')}${ruta.startsWith('/') ? '' : '/'}${ruta}`;
  });

  /** Sube el logo de la factura. PNG o JPG hasta 1 MB: el PDF no sabe pintar WebP ni SVG. */
  subirLogo(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (!archivo) return;
    if (!['image/png', 'image/jpeg'].includes(archivo.type)) {
      this.error.set('El logo debe ser una imagen PNG o JPG.');
      return;
    }
    if (archivo.size > 1024 * 1024) {
      this.error.set('El logo no puede pesar más de 1 MB.');
      return;
    }
    this.ejecutar('logo', this.api.subirLogoFactura(this.idNegocio(), archivo), (v) => {
      this.aplicar(v);
      return 'Logo guardado: las próximas facturas saldrán con él.';
    });
  }

  quitarLogo(): void {
    this.ejecutar('logo', this.api.quitarLogoFactura(this.idNegocio()), (v) => {
      this.aplicar(v);
      return 'Logo quitado: las facturas usarán el logo de la marca del negocio, si es PNG o JPG.';
    });
  }

  /** Guarda el Software ID (y el PIN, si es otro) del tiquete POS sin volver a subir el certificado. */
  guardarSoftwarePos(): void {
    const software_pos = {
      software_id: this.softwarePosId().trim(),
      pin: this.softwarePosPin().trim(),
    };
    this.ejecutar(
      'pos-software',
      this.api.guardarEmision(this.idNegocio(), { software_pos }),
      (v) => {
        this.aplicar(v);
        return 'Software del tiquete POS guardado.';
      },
    );
  }

  /** Enciende o apaga el tiquete POS electrónico (con la caja que está escrita). */
  guardarEmitePos(emite: boolean): void {
    const campos: Partial<FeConfiguracion> = emite
      ? { emite_pos: true, pos_caja: this.caja() }
      : { emite_pos: false };
    this.ejecutar('emite-pos', this.api.guardarEmision(this.idNegocio(), campos), (v) => {
      this.aplicar(v);
      return emite
        ? 'Los cobros sin factura saldrán como tiquete POS electrónico.'
        : 'El tiquete POS electrónico quedó apagado: solo se emite la factura que pida el cajero.';
    });
  }

  guardarFacturarTodo(todo: boolean): void {
    this.ejecutar(
      'facturar-todo',
      this.api.guardarEmision(this.idNegocio(), { facturar_todo: todo }),
      (v) => {
        this.aplicar(v);
        return todo
          ? 'Este negocio facturará todos sus cobros.'
          : 'Este negocio facturará solo los cobros en los que el cajero lo pida.';
      },
    );
  }

  confirmarEstado(): void {
    const estado = this.porConfirmar();
    if (!estado) return;
    this.porConfirmar.set(null);
    this.ejecutar('estado', this.api.cambiarEstadoEmision(this.idNegocio(), estado), (v) => {
      this.aplicar(v);
      return estado === 'SUSPENDIDO'
        ? 'Emisión suspendida: los cobros siguen, sin factura.'
        : 'Estado actualizado.';
    });
  }

  /** El tono del sello de estado: lo que falta por hacer avisa; lo apagado a la fuerza, error. */
  tonoEstado(e: EstadoFe): 'warning' | 'info' | 'success' | 'error' {
    return (
      {
        SIN_CONFIGURAR: 'warning',
        EN_PRUEBAS: 'info',
        ACTIVO: 'success',
        SUSPENDIDO: 'error',
      } as const
    )[e];
  }

  textoEstado(e: EstadoFe): string {
    return {
      SIN_CONFIGURAR: 'Sin configurar',
      EN_PRUEBAS: 'En pruebas',
      ACTIVO: 'Activo',
      SUSPENDIDO: 'Suspendido',
    }[e];
  }

  tonoCertificado(c: FeCertificadoInfo): 'success' | 'warning' | 'error' {
    return c.estado === 'VENCIDO' ? 'error' : c.estado === 'POR_VENCER' ? 'warning' : 'success';
  }

  textoCertificado(c: FeCertificadoInfo): string {
    return c.estado === 'VENCIDO'
      ? 'Vencido'
      : c.estado === 'POR_VENCER'
        ? 'Vence pronto'
        : 'Vigente';
  }

  /** El aviso de un rango, en una frase. */
  textoAlerta(r: RangoVista): string {
    if (r.alerta === 'vencido') return 'Este rango venció: hay que registrar una resolución nueva.';
    if (r.alerta === 'agotado')
      return 'Se usaron todos los números: hay que registrar un rango nuevo.';
    if (r.alerta === 'pronto') {
      const porFecha = r.dias !== null && r.dias < 30;
      return porFecha
        ? `Vence en ${r.dias === 1 ? '1 día' : `${r.dias} días`}: conviene pedir la resolución nueva ya.`
        : `Quedan pocos números (${miles(r.quedan ?? 0)}): conviene registrar el siguiente rango.`;
    }
    return '';
  }

  textoConfirmar(e: EstadoFe): string {
    if (e === 'ACTIVO') {
      return this.ambiente() === 'PRODUCCION'
        ? 'Desde este momento cada cobro de este negocio emite una factura REAL ante la DIAN.'
        : 'Cada cobro de este negocio emitirá una factura en el ambiente de pruebas.';
    }
    if (e === 'EN_PRUEBAS')
      return 'Cada cobro de este negocio intentará emitir una factura con esta configuración.';
    return 'El negocio dejará de emitir. Los cobros siguen funcionando igual.';
  }
}
