/**
 * Modelos de los datos fiscales del negocio (FE-1).
 *
 * Espejo de `general.gener_negocio_fiscal` en el backend. Ver
 * `admin_ws/docs/facturacion-electronica.md` §4 y §5.
 */

/**
 * ¿Está registrado el negocio ante la Cámara de Comercio y la DIAN?
 *
 * `NO_DECLARADO` y `SIN_REGISTRO` **no son lo mismo**, y de eso depende toda la pantalla: al
 * primero hay que preguntarle, al segundo **no hay que volver a molestarlo**. Buena parte de los
 * clientes de EscalApp son negocios informales, y tratarlos como una ficha incompleta sería
 * tratarlos como un error.
 */
export type EstadoRegistro = 'NO_DECLARADO' | 'SIN_REGISTRO' | 'REGISTRADO';

/** Qué emite este negocio. `NINGUNO` es el defecto y significa «nada cambia». */
export type ModoFacturacion = 'NINGUNO' | 'POS' | 'COMPLETO';

/** `1` jurídica (obligada a facturar siempre) · `2` natural (depende de umbrales). */
export type TipoPersona = '1' | '2';

export interface FichaFiscal {
  id_negocio: number;

  estado_registro: EstadoRegistro;
  modo_facturacion: ModoFacturacion;
  obligado_a_facturar: boolean | null;
  declarado_por: number | null;
  declarado_en: string | null;

  tipo_persona: TipoPersona | null;
  tipo_documento: string | null;
  /** Solo dígitos: sin puntos, sin guiones y sin el DV. */
  numero_documento: string | null;
  /** Dígito de verificación. Lo calcula el backend si no se manda. */
  dv: string | null;

  razon_social: string | null;
  nombre_comercial: string | null;
  primer_apellido: string | null;
  segundo_apellido: string | null;
  primer_nombre: string | null;
  otros_nombres: string | null;

  responsabilidades_fiscales: string[] | null;
  tributos: string[] | null;
  responsable_iva: boolean;
  responsable_inc: boolean;
  regimen: 'ORDINARIO' | 'SIMPLE' | null;
  tipo_contribuyente: 'GRAN_CONTRIBUYENTE' | 'DECLARANTE' | 'NO_DECLARANTE' | null;
  actividad_ciiu: string | null;
  matricula_mercantil: string | null;

  direccion_fiscal: string | null;
  /** Código DANE de 5 dígitos. «Medellín» no es un dato válido; `05001` sí. */
  municipio_dane: string | null;
  /** Solo lectura: el nombre del municipio según su código DANE («Pasto»). No se guarda. */
  municipio_nombre?: string | null;
  departamento_dane: string | null;
  pais: string;
  codigo_postal: string | null;

  correo_facturacion: string | null;
  telefono_facturacion: string | null;
}

/**
 * Lo que responde el backend sobre si el negocio puede emitir.
 *
 * `faltan` trae frases en español ya listas para enseñar. **La pantalla las pinta tal cual**: la
 * lista de campos obligatorios vive en el backend, no aquí, para que el día que la DIAN cambie
 * lo que exige haya un solo sitio que tocar.
 */
export interface EstadoEmision {
  puede: boolean;
  modo: ModoFacturacion;
  motivo: 'SIN_FICHA' | 'SIN_REGISTRO' | 'MODO_NINGUNO' | 'DATOS_INCOMPLETOS' | null;
  faltan: string[];
}

export interface DatosFiscalesRespuesta {
  ficha: FichaFiscal;
  estado: EstadoEmision;
}

export interface Departamento {
  codigo: string;
  nombre: string;
}

export interface ImpuestoCatalogo {
  id_impuesto: number;
  codigo: string;
  nombre: string;
  tarifa: string | number;
  descripcion: string | null;
}

export interface CatalogosFiscales {
  departamentos: Departamento[];
  impuestos: ImpuestoCatalogo[];
}

/** Lo que el cliente declara. Va por su propio endpoint porque deja firma. */
export interface Declaracion {
  estado_registro?: EstadoRegistro;
  modo_facturacion?: ModoFacturacion;
  obligado_a_facturar?: boolean | null;
}

// ── Emisión (FE-2): lo que configura el super admin por negocio ──

export type AmbienteFe = 'PRUEBAS' | 'PRODUCCION';
export type EstadoFe = 'SIN_CONFIGURAR' | 'EN_PRUEBAS' | 'ACTIVO' | 'SUSPENDIDO';
/** ND = notas débito. */
/** POS = tiquete POS electrónico (documento equivalente); NAP = su nota de ajuste crédito. */
export type TipoRangoFe = 'FV' | 'NC' | 'ND' | 'POS' | 'NAP';
/**
 * Todo lo que puede aparecer en la lista de rangos del negocio: los de factura y POS (`TipoRangoFe`)
 * y los que se registran desde «Documento soporte» (DS, NAS) y «Nómina» (NI, NA).
 */
export type TipoRangoListado = TipoRangoFe | 'DS' | 'NAS' | 'NI' | 'NA';
/**
 * Quién emite. Hoy solo DIAN_DIRECTO = el emisor propio de EscalApp (ADR-032): firma con el
 * certificado del negocio y transmite directo a la DIAN; el consecutivo lo lleva EscalApp.
 */
