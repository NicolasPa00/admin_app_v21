/**
 * Contratos de la contabilidad nativa · C0 (ADR-036), tal como los devuelve el backend en
 * `/admin/contador/empresas/:id_negocio/contabilidad/…` (`app_core/contabilidad/*.js`).
 *
 * Los montos viajan como TEXTO con dos decimales («1234.50», con «-» si es negativo): en el
 * navegador se suman en centavos enteros (`BigInt`, ver `contabilidad-utils.ts`), nunca con Number.
 */

export type Naturaleza = 'D' | 'C';
export type EstadoActivo = 'A' | 'I';
export type EstadoComprobante = 'BORRADOR' | 'CONTABILIZADO' | 'ANULADO';
/** Monto como texto «1234.50». */
export type Monto = string;

export interface Cuenta {
  id_cuenta: number;
  codigo: string;
  nombre: string;
  naturaleza: Naturaleza;
  /** 1 clase · 2 grupo · 3 cuenta · 4 subcuenta · 5 auxiliar. */
  nivel: number;
  id_padre: number | null;
  /** Hoja del árbol: solo estas reciben movimientos. */
  es_movimiento: boolean;
  exige_tercero: boolean;
  exige_centro_costo: boolean;
  estado: EstadoActivo;
  tiene_movimientos?: boolean;
}

export interface CuentaPeticion {
  codigo?: string;
  nombre?: string;
  naturaleza?: Naturaleza;
  exige_tercero?: boolean;
  exige_centro_costo?: boolean;
  estado?: EstadoActivo;
}

export interface ResultadoEliminarCuenta {
  id_cuenta: number;
  accion: 'ELIMINADA' | 'INACTIVADA';
  codigo: string;
}

export interface ResultadoSembrar {
  cuentas: number;
  tipos_comprobante: string[];
}

export interface ArchivoPuc {
  archivo_base64: string;
  nombre_archivo?: string;
}

export interface FilaImportacion {
  fila: number;
  codigo: string;
  mensaje: string;
}

export interface VistaPreviaPuc {
  resumen: {
    filas: number;
    crear: number;
    actualizar_nombre: number;
    sin_cambio: number;
    errores: number;
    avisos: number;
  };
  crear: {
    fila: number;
    codigo: string;
    nombre: string;
    naturaleza: Naturaleza;
    nivel: number | null;
    codigo_padre: string | null;
  }[];
  actualizar: {
    fila: number;
    id_cuenta: number;
    codigo: string;
    nombre_actual: string;
    nombre: string;
  }[];
  errores: FilaImportacion[];
  avisos: FilaImportacion[];
}

export interface ResultadoImportar {
  resumen: VistaPreviaPuc['resumen'];
  avisos: FilaImportacion[];
}

export type TipoDocumentoTercero =
  | '11'
  | '12'
  | '13'
  | '21'
  | '22'
  | '31'
  | '41'
  | '42'
  | '47'
  | '48'
  | '50'
  | '91';

export interface TerceroContable {
  id_tercero: number;
  tipo_documento: TipoDocumentoTercero;
  numero_documento: string;
  dv: string | null;
  tipo_persona: '1' | '2' | null;
  nombre: string;
  direccion: string | null;
  municipio_dane: string | null;
  telefono: string | null;
  correo: string | null;
  id_tercero_fiscal: number | null;
  id_persona_negocio: number | null;
  estado: EstadoActivo;
}

export interface TerceroContablePeticion {
  tipo_documento?: TipoDocumentoTercero;
  numero_documento?: string;
  tipo_persona?: '1' | '2';
  nombre?: string;
  direccion?: string | null;
  municipio_dane?: string | null;
  telefono?: string | null;
  correo?: string | null;
  estado?: EstadoActivo;
}

export interface CentroCosto {
  id_centro_costo: number;
  codigo: string;
  nombre: string;
  estado: EstadoActivo;
}

export interface CentroCostoPeticion {
  codigo?: string;
  nombre?: string;
  estado?: EstadoActivo;
}

