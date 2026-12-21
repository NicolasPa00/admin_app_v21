/**
 * Textos y cálculos que comparten las pestañas de Facturación: lo que significan los códigos del
 * RUT dichos para un dueño de negocio, el NIT con puntos, y cuántos días faltan para una fecha.
 * Nada de esto decide reglas fiscales: solo las explica.
 */

/**
 * Responsabilidades del RUT (casilla 53) más comunes, con su significado en palabras. Las de
 * letras (O-13, O-15, O-23, O-47, R-99-PN) son las que pide la factura electrónica; las de número
 * son las que trae el RUT impreso y la gente copia tal cual.
 */
const RESPONSABILIDADES: Record<string, string> = {
  'O-13': 'Gran contribuyente',
  'O-15': 'Autorretenedor',
  'O-23': 'Agente de retención de IVA',
  'O-47': 'Régimen Simple de Tributación (SIMPLE)',
  'R-99-PN':
    'No aplica – otros: no tiene ninguna de las responsabilidades especiales (gran contribuyente, autorretenedor, agente de retención ni régimen simple). Es lo habitual en quien no es responsable de IVA',
  '05': 'Impuesto de renta y complementarios (régimen ordinario)',
  '07': 'Retención en la fuente a título de renta',
  '09': 'Retención en la fuente en el impuesto sobre las ventas',
  '13': 'Gran contribuyente',
  '14': 'Informante de exógena',
  '15': 'Autorretenedor',
  '42': 'Obligado a llevar contabilidad',
  '47': 'Régimen Simple de Tributación (SIMPLE)',
  '48': 'Responsable del impuesto sobre las ventas (IVA)',
  '49': 'No responsable de IVA',
  '52': 'Facturador electrónico',
  '55': 'Informante de beneficiarios finales',
};

/** «R-99-PN» → su significado; un código que no está en la lista se dice como tal. */
export function describirResponsabilidad(codigo: string): string {
  const limpio = String(codigo ?? '')
    .trim()
    .toUpperCase();
  return (
    RESPONSABILIDADES[limpio] ??
    RESPONSABILIDADES[limpio.replace(/^0?(\d)$/, '0$1')] ??
    'Código del RUT sin descripción aquí: confírmalo con el contador'
  );
}

export const TEXTO_TRIBUTO: Record<string, string> = {
  '01': 'IVA',
  '04': 'Impoconsumo (8 %)',
  ZZ: 'Ninguno',
};

export const TEXTO_REGIMEN: Record<string, string> = {
  ORDINARIO: 'Ordinario',
  SIMPLE: 'Régimen Simple',
};

export const TEXTO_CONTRIBUYENTE: Record<string, string> = {
  GRAN_CONTRIBUYENTE: 'Gran contribuyente',
  DECLARANTE: 'Declarante de renta',
  NO_DECLARANTE: 'No declarante',
};

export const TEXTO_MODO: Record<string, string> = {
  NINGUNO: 'Apagada: no se transmite nada a la DIAN',
  POS: 'Tiquete POS electrónico, y factura de venta cuando el cliente la pida',
  COMPLETO: 'Completa: POS electrónico y factura de venta automática',
};

/** 900123456 → «900.123.456». Lo que no son solo dígitos se deja como llegó. */
export function conPuntos(numero: string | number | null | undefined): string {
  const s = String(numero ?? '').trim();
  return /^\d+$/.test(s) ? s.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : s;
}

/** Número con separador de miles colombiano. */
export function miles(n: number): string {
  return n.toLocaleString('es-CO');
}

/** La fecha de hoy en Bogotá como `YYYY-MM-DD` (la del navegador puede ser otra zona). */
export function hoyBogota(ahora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

/** Días desde hoy (Bogotá) hasta `fecha` (`YYYY-MM-DD…`); negativo si ya pasó; null sin fecha. */
export function diasHasta(fecha: string | null | undefined, ahora = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha ?? ''));
  if (!m) return null;
  const [a, b, c] = hoyBogota(ahora).split('-').map(Number);
  const destino = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.round((destino - Date.UTC(a, b - 1, c)) / 86_400_000);
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** `2030-01-19` → «19 ene 2030». */
export function fechaCorta(fecha: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha ?? ''));
  return m ? `${Number(m[3])} ${MESES[Number(m[2]) - 1]} ${m[1]}` : '';
}

/** «quedan 12 días», «vence hoy», «venció hace 3 días». */
export function textoDias(dias: number | null): string {
  if (dias === null) return '';
  if (dias === 0) return 'vence hoy';
  if (dias === 1) return 'queda 1 día';
  if (dias > 1) return `quedan ${miles(dias)} días`;
  return dias === -1 ? 'venció ayer' : `venció hace ${miles(-dias)} días`;
}
