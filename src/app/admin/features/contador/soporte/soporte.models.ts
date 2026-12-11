/**
 * Documento soporte en adquisiciones a no obligados (DS, tipo 05) y su nota de ajuste (NAS, 95)
 * en el Portal del contador (ADR-034 Enmienda 1 §6). Contrato del backend: rutas bajo
 * `/admin/contador/empresas/:id_negocio/` (`terceros`, `soporte`, `compras/:vertical/...`).
 */

export type EstadoHabilitacion = 'APAGADO' | 'EN_PRUEBAS' | 'ACTIVO' | 'SUSPENDIDO';
export type TipoSoporte = 'DS' | 'NAS';
/** `portal`: una compra o gasto que la contadora anotó en el libro propio del portal. */
export type VerticalCompra = 'restaurante' | 'celulares' | 'portal';

/** Tabla 16.2.1 del anexo DS v1.1: el residente siempre con NIT (31). */
/** `13` solo lo usa el tercero genérico «Consumidor final / Otros» (222222222222). */
export type TipoDocumentoTercero = '13' | '21' | '22' | '31' | '41' | '42' | '47' | '50';

export interface TerceroFiscal {
  id_tercero: number;
  residente: boolean;
  tipo_documento: TipoDocumentoTercero;
  numero_documento: string;
  dv: string | null;
  tipo_persona: '1' | '2';
  nombre: string;
  pais: string;
  ciudad: string | null;
  municipio_dane: string | null;
  direccion: string | null;
  correo: string | null;
  responsabilidades: string[];
  tributo: '01' | 'ZZ';
  obligado_facturar: boolean;
  confirmado_obligado_motivo: string | null;
  origen_tipo: 'LIBRE' | 'REST_PROVEEDOR' | 'CEL_PROVEEDOR';
  origen_id: string | null;
  actualizado_en: string;
  /** «Consumidor final / Otros»: un tercero fijo para compras y gastos sin NIT; no se edita y no lleva documento soporte. */
  es_generico?: boolean;
}

export interface TerceroPeticion {
  residente: boolean;
  tipo_documento?: TipoDocumentoTercero;
  numero_documento: string;
  dv?: string | null;
  tipo_persona: '1' | '2';
  nombre: string;
  pais?: string;
  ciudad?: string;
  municipio_dane?: string;
  direccion?: string;
  correo?: string | null;
  responsabilidades?: string[];
  obligado_facturar: boolean;
  declaracion_texto_version: string;
  origen_tipo?: 'LIBRE' | 'REST_PROVEEDOR' | 'CEL_PROVEEDOR';
  origen_id?: string | null;
}

export interface DocumentoSoporte {
  id_documento: string;
  tipo: TipoSoporte;
  numero: string | null;
  estado: string;
  total: number;
  ambiente: 'PRUEBAS' | 'PRODUCCION';
  emitido_modo: 'LIGADO' | 'PROPIO' | 'ADMIN' | null;
  emitido_por: string | null;
  creado_en: string;
  concepto_nota: string | null;
  /** `RESTAURANTE:COMPRA`, `CELULARES:COMPRA`, `CONTADOR:REGISTRO` o `CONTADOR:SOPORTE`. */
  origen: string;
  referencia: string | null;
  id_documento_referencia: string | null;
  vendedor: string | null;
  vendedor_documento: string | null;
  /** Solo en los DS sueltos: compra o gasto (null = sin clasificar) y la categoría del gasto. */
  clase?: ClaseSoporte | null;
  categoria?: string | null;
  error: string | null;
}

/** Qué respalda un DS suelto: una compra o un gasto (con categoría, la lista de los gastos). */
export type ClaseSoporte = 'COMPRA' | 'GASTO';

export interface ListaSoporte {
  habilitado: boolean;
  estado: EstadoHabilitacion;
  ambiente: 'PRUEBAS' | 'PRODUCCION';
  periodo: string;
  documentos: DocumentoSoporte[];
}

export interface ItemSoporte {
  descripcion: string;
  cantidad: number;
  valor_unitario: number;
  codigo?: string | null;
}

export interface SoporteSueltoPeticion {
  id_tercero: number;
  fecha_operacion: string;
  items: ItemSoporte[];
  forma_pago: '1' | '2';
  medio_pago: string;
  vence_en?: string | null;
  nota?: string | null;
  confirmar_obligado_motivo?: string | null;
  clase?: ClaseSoporte;
  /** Obligatoria si `clase` es GASTO. */
  categoria?: string | null;
}

