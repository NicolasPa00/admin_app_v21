/**
 * Iniciales para el cuadro de un negocio que no tiene logo: las dos primeras palabras con letra o
 * número, saltando artículos y conectores («El Callejero Fast Food» → «CF», «A&M Soluciones
 * Móviles» → «AS»). Con una sola palabra, sus dos primeras letras. Vacío si no hay nombre.
 */
const PALABRAS_VACIAS = new Set(['el', 'la', 'los', 'las', 'de', 'del', 'y', 'e', 'en', 'the']);

export function inicialesNegocio(nombre: string | null | undefined): string {
  const palabras = (nombre ?? '')
    .split(/[\s\-—–_/.,]+/)
    .map((p) => p.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);
  const utiles = palabras.filter((p) => !PALABRAS_VACIAS.has(p.toLocaleLowerCase('es')));
  const base = utiles.length > 0 ? utiles : palabras;
  if (base.length === 0) return '';
  const ini = base.length === 1 ? base[0].slice(0, 2) : base[0].charAt(0) + base[1].charAt(0);
  return ini.toLocaleUpperCase('es');
}
