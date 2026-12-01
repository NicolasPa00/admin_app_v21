/**
 * Emisión desde el Portal del contador (ADR-034 Enmienda 1). Contratos de
 * `/admin/contador/empresas/:id_negocio/...` (admin_ws `contadorEmisionController.js`).
 */

export type TipoEmitible = 'FV' | 'POS' | 'NC' | 'ND' | 'DS' | 'NOMINA';

export interface TipoHabilitado {
  habilitado: boolean;
  ambiente: string | null;
  estado: string | null;
}

export interface ImpuestoCatalogo {
  codigo: '01' | '04' | 'ZZ' | string;
  tarifa: number;
  nombre: string;
}

export interface MedioPago {
  codigo: string;
  nombre: string;
}

/** GET /emision/estado — proyección de lista blanca: nunca trae PIN, Software ID ni credenciales. */
export interface EstadoEmision {
  proveedor: string | null;
  ambiente: 'PRUEBAS' | 'PRODUCCION' | string | null;
  estado: string | null;
  activo: boolean;
  motivo: string | null;
  /** false para el soporte de EscalApp sin impersonar: ve, pero no emite. */
  puede_emitir: boolean;
  tipos: Record<TipoEmitible, TipoHabilitado>;
  rangos: {
    tipo: string;
    prefijo: string | null;
    desde: number | null;
    hasta: number | null;
    usados: number;
    vence_en: string | null;
  }[];
  certificado_vence_en: string | null;
  responsable_iva: boolean;
  responsable_inc: boolean;
  impuestos: ImpuestoCatalogo[];
  medios_pago: MedioPago[];
  tope_aviso_manual: number;
}

export type TipoAlertaContador =
  | 'NC_SIN_DEVOLUCION'
  | 'MANUAL_SIN_CAJA'
  | 'POSIBLE_DUPLICADO'
  | 'SOBRE_TOPE'
  | 'RESP_CAMBIADAS';

export interface AlertaContador {
  id_alerta: number;
  tipo: TipoAlertaContador;
  id_documento: string | null;
  numero: string | null;
  tipo_documento: string | null;
  total: number | null;
  detalle: Record<string, unknown>;
  creado_en: string;
}

/** Lo que devuelve toda emisión: nunca XML ni credenciales. */
export interface ResumenEmision {
  id_documento: string;
  tipo: string;
  numero: string | null;
  estado: string;
  total: number;
  ambiente: string;
  emitido_modo: 'LIGADO' | 'PROPIO' | 'ADMIN' | null;
  creado_en: string;
  concepto_nota: string | null;
  mensaje: string;
}

export interface ResumenFacturaManual extends ResumenEmision {
  alertas: TipoAlertaContador[];
  sobre_tope: boolean;
}

export interface LineaParaNota {
  orden: number;
  codigo: string;
  descripcion: string;
  cantidad: number;
  devuelto: number;
  disponible: number;
  precio_bruto: number;
  total: number;
  es_domicilio: boolean;
}

export interface LineasDocumento {
  id_documento: string;
  numero: string | null;
  estado: string;
  tipo: string;
  notas_debito: boolean;
  anulada: boolean;
  origen_manual: boolean;
  lineas: LineaParaNota[];
}

/** El comprador como lo guarda `fe_documento.adquiriente` (y lo valida `comprador.js`). */
export interface CompradorFe {
  tipo_persona: '1' | '2';
  tipo_documento: '13' | '22' | '31' | '41';
  numero_documento: string;
  dv?: string | null;
  razon_social?: string | null;
  nombres?: string | null;
  correo?: string | null;
  telefono?: string | null;
  direccion?: string | null;
}

export interface CompradorEncontrado extends Partial<CompradorFe> {
  encontrado: boolean;
  fuente?: 'historial' | 'dian';
}

export interface ItemFacturaManual {
  codigo?: string | null;
  descripcion: string;
  cantidad: number;
  /** Con el impuesto incluido, como en la carta (o la base, con `precios_sin_impuesto`). */
  precio_bruto: number;
  codigo_impuesto: string;
  tarifa_impuesto: number;
  unidad_medida?: string;
  descuento?: number;
}

export interface FacturaManualPeticion {
  comprador: { consumidor_final: true } | CompradorFe;
  items: ItemFacturaManual[];
  pagos: { codigo_dian: string; valor: number }[];
  forma_pago: '1' | '2';
  vence_en?: string | null;
  solicitada_por: string;
  soporte_referencia: string;
  nota?: string | null;
  confirmar_posible_duplicado?: boolean;
  /** Precio y descuento de cada línea llegan ANTES de impuesto; el servidor suma el impuesto. */
  precios_sin_impuesto?: boolean;
}

export interface NotaCreditoPeticion {
  concepto: '1' | '3' | '4' | '5';
  motivo: string;
  lineas: { orden: number; cantidad: number }[];
}

export interface NotaDebitoPeticion {
  concepto: '1' | '2' | '3' | '4';
  motivo: string;
  lineas: {
    orden?: number | null;
    descripcion?: string | null;
    cantidad: number;
    valor_unitario: number;
  }[];
}

/** Error tipado del servidor (Respuesta.error con `code` y, a veces, `data`). */
export interface ErrorEmision {
  code: string | null;
  message: string;
  data?: { coincidencias?: { numero: string | null; fecha: string; total: number }[] } | null;
}
