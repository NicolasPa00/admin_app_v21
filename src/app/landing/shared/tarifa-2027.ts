/**
 * La tarifa 2027 (`admin_ws/docs/precios-y-planes.md` §0): rige desde el 1 de enero de 2027.
 *
 * Hasta esa fecha las landings ya anuncian los precios nuevos, pero `/adquirir` cobra lo que dice
 * la base (la tarifa de 2026). Este módulo responde dos cosas para que `/adquirir` lo explique:
 * si todavía estamos antes del cambio (en hora de Bogotá) y cuánto valdrá desde enero el plan que
 * se está comprando. Las cifras NO se escriben aquí: salen de `facturacion.ts`, igual que en las
 * landings. El 1 de enero el aviso desaparece solo; después, este archivo se puede borrar.
 */
import { PRECIO_EMPRENDEDOR, TRAMOS_FE } from './facturacion';

/** El primer día de la tarifa nueva, como fecha de pared de Bogotá. */
export const TARIFA_2027_DESDE = '2027-01-01';

/** «2026-12-16»: el día de hoy en Bogotá, sin depender de la zona del navegador. */
export function hoyEnBogota(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

/** ¿Todavía rige la tarifa de 2026? */
export function antesDeTarifa2027(ahora: Date = new Date()): boolean {
  return hoyEnBogota(ahora) < TARIFA_2027_DESDE;
}

/**
 * Lo que valdrá AL MES desde el 1 de enero el plan de la base con ese código, o `null` si no
 * cambia de precio o no se conoce. Los paquetes de 5.500 documentos pasan a 10.000 ese día.
 */
export function precioMensual2027(codigo: string): number | null {
  if (codigo === 'BASICO') return PRECIO_EMPRENDEDOR;
  const alias: Record<string, string> = {
    EMPRENDEDOR_FE_5500: 'base',
    EMPRESARIAL_5500: 'asistente',
  };
  if (alias[codigo]) {
    const tramo = TRAMOS_FE.find((t) => t.tope === 10000);
    if (!tramo) return null;
    return alias[codigo] === 'base' ? tramo.base : tramo.asistente;
  }
  for (const t of TRAMOS_FE) {
    if (t.codigoBase === codigo) return t.base;
    if (t.codigoAsistente === codigo) return t.asistente;
  }
  return null;
}