export interface SoporteCompraPeticion {
  /** En un registro del portal con proveedor se ignora: el DS sale a nombre del proveedor del registro. */
  id_tercero?: number;
  confirmar_obligado_motivo?: string | null;
  medio_pago?: string | null;
  vence_en?: string | null;
}

export interface NotaAjustePeticion {
  concepto: '1' | '2' | '3' | '4' | '5';
  motivo: string;
  lineas?: { orden: number; cantidad: number }[];
}

export interface ResumenSoporte {
  id_documento: string;
  tipo: TipoSoporte;
  numero: string | null;
  estado: string;
  total: number;
  ambiente: 'PRUEBAS' | 'PRODUCCION';
  emitido_modo: string | null;
  creado_en: string;
  concepto_nota: string | null;
  mensaje: string;
  aviso_extemporaneo?: boolean;
}

export interface LineasSoporte {
  id_documento: string;
  numero: string | null;
  estado: string;
  anulado: boolean;
  vendedor: string | null;
  lineas: {
    orden: number;
    codigo: string;
    descripcion: string;
    cantidad: number;
    valor_unitario: number;
    total: number;
    ajustado: number;
    disponible: number;
  }[];
}

/** Si el DS está habilitado y los DS ya hechos: `documentos["<id_compra>"]`. */
export interface SoporteDeCompras {
  habilitado: boolean;
  documentos: Record<
    string,
    {
      id_documento: string;
      numero: string | null;
      estado: string;
      /** La operación está dentro de un DS semanal (no tiene uno propio). */
      semanal?: boolean;
    }
  >;
}

/** De dónde sale un gasto que se soporta: la caja del restaurante o los gastos de EscalApp. */
export type OrigenGastoSoporte = 'caja' | 'escalapp' | 'portal';

/** Operaciones que admite el DS semanal (contrato del backend). */
export type OrigenSemanal =
  | 'compra_restaurante'
  | 'gasto_caja'
  | 'gasto_escalapp'
  | 'registro_portal';

export interface CandidatoSemanal {
  origen: OrigenSemanal;
  id: number;
  fecha: string;
  descripcion: string | null;
  referencia: string | null;
  total: number;
}

export interface CandidatosSemanales {
  /** Lunes y domingo de la semana (`AAAA-MM-DD`), si el servidor los manda. */
  desde?: string | null;
  hasta?: string | null;
  items: CandidatoSemanal[];
}

export interface SoporteSemanalPeticion {
  id_tercero: number;
  /** Cualquier día de la semana: el servidor lo normaliza al lunes. */
  semana: string;
  items: { origen: OrigenSemanal; id: number }[];
  medio_pago?: string | null;
  confirmar_obligado_motivo?: string | null;
}

/** Conceptos de la nota de ajuste (tabla 16.2.4 del anexo DS v1.1). */
export const CONCEPTOS_AJUSTE: { codigo: NotaAjustePeticion['concepto']; texto: string }[] = [
  { codigo: '1', texto: 'Devolución parcial de los bienes o no aceptación parcial del servicio' },
  { codigo: '2', texto: 'Anulación del documento soporte' },
  { codigo: '3', texto: 'Rebaja o descuento parcial o total' },
  { codigo: '4', texto: 'Ajuste de precio' },
  { codigo: '5', texto: 'Otros' },
];

/** Medios de pago más usados (tabla 16.3.4.2). */
export const MEDIOS_PAGO: { codigo: string; texto: string }[] = [
  { codigo: '10', texto: 'Efectivo' },
  { codigo: '47', texto: 'Transferencia' },
  { codigo: '42', texto: 'Consignación' },
  { codigo: '20', texto: 'Cheque' },
  { codigo: '1', texto: 'Instrumento no definido' },
];

/** Tipos de documento de un vendedor NO residente (tabla 16.2.1). */
export const DOCUMENTOS_NO_RESIDENTE: { codigo: TipoDocumentoTercero; texto: string }[] = [
  { codigo: '50', texto: 'NIT de otro país' },
  { codigo: '41', texto: 'Pasaporte' },
  { codigo: '42', texto: 'Documento de identificación extranjero' },
  { codigo: '22', texto: 'Cédula de extranjería' },
  { codigo: '21', texto: 'Tarjeta de extranjería' },
  { codigo: '47', texto: 'PEP' },
  { codigo: '31', texto: 'NIT' },
];

/** Versión del texto de la declaración «no obligado a facturar» que ve quien registra el tercero. */
export const VERSION_DECLARACION = 'DS-NO-OBLIGADO-2026-11';
