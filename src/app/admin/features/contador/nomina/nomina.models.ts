/**
 * Nómina electrónica del Portal del contador (ADR-034 Enmienda 1, diseño §5). Espejo de los
 * contratos de `/admin/contador/empresas/:id/nomina/...` (backend `app_core/nomina/`).
 *
 * «Transmisión de la nómina que usted liquida»: EscalApp no calcula porcentajes de ley; quien
 * liquida escribe cada valor y el servidor solo valida y suma.
 */

export type EstadoHabilitacion = 'APAGADO' | 'EN_PRUEBAS' | 'ACTIVO' | 'SUSPENDIDO';

export interface EstadoNomina {
  habilitada: boolean;
  estado: EstadoHabilitacion;
  ambiente: 'PRUEBAS' | 'PRODUCCION';
  proveedor_listo: boolean;
  numeracion: { prefijo: string; desde: number; hasta: number; usados: number } | null;
  rotulo: string;
}

export interface Empleado {
  id_empleado: number;
  tipo_documento: string;
  numero_documento: string;
  primer_apellido: string;
  segundo_apellido: string | null;
  primer_nombre: string;
  otros_nombres: string | null;
  tipo_trabajador: string;
  subtipo_trabajador: string;
  alto_riesgo_pension: boolean;
  salario_integral: boolean;
  tipo_contrato: string;
  /** Tabla 5.5.1: cada cuánto se le paga ('5' mensual por defecto). */
  periodicidad_pago?: string;
  sueldo: number;
  fecha_ingreso: string;
  fecha_retiro: string | null;
  motivo_retiro: string | null;
  municipio_dane: string;
  direccion: string;
  codigo_trabajador: string | null;
  metodo_pago: string;
  banco: string | null;
  tipo_cuenta: string | null;
  /** Siempre enmascarada («****1234»): la cuenta nunca viaja en claro. */
  cuenta_enmascarada: string | null;
  correo: string | null;
  estado: 'A' | 'I';
}

/** Lo que se manda al crear o editar. `numero_cuenta` solo viaja si se escribe una nueva. */
export interface EmpleadoPeticion {
  tipo_documento?: string;
  numero_documento?: string;
  primer_apellido?: string;
  segundo_apellido?: string | null;
  primer_nombre?: string;
  otros_nombres?: string | null;
  tipo_trabajador?: string;
  subtipo_trabajador?: string;
  alto_riesgo_pension?: boolean;
  salario_integral?: boolean;
  tipo_contrato?: string;
  periodicidad_pago?: string;
  sueldo?: number;
  fecha_ingreso?: string;
  municipio_dane?: string;
  direccion?: string;
  codigo_trabajador?: string | null;
  metodo_pago?: string;
  banco?: string | null;
  tipo_cuenta?: string | null;
  numero_cuenta?: string | null;
  correo?: string | null;
}

export type TipoHora = 'HED' | 'HEN' | 'HRN' | 'HEDDF' | 'HRDDF' | 'HENDF' | 'HRNDF';

export interface Devengados {
  dias_trabajados: number;
  sueldo_trabajado: number;
  auxilio_transporte?: number;
  viatico_s?: number;
  viatico_ns?: number;
  horas_extra?: { tipo: TipoHora; cantidad: number; pago: number }[];
  vacaciones_comunes?: {
    fecha_inicio?: string | null;
    fecha_fin?: string | null;
    cantidad: number;
    pago: number;
  }[];
  vacaciones_compensadas?: { cantidad: number; pago: number }[];
  primas?: { cantidad: number; pago: number; pago_ns?: number } | null;
  cesantias?: { pago: number; porcentaje: number; pago_intereses: number } | null;
  incapacidades?: {
    fecha_inicio?: string | null;
    fecha_fin?: string | null;
    cantidad: number;
    tipo: '1' | '2' | '3';
    pago: number;
  }[];
  licencias?: {
    maternidad_paternidad?: {
      fecha_inicio?: string | null;
      fecha_fin?: string | null;
      cantidad: number;
      pago: number;
    }[];
    remuneradas?: {
      fecha_inicio?: string | null;
      fecha_fin?: string | null;
      cantidad: number;
      pago: number;
    }[];
    no_remuneradas?: {
      fecha_inicio?: string | null;
      fecha_fin?: string | null;
      cantidad: number;
    }[];
  };
  bonificaciones?: { salarial?: number; no_salarial?: number }[];
  auxilios?: { salarial?: number; no_salarial?: number }[];
  otros_conceptos?: { descripcion: string; salarial?: number; no_salarial?: number }[];
  comisiones?: number[];
  /** Solo en listados: lo que suman incapacidades y licencias, sin sus datos (salud). */
  ausencias_pagadas?: number;
}

export interface Deducciones {
  salud: { porcentaje: number; deduccion: number };
  pension: { porcentaje: number; deduccion: number };
  fondo_sp?: {
    porcentaje: number;
    deduccion: number;
    porcentaje_sub?: number;
    deduccion_sub?: number;
  } | null;
  retencion_fuente?: number;
  libranzas?: { descripcion: string; deduccion: number }[];
  anticipos?: number[];
  otras?: number[];
}

export interface Totales {
  devengados: number;
  deducciones: number;
  comprobante: number;
}

export type EstadoLiquidacion = 'BORRADOR' | 'TRANSMITIDA' | 'ELIMINADA';
export type EstadoDocumentoNomina =
  | 'EN_COLA'
  | 'ENVIANDO'
  | 'ACEPTADO'
  | 'RECHAZADO'
  | 'ERROR'
  | 'CONTINGENCIA'
  | 'ANULADO'
  | 'PENDIENTE_DATOS';

export interface LiquidacionFila {
  id_liquidacion: number;
  id_empleado: number;
  estado: EstadoLiquidacion;
  devengados: Devengados;
  deducciones: Deducciones;
  total_devengados: number;
  total_deducciones: number;
  total_comprobante: number;
  id_documento: string | null;
  numero: string | null;
  estado_documento: EstadoDocumentoNomina | null;
  ultimo_error: string | null;
  ambiente: 'PRUEBAS' | 'PRODUCCION' | null;
  ajustes: number;
  tipo_documento: string;
  numero_documento: string;
  primer_nombre: string;
  primer_apellido: string;
  estado_empleado: 'A' | 'I';
}

export interface Periodo {
  id_periodo: number;
  anio: number;
  mes: number;
  fecha_pago: string;
  estado: 'ABIERTO' | 'TRANSMITIDO';
  transmitido_en: string | null;
}

export interface PeriodoNomina {
  habilitada: boolean;
  periodo: Periodo | null;
  liquidaciones: LiquidacionFila[];
  totales?: { devengados: number; deducciones: number; neto: number };
}

export interface DetalleLiquidacion {
  habilitada: boolean;
  empleado?: Empleado;
  liquidacion: (LiquidacionFila & { devengados: Devengados; deducciones: Deducciones }) | null;
}

export interface LiquidacionPeticion {
  devengados: Devengados;
  deducciones: Deducciones;
}

export interface ResumenNomina {
  id_documento: string;
  tipo: 'NI' | 'NA';
  numero: string | null;
  estado: EstadoDocumentoNomina;
  total: number;
  ambiente: 'PRUEBAS' | 'PRODUCCION';
  emitido_modo: 'LIGADO' | 'PROPIO' | 'ADMIN' | null;
  creado_en: string;
  concepto_nota: string | null;
  ultimo_error: string | null;
}

export interface AjustePeticion {
  tipo: 'REEMPLAZAR' | 'ELIMINAR';
  motivo: string;
  devengados?: Devengados;
  deducciones?: Deducciones;
}