export type ProveedorFe = 'DIAN_DIRECTO';
export const PROVEEDOR_FE: ProveedorFe = 'DIAN_DIRECTO';

/** La configuración de emisión. **Nunca trae las credenciales**: solo si las hay. */
export interface FeConfiguracion {
  id_negocio: number;
  proveedor: ProveedorFe;
  ambiente: AmbienteFe;
  estado: EstadoFe;
  impuesto_defecto_codigo: string;
  impuesto_defecto_tarifa: string | number;
  impuesto_domicilio_codigo: string;
  impuesto_domicilio_tarifa: string | number;
  enviar_correo: boolean;
  /** false (lo normal): se factura solo el cobro en el que el cajero lo pide. true: todos. */
  facturar_todo: boolean;
  /** El cobro sin factura sale como tiquete POS electrónico. */
  emite_pos?: boolean;
  /** La caja que va en cada tiquete POS (exigida por la DIAN). */
  pos_caja?: { placa: string; ubicacion: string; tipo: string } | null;
  /**
   * El Software ID que la DIAN le dio al tiquete POS (distinto del de la factura). El PIN no
   * viaja: solo si el POS tiene uno propio. `null` = no registrado.
   */
  software_pos?: { software_id: string; pin_propio: boolean } | null;
  /**
   * El logo con el que salen las facturas (PDF y correo): `/uploads/...` (PNG o JPG).
   * `null` = el logo de la marca del negocio, si es PNG o JPG; si no, su inicial.
   */
  logo_url?: string | null;
  activado_en: string | null;
  tiene_credenciales: boolean;
}

export interface FeRango {
  id_resolucion: string;
  /** Columna heredada: siempre null (los rangos los numera EscalApp). */
  id_rango_proveedor: number | null;
  tipo_documento: TipoRangoListado;
  prefijo: string | null;
  numero_resolucion: string | null;
  vigencia_desde?: string | null;
  rango_desde: string | number | null;
  rango_hasta: string | number | null;
  consecutivo_actual: string | number | null;
  vigencia_hasta: string | null;
  vencida: boolean;
  en_uso: boolean;
  /** La clave técnica que la DIAN dio para el rango (entra en el CUFE). */
  clave_tecnica?: string | null;
}

/** Por qué un negocio no factura todavía. `null` = factura. */
export type MotivoNoFactura =
  | 'SIN_FEATURE'
  | 'MODO_NINGUNO'
  | 'DATOS_INCOMPLETOS'
  | 'NO_ACTIVO'
  | null;

export interface FeVista {
  /** `null` mientras nadie haya guardado nada para este negocio. */
  config: FeConfiguracion | null;
  rangos: FeRango[];
  puede_emitir: EstadoEmision;
  debe_facturar: { facturar: boolean; motivo: MotivoNoFactura };
  feature: boolean;
  alertas: string[];
}

/**
 * Credenciales del emisor propio: el certificado .p12 del negocio (en base64) con su clave, y lo
 * que el portal de habilitación de la DIAN asignó al registrar «Software propio».
 */
export interface FeCredencialesPropio {
  certificado_p12: string;
  clave_certificado: string;
  software_id: string;
  pin: string;
}

/** Un rango que autorizó la DIAN, registrado a mano. */
export interface FeRegistroRango {
  tipo_documento: TipoRangoFe;
  prefijo: string | null;
  desde: number;
  hasta: number;
  resolucion?: string | null;
  clave_tecnica?: string | null;
  vigencia_desde?: string | null;
  vigencia_hasta?: string | null;
}

/**
 * La ficha del certificado guardado (`GET …/certificado`). Nunca trae la clave: verla es
 * `POST …/certificado/contrasena`, que deja huella en la auditoría.
 */
export interface FeCertificadoInfo {
  tiene: boolean;
  /** false: el .p12 no abre con la clave guardada (`error` dice por qué). */
  legible?: boolean;
  error?: string;
  titular?: string | null;
  organizacion?: string | null;
  /** NIT o cédula del titular: el candidato que coincide con la ficha o, si ninguno, el primero. */
  documento?: string | null;
  /** `documento` para leer: «900.123.456-8», «1.085.290.123». */
  documento_formateado?: string | null;
  /**
   * Todos los documentos que trae el certificado (una persona jurídica suele traer la cédula del
   * representante en serialNumber y el NIT de la empresa en O/OU).
   */
  documentos?: { valor: string; campo: string; formateado: string; coincide: boolean }[];
  nit_del_negocio_formateado?: string | null;
  /** La entidad de certificación que lo emitió (Camerfirma, GSE, Andes…). */
  emisor?: string | null;
  emisor_nombre?: string | null;
  serie?: string | null;
  desde?: string;
  hasta?: string;
  dias_restantes?: number;
  estado?: 'VIGENTE' | 'POR_VENCER' | 'VENCIDO';
  /** Hay NIT en la ficha y documento en el certificado: se puede comparar. */
  comparable?: boolean;
  coincide_nit?: boolean;
  nit_del_negocio?: string | null;
  contrasena_guardada?: boolean;
}

export interface FeContrasenaCertificado {
  contrasena: string;
  ocultar_en_segundos: number;
}
