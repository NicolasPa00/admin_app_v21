/**
 * Pago mensual o anual, en un solo sitio (2026-11-22).
 *
 * «Paga el año y te regalamos 2 meses», en cualquier plan: el año cuesta **10 veces** el mensual.
 * Las tres landings (`/restaurantes`, `/reservas`, `/celulares`), la portada y `/adquirir` sacan
 * de aquí el precio del año, lo que equivale al mes y lo que se ahorra: nunca se escriben a mano
 * en una plantilla, porque una cifra copiada es la que se queda vieja cuando cambia la tarifa.
 *
 * Lo que se COBRA no sale de aquí: lo pone el backend (`cob_precio_plan` con `ciclo = 'anual'`).
 * Si algún día cambia la regla de los 2 meses, se cambia aquí y en la migración de precios.
 *
 * Lo que NO lleva los 2 meses gratis (y la landing lo dice en letra pequeña): el certificado
 * digital de la DIAN, que el negocio adquiere aparte, y los mensajes que cobra Meta desde el 1.001,
 * con los paquetes de mensajes extra.
 */

export type Ciclo = 'mensual' | 'anual';

/** Los meses que se pagan al elegir el año. */
export const MESES_PAGADOS_AL_ANIO = 10;

/** Los que regalamos: 12 − 10. */
export const MESES_GRATIS = 12 - MESES_PAGADOS_AL_ANIO;

/** Lo que cuesta el año entero de un plan que vale `mensual` al mes. */
export function precioAnual(mensual: number): number {
  return mensual * MESES_PAGADOS_AL_ANIO;
}

/** Lo que equivale al mes el pago anual, redondeado al peso: $279.990 → $23.333. */
export function equivalenteMensual(mensual: number): number {
  return Math.round(precioAnual(mensual) / 12);
}

/** Lo que se ahorra pagando el año frente a doce mensualidades: los 2 meses de regalo. */
export function ahorroAnual(mensual: number): number {
  return mensual * 12 - precioAnual(mensual);
}

/** El precio que se enseña en el ciclo elegido: el mensual tal cual o el del año entero. */
export function precioDelCiclo(mensual: number, ciclo: Ciclo): number {
  return ciclo === 'anual' ? precioAnual(mensual) : mensual;
}

/** «al mes» / «al año», para escribir detrás de la cifra. */
export function sufijoCiclo(ciclo: Ciclo): string {
  return ciclo === 'anual' ? 'al año' : 'al mes';
}

/**
 * El ciclo que trae la URL (`?ciclo=anual`). Cualquier otra cosa —nada, un error de dedo, un
 * enlace viejo— es mensual: es lo que se vendía antes y lo que el backend toma por defecto.
 */
export function cicloDesdeTexto(valor: string | null | undefined): Ciclo {
  return valor?.trim().toLowerCase() === 'anual' ? 'anual' : 'mensual';
}
