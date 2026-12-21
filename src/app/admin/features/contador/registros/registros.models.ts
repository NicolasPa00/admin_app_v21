/**
 * Registro de compras y gastos por la contadora en el Portal del contador (libro propio del portal).
 * Contrato del backend: `/admin/contador/empresas/:id_negocio/registros`. No toca la caja, ni el
 * inventario, ni las compras que el negocio registró: es un libro aparte.
 */
import { CategoriaGasto, FormaPagoRegistro } from '../../../models/contador.models';

export type TipoRegistro = 'COMPRA' | 'GASTO';

/** Códigos DIAN de medio de pago que ofrece el registro (los fija el servidor). */
export type MedioRegistro = '10' | '47' | '48' | '49' | 'ZZZ';

export interface RegistroPeticion {
  tipo: TipoRegistro;
  fecha: string;
  id_tercero?: number | null;
  referencia?: string | null;
  concepto: string;
  categoria?: CategoriaGasto | null;
  subtotal: number;
  impuesto: number;
  total: number;
  medio_pago: MedioRegistro;
  forma_pago: FormaPagoRegistro;
  con_factura_electronica: boolean;
  cufe?: string | null;
}

export interface RegistroPortal {
  id_registro: number;
  tipo: TipoRegistro;
  fecha: string;
  id_tercero: number | null;
  tercero: string | null;
  referencia: string | null;
  concepto: string;
  categoria: CategoriaGasto | null;
  subtotal: number;
  impuesto: number;
  total: number;
  medio_dian: MedioRegistro;
  forma_pago: FormaPagoRegistro;
  con_factura_electronica: boolean;
  cufe: string | null;
  estado: 'REGISTRADA' | 'ANULADA';
}

/** Lo que el diálogo necesita para corregir un registro (sale de la fila de Compras o de Gastos). */
export interface RegistroEditable {
  id_registro: number;
  tipo: TipoRegistro;
  fecha: string;
  id_tercero: number | null;
  referencia: string | null;
  concepto: string;
  categoria: CategoriaGasto | null;
  subtotal: number;
  impuesto: number;
  medio_dian: MedioRegistro;
  forma_pago: FormaPagoRegistro;
  con_factura_electronica: boolean;
  cufe: string | null;
}

/** Lo que la contadora completa de un egreso de caja (libro propio; no toca la caja). */
export interface AnotacionEgresoPeticion {
  categoria: CategoriaGasto | null;
  id_tercero: number | null;
  nota: string | null;
}

export interface AnotacionEgreso extends AnotacionEgresoPeticion {
  id_movimiento: number;
}

/** Lo que el diálogo necesita para completar un egreso (sale de la fila de Gastos). */
export interface EgresoParaAnotar {
  id_movimiento: number;
  fecha: string;
  concepto: string;
  monto: number;
  categoria: CategoriaGasto | null;
  id_tercero: number | null;
  nota: string | null;
  /** Ya tiene documento soporte: el proveedor no se puede cambiar. */
  conDocumentoSoporte: boolean;
}

export const MEDIOS_REGISTRO: { codigo: MedioRegistro; texto: string }[] = [
  { codigo: '10', texto: 'Efectivo' },
  { codigo: '47', texto: 'Transferencia' },
  { codigo: '48', texto: 'Tarjeta de crédito' },
  { codigo: '49', texto: 'Tarjeta débito' },
  { codigo: 'ZZZ', texto: 'Otro' },
];

export const CATEGORIAS_GASTO: { codigo: CategoriaGasto; texto: string }[] = [
  { codigo: 'ARRIENDO', texto: 'Arriendo' },
  { codigo: 'NOMINA', texto: 'Nómina' },
  { codigo: 'SERVICIOS_PUBLICOS', texto: 'Servicios públicos' },
  { codigo: 'MANTENIMIENTO', texto: 'Mantenimiento' },
  { codigo: 'TRANSPORTE', texto: 'Transporte' },
  { codigo: 'ASEO_PAPELERIA', texto: 'Aseo y papelería' },
  { codigo: 'PUBLICIDAD', texto: 'Publicidad' },
  { codigo: 'HONORARIOS', texto: 'Honorarios' },
  { codigo: 'IMPUESTOS_TASAS', texto: 'Impuestos y tasas' },
  { codigo: 'BANCARIOS', texto: 'Gastos bancarios' },
  { codigo: 'OTROS', texto: 'Otros' },
];

/** El nombre llano de una categoría (si el servidor manda una nueva, se muestra tal cual). */
export function textoCategoria(codigo: string | null | undefined): string {
  if (!codigo) return '';
  // Documentos soporte sueltos que aún no dicen si son compra o gasto (Reportes los pone en gastos).
  if (codigo === 'DS_SIN_CLASIFICAR') return 'Doc. soporte sin clasificar';
  return CATEGORIAS_GASTO.find((c) => c.codigo === codigo)?.texto ?? codigo;
}

/** Algo ya anotado que se parece a lo que se va a registrar (aviso, no bloqueo). */
export interface PosibleDuplicado {
  /** `negocio`: lo anotó el restaurante en Compras y gastos; `portal`: el libro del portal. */
  origen: 'negocio' | 'portal';
  tipo: 'COMPRA' | 'GASTO';
  id: number;
  fecha: string;
  total: number;
  nombre: string | null;
  categoria: string | null;
  referencia: string | null;
  registrado_por_negocio: boolean;
}
