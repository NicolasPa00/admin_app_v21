import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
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
  KeyRound,
  Loader2,
  Plug,
  RefreshCw,
  Save,
  ShieldCheck,
  TriangleAlert,
  ImageIcon,
  Trash2,
  Lock,
  ChevronDown,
  Upload,
} from '../../../../core/icons/phosphor';

import { FacturacionService } from '../../../data-access/facturacion.service';
import { environment } from '../../../../../environments/environment';
import {
  AmbienteFe,
  EstadoFe,
  FeConfiguracion,
  FeCredencialesPropio,
  FePrueba,
  FeRango,
  FeVista,
  ImpuestoCatalogo,
  MotivoNoFactura,
  PROVEEDOR_FE,
  TipoRangoFe,
} from '../../../models/facturacion.models';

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

/** Cada tipo de rango, dicho para una persona (tabla de rangos y avisos). */
const NOMBRE_RANGO: Record<TipoRangoFe, string> = {
  FV: 'Factura',
  NC: 'Nota crédito',
  ND: 'Nota débito',
  POS: 'Tiquete POS',
  NAP: 'Nota de ajuste POS',
};
const PLURAL_RANGO: Record<TipoRangoFe, string> = {
  FV: 'las facturas',
  NC: 'las notas crédito',
  ND: 'las notas débito',
  POS: 'los tiquetes POS',
  NAP: 'las notas de ajuste al POS',
};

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
        KeyRound,
        Loader2,
        Plug,
        RefreshCw,
        Save,
        ShieldCheck,
        TriangleAlert,
        ImageIcon,
        Trash2,
        Lock,
        ChevronDown,
        Upload,
      }),
    },
  ],
})
export class FeOperacionComponent {
  private readonly api = inject(FacturacionService);

  readonly idNegocio = input.required<number>();
  /** El catálogo de impuestos ya lo cargó la pantalla que la contiene. */
  readonly impuestos = input<ImpuestoCatalogo[]>([]);

  readonly cargando = signal(true);
  /** Qué acción está en curso, para deshabilitar solo lo que toca. */
  readonly ocupado = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);

  readonly vista = signal<FeVista | null>(null);
  readonly prueba = signal<FePrueba | null>(null);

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
  readonly impuestoDefecto = computed(() => this.claveImpuesto('defecto'));
  readonly impuestoDomicilio = computed(() => this.claveImpuesto('domicilio'));

  constructor() {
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
    this.prueba.set(null);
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
      },
      error: (e) => {
        this.error.set(this.mensaje(e));
        this.cargando.set(false);
      },
    });
  }

  private aplicar(v: FeVista): void {
    this.vista.set(v);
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
        this.prueba.set(null);
        return 'Certificado guardado: abre y está vigente. Ahora registra el rango de numeración.';
      },
    );
  }

  cambiarAmbiente(ambiente: AmbienteFe): void {
    this.ambiente.set(ambiente);
    if (!this.config()) return; // todavía no hay nada guardado: irá con las credenciales
    this.ejecutar('ambiente', this.api.guardarEmision(this.idNegocio(), { ambiente }), (v) => {
      this.aplicar(v);
      this.prueba.set(null);
      return `Ambiente cambiado a ${ambiente === 'PRODUCCION' ? 'producción' : 'pruebas'}.`;
    });
  }

  probar(): void {
    this.ejecutar('probar', this.api.probarConexion(this.idNegocio()), (p) => {
      this.prueba.set(p);
      return null;
    });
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
        return `Se usará ${r.prefijo ?? 'el rango'} para ${PLURAL_RANGO[r.tipo_documento] ?? 'las facturas'}.`;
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

  nombreRango(tipo: TipoRangoFe): string {
    return NOMBRE_RANGO[tipo] ?? 'Factura';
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