export interface TipoComprobante {
  id_tipo_comprobante: number;
  codigo: string;
  nombre: string;
  consecutivo: number;
  estado: EstadoActivo;
}

export interface LineaComprobante {
  id_movimiento: number;
  orden: number;
  id_cuenta: number;
  cuenta_codigo: string;
  cuenta_nombre: string;
  id_tercero: number | null;
  tercero_documento: string | null;
  tercero_nombre: string | null;
  id_centro_costo: number | null;
  centro_codigo: string | null;
  centro_nombre: string | null;
  debito: Monto;
  credito: Monto;
  base: Monto | null;
  detalle: string | null;
}

export interface EncabezadoComprobante {
  id_comprobante: number;
  id_tipo_comprobante: number;
  tipo?: string;
  tipo_nombre?: string;
  numero: number | null;
  fecha: string;
  descripcion: string | null;
  estado: EstadoComprobante;
  origen_tipo: string | null;
  origen_id: string | null;
  creado_por: number | null;
  creado_modo: string | null;
  creado_en: string | null;
  contabilizado_por: number | null;
  contabilizado_en: string | null;
  anulado_por: number | null;
  anulado_en: string | null;
  anulado_motivo: string | null;
}

export interface Comprobante extends EncabezadoComprobante {
  lineas: LineaComprobante[];
  totales: { debitos: Monto; creditos: Monto; diferencia: Monto; cuadra: boolean };
}

export interface ComprobanteEnLista extends EncabezadoComprobante {
  lineas: number;
  debitos: Monto;
  creditos: Monto;
}

export interface ListaComprobantes {
  total: number;
  pagina: number;
  por_pagina: number;
  items: ComprobanteEnLista[];
}

export interface FiltrosComprobantes {
  desde?: string | null;
  hasta?: string | null;
  id_tipo_comprobante?: number | null;
  estado?: EstadoComprobante | null;
  pagina?: number;
  por_pagina?: number;
}

export interface LineaPeticion {
  id_cuenta: number;
  debito: Monto;
  credito: Monto;
  id_tercero?: number | null;
  id_centro_costo?: number | null;
  detalle?: string | null;
}

export interface ComprobantePeticion {
  id_tipo_comprobante: number;
  fecha: string;
  descripcion?: string | null;
  lineas: LineaPeticion[];
}

// ── Reportes ─────────────────────────────────────────────

export interface FilaBalance {
  id_cuenta: number;
  codigo: string;
  nombre: string;
  naturaleza: Naturaleza;
  nivel: number;
  es_movimiento: boolean;
  saldo_anterior: Monto;
  debitos: Monto;
  creditos: Monto;
  saldo_final: Monto;
}

export interface BalancePrueba {
  desde: string;
  hasta: string;
  nivel: number;
  filas: FilaBalance[];
  totales: {
    debitos: Monto;
    creditos: Monto;
    diferencia: Monto;
    saldo_anterior_neto: Monto;
    saldo_final_neto: Monto;
    cuadra: boolean;
  };
}

export interface LineaDiario {
  orden: number;
  cuenta_codigo: string;
  cuenta_nombre: string;
  tercero_documento: string | null;
  tercero_nombre: string | null;
  centro_codigo: string | null;
  debito: Monto;
  credito: Monto;
  detalle: string | null;
}

export interface LibroDiario {
  desde: string;
  hasta: string;
  total_comprobantes: number;
  pagina: number;
  por_pagina: number | null;
  comprobantes: {
    id_comprobante: number;
    fecha: string;
    tipo: string;
    numero: number;
    descripcion: string | null;
    lineas: LineaDiario[];
    debitos: Monto;
    creditos: Monto;
  }[];
  totales: { debitos: Monto; creditos: Monto; lineas: number };
}

export interface MovimientoAuxiliar {
  id_comprobante: number;
  fecha: string;
  tipo: string;
  numero: number;
  descripcion: string | null;
  detalle: string | null;
  tercero_documento: string | null;
  tercero_nombre: string | null;
  centro_codigo: string | null;
  debito: Monto;
  credito: Monto;
  saldo: Monto;
}

