import {
  Deducciones,
  Devengados,
  EstadoLiquidacion,
  EstadoDocumentoNomina,
  Totales,
  TipoHora,
} from './nomina.models';

/**
 * Lo puro de la pestaña Nómina (lo prueba nomina-utils.spec.ts). Los totales son un ESPEJO de
 * `app_core/nomina/liquidacionService.totales`: sirven para la vista previa del formulario; los
 * que valen son los que devuelve el servidor.
 */

export const r2 = (n: number): number => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const suma = <T>(l: T[] | undefined | null, f: (x: T) => unknown): number =>
  (l ?? []).reduce((s, x) => s + num(f(x)), 0);

/** Horas extra y recargos con el porcentaje (código) de la tabla 5.5.5 del anexo de nómina. */
export const HORAS: { tipo: TipoHora; texto: string; porcentaje: number }[] = [
  { tipo: 'HED', texto: 'Hora extra diurna', porcentaje: 25 },
  { tipo: 'HEN', texto: 'Hora extra nocturna', porcentaje: 75 },
  { tipo: 'HRN', texto: 'Recargo nocturno', porcentaje: 35 },
  { tipo: 'HEDDF', texto: 'Extra diurna dominical o festivo', porcentaje: 100 },
  { tipo: 'HRDDF', texto: 'Recargo diurno dominical o festivo', porcentaje: 75 },
  { tipo: 'HENDF', texto: 'Extra nocturna dominical o festivo', porcentaje: 150 },
  { tipo: 'HRNDF', texto: 'Recargo nocturno dominical o festivo', porcentaje: 110 },
];

export const TIPOS_DOCUMENTO: { codigo: string; texto: string }[] = [
  { codigo: '13', texto: 'Cédula de ciudadanía' },
  { codigo: '22', texto: 'Cédula de extranjería' },
  { codigo: '41', texto: 'Pasaporte' },
  { codigo: '47', texto: 'PEP' },
  { codigo: '12', texto: 'Tarjeta de identidad' },
  { codigo: '91', texto: 'NUIP' },
];

export const TIPOS_CONTRATO: { codigo: string; texto: string }[] = [
  { codigo: '1', texto: 'Término fijo' },
  { codigo: '2', texto: 'Término indefinido' },
  { codigo: '3', texto: 'Obra o labor' },
  { codigo: '4', texto: 'Aprendizaje' },
  { codigo: '5', texto: 'Prácticas o pasantías' },
];

/** Tabla 5.5.1 (PeriodoNomina): cada cuánto se le PAGA al trabajador. El reporte sigue siendo mensual. */
export const PERIODICIDADES: { codigo: string; texto: string }[] = [
  { codigo: '5', texto: 'Mensual' },
  { codigo: '4', texto: 'Quincenal' },
  { codigo: '3', texto: 'Catorcenal' },
  { codigo: '2', texto: 'Decenal' },
  { codigo: '1', texto: 'Semanal' },
  { codigo: '6', texto: 'Otro' },
];

export const MEDIOS_PAGO: { codigo: string; texto: string }[] = [
  { codigo: '10', texto: 'Efectivo' },
  { codigo: '42', texto: 'Consignación bancaria' },
  { codigo: '47', texto: 'Transferencia débito bancaria' },
  { codigo: '98', texto: 'Nequi, Daviplata u otra billetera' },
  { codigo: '20', texto: 'Cheque' },
];

export const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** Total devengado (incluye incapacidades y licencias pagadas). */
export function totalDevengados(d: Devengados): number {
  return r2(
    num(d.sueldo_trabajado) +
      num(d.auxilio_transporte) +
      num(d.viatico_s) +
      num(d.viatico_ns) +
      suma(d.horas_extra, (h) => h.pago) +
      suma(d.vacaciones_comunes, (v) => v.pago) +
      suma(d.vacaciones_compensadas, (v) => v.pago) +
      num(d.primas?.pago) +
      num(d.primas?.pago_ns) +
      num(d.cesantias?.pago) +
      num(d.cesantias?.pago_intereses) +
      suma(d.incapacidades, (i) => i.pago) +
      suma(d.licencias?.maternidad_paternidad, (l) => l.pago) +
      suma(d.licencias?.remuneradas, (l) => l.pago) +
      suma(d.bonificaciones, (b) => num(b.salarial) + num(b.no_salarial)) +
      suma(d.auxilios, (a) => num(a.salarial) + num(a.no_salarial)) +
      suma(d.otros_conceptos, (o) => num(o.salarial) + num(o.no_salarial)) +
      suma(d.comisiones, (v) => v),
  );
}

export function totalDeducciones(d: Deducciones): number {
  return r2(
    num(d.salud?.deduccion) +
      num(d.pension?.deduccion) +
      num(d.fondo_sp?.deduccion) +
      num(d.fondo_sp?.deduccion_sub) +
      num(d.retencion_fuente) +
      suma(d.libranzas, (l) => l.deduccion) +
      suma(d.anticipos, (v) => v) +
      suma(d.otras, (v) => v),
  );
}

export function totales(dev: Devengados, ded: Deducciones): Totales {
  const devengados = totalDevengados(dev);
  const deducciones = totalDeducciones(ded);
  return { devengados, deducciones, comprobante: r2(devengados - deducciones) };
}

/** Una liquidación nueva: 30 días con el sueldo del contrato. Los valores los pone quien liquida. */
export function liquidacionInicial(sueldo: number): {
  devengados: Devengados;
  deducciones: Deducciones;
} {
  return {
    devengados: { dias_trabajados: 30, sueldo_trabajado: r2(num(sueldo)), auxilio_transporte: 0 },
    deducciones: {
      salud: { porcentaje: 4, deduccion: 0 },
      pension: { porcentaje: 4, deduccion: 0 },
      retencion_fuente: 0,
    },
  };
}

/** «noviembre de 2026» desde «2026-11». */
export function etiquetaMes(periodo: string): string {
  const [a, m] = periodo.split('-').map(Number);
  return `${MESES[(m || 1) - 1]} de ${a}`;
}

/** Último día del mes de «2026-11» → «2026-11-30» (fecha de pago sugerida). */
export function finDeMes(periodo: string): string {
  const [a, m] = periodo.split('-').map(Number);
  const dia = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${a}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export type EstadoFila = { texto: string; clase: 'ok' | 'aviso' | 'error' | 'info' | 'anulado' };

/** Cómo se lee una fila de la liquidación: lo que dice su documento si ya salió. */
export function estadoFila(
  estado: EstadoLiquidacion | null,
  doc: EstadoDocumentoNomina | null,
): EstadoFila {
  if (!estado) return { texto: 'Sin liquidar', clase: 'info' };
  if (estado === 'ELIMINADA') return { texto: 'Eliminada ante la DIAN', clase: 'anulado' };
  if (estado === 'BORRADOR') return { texto: 'Borrador', clase: 'info' };
  switch (doc) {
    case 'ACEPTADO':
      return { texto: 'Aceptada por la DIAN', clase: 'ok' };
    case 'RECHAZADO':
      return { texto: 'Rechazada: corrígela', clase: 'error' };
    case 'ERROR':
      return { texto: 'Reintentando', clase: 'aviso' };
    default:
      return { texto: 'Transmitiendo', clase: 'aviso' };
  }
}

/** Nombre corto: «Ana Pérez». */
export function nombreCorto(e: {
  primer_nombre?: string | null;
  primer_apellido?: string | null;
}): string {
  return [e.primer_nombre, e.primer_apellido].filter(Boolean).join(' ');
}