export interface CuentaAuxiliar {
  id_cuenta: number;
  codigo: string;
  nombre: string;
  naturaleza: Naturaleza;
  saldo_anterior: Monto;
  debitos: Monto;
  creditos: Monto;
  saldo_final: Monto;
  movimientos: MovimientoAuxiliar[];
}

export interface Auxiliar {
  desde: string;
  hasta: string;
  cuenta: { id_cuenta: number; codigo: string; nombre: string; naturaleza: Naturaleza } | null;
  tercero: { id_tercero: number; numero_documento: string; nombre: string } | null;
  cuentas: CuentaAuxiliar[];
  totales: {
    naturaleza: Naturaleza;
    saldo_anterior: Monto;
    debitos: Monto;
    creditos: Monto;
    saldo_final: Monto;
  };
}

export interface RangoFechas {
  desde: string;
  hasta: string;
}

// ── C1 · Llegar desde otro programa (terceros, saldos iniciales, plantillas) ──

export type NombrePlantilla = 'puc.xlsx' | 'terceros.xlsx' | 'saldos-iniciales.xlsx';

/** Error de una fila de los importadores de C1 (`documento` en terceros, `cuenta` en saldos). */
export interface FilaConError {
  fila: number;
  mensaje: string;
  documento?: string;
  cuenta?: string;
}

/** Un tercero tal como lo validó el servidor (lo que se va a crear o a dejar). */
export interface TerceroImportado {
  fila: number;
  tipo_documento: TipoDocumentoTercero;
  numero_documento: string;
  dv: string | null;
  nombre: string;
  correo: string | null;
  telefono: string | null;
  direccion: string | null;
  municipio_dane: string | null;
}

export interface VistaPreviaTerceros {
  /** Campo → encabezado del archivo que se reconoció para él. */
  columnas: Record<string, string>;
  resumen: {
    filas: number;
    crear: number;
    actualizar: number;
    sin_cambio: number;
    errores: number;
  };
  crear: TerceroImportado[];
  actualizar: (TerceroImportado & {
    id_tercero: number;
    cambios: string[];
    nombre_actual: string;
  })[];
  errores: FilaConError[];
}

export interface ResultadoImportarTerceros {
  resumen: VistaPreviaTerceros['resumen'];
}

export interface ArchivoSaldos extends ArchivoPuc {
  fecha_corte: string;
  descripcion?: string;
}

export interface LineaSaldo {
  filas: number[];
  cuenta_codigo: string;
  cuenta_nombre: string;
  naturaleza: Naturaleza;
  tercero_documento: string | null;
  tercero_nombre: string | null;
  tercero_nuevo: boolean;
  centro_codigo: string | null;
  debito: Monto;
  credito: Monto;
}

export interface AvisoSaldos {
  /** null = aviso del archivo entero, no de una fila. */
  fila: number | null;
  mensaje: string;
}

export interface TotalesSaldos {
  debitos: Monto;
  creditos: Monto;
  diferencia: Monto;
  cuadra: boolean;
}

export interface VistaPreviaSaldos {
  fecha_corte: string;
  columnas: Record<string, string>;
  /** El archivo trae columna «Saldo» (manda sobre débito/crédito). */
  usa_saldo: boolean;
  resumen: {
    filas: number;
    lineas: number;
    terceros_nuevos: number;
    errores: number;
    avisos: number;
  };
  totales: TotalesSaldos;
  /** Las primeras 500 líneas del comprobante; `lineas_truncadas` dice si hay más. */
  lineas: LineaSaldo[];
  lineas_truncadas: boolean;
  terceros_nuevos: {
    tipo_documento: TipoDocumentoTercero;
    numero_documento: string;
    dv: string | null;
    nombre: string;
  }[];
  aperturas_contabilizadas: { id_comprobante: number; numero: number; fecha: string }[];
  errores: FilaConError[];
  avisos: AvisoSaldos[];
}

export interface ResultadoSaldos {
  id_comprobante: number;
  fecha_corte: string;
  resumen: VistaPreviaSaldos['resumen'];
  totales: TotalesSaldos;
  avisos: AvisoSaldos[];
}
