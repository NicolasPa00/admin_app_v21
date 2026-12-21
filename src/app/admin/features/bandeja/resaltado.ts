/**
 * Resaltar lo buscado en la Bandeja (2026-11-20, pedido de Azgamer: «play 5»).
 *
 * La búsqueda la hace el servidor (`admin_ws/app_admin_api/services/bandejaBusqueda.js`) y
 * devuelve las palabras YA normalizadas: minúsculas, sin tildes, sin espacios ni signos, y con
 * «playstation»/«play» escritos «ps». Aquí se hace el camino inverso: encontrar en el texto
 * original qué trozo corresponde a cada palabra, aunque tenga tildes, espacios o la marca escrita
 * entera («PlayStation 5» para «ps5»), y envolverlo en `<mark>`.
 *
 * Funciones puras: sin Angular, para poder probarlas sueltas.
 */

/** Las formas de una marca que el servidor escribe con su alias. Igual que `ALIAS` del backend. */
const FORMAS_ALIAS: Record<string, string[]> = { ps: ['ps', 'play', 'playstation'] };
const MAX_ALIAS_POR_PALABRA = 2;

/** La letra sin tilde y en minúscula, o '' si no es letra ni número. */
function letra(ch: string): string {
  return ch
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Las formas escritas que pudo tener una palabra normalizada («ps5» → ps5, play5, playstation5). */
export function variantes(palabra: string): string[] {
  let formas = [palabra];
  for (const [alias, todas] of Object.entries(FORMAS_ALIAS)) {
    formas = formas.flatMap((f) => {
      const partes = f.split(alias);
      // Sin el alias, o con demasiadas apariciones (las combinaciones crecen 3^n): tal cual.
      if (partes.length === 1 || partes.length - 1 > MAX_ALIAS_POR_PALABRA) return [f];
      let combinadas = [partes[0]];
      for (let i = 1; i < partes.length; i++) {
        combinadas = combinadas.flatMap((c) => todas.map((t) => c + t + partes[i]));
      }
      return combinadas;
    });
  }
  // Las largas primero: «playstation5» antes que «ps5».
  return [...new Set(formas)].sort((a, b) => b.length - a.length);
}

/**
 * Los tramos [inicio, fin) del texto que coinciden con alguna palabra. `unidades` es el texto
 * partido en trozos indivisibles (un carácter, o una entidad HTML como `&amp;`) con su letra.
 */
function tramos(
  unidades: { crudo: string; letra: string }[],
  palabras: string[],
): [number, number][] {
  let compacto = '';
  const origen: number[] = [];
  unidades.forEach((u, i) => {
    for (const l of u.letra) {
      compacto += l;
      origen.push(i);
    }
  });
  const encontrados: [number, number][] = [];
  for (const p of palabras) {
    for (const v of variantes(p)) {
      if (!v) continue;
      let desde = 0;
      for (;;) {
        const k = compacto.indexOf(v, desde);
        if (k < 0) break;
        encontrados.push([origen[k], origen[k + v.length - 1] + 1]);
        desde = k + v.length;
      }
    }
  }
  // Ordenados y fundidos: dos coincidencias pegadas o solapadas son un solo <mark>.
  encontrados.sort((a, b) => a[0] - b[0]);
  const fundidos: [number, number][] = [];
  for (const t of encontrados) {
    const ultimo = fundidos[fundidos.length - 1];
    if (ultimo && t[0] <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], t[1]);
    else fundidos.push([...t]);
  }
  return fundidos;
}

function envolver(unidades: { crudo: string }[], partes: [number, number][]): string {
  let salida = '';
  let i = 0;
  for (const [a, b] of partes) {
    salida += unidades
      .slice(i, a)
      .map((u) => u.crudo)
      .join('');
    salida += `<mark class="bdj__marca">${unidades
      .slice(a, b)
      .map((u) => u.crudo)
      .join('')}</mark>`;
    i = b;
  }
  return (
    salida +
    unidades
      .slice(i)
      .map((u) => u.crudo)
      .join('')
  );
}

const ENTIDADES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/**
 * Resalta las palabras dentro de un HTML ya seguro (el de `formatoWhatsapp`): solo toca el texto,
 * nunca las etiquetas, y una entidad (`&amp;`) es un solo carácter que no se parte.
 */
export function resaltarHtml(html: string, palabras: readonly string[] | null | undefined): string {
  if (!palabras?.length || !html) return html;
  return html
    .split(/(<[^>]*>)/)
    .map((trozo) => {
      if (trozo.startsWith('<')) return trozo;
      const unidades = (trozo.match(/&[#a-z0-9]+;|[\s\S]/giu) ?? []).map((crudo) => ({
        crudo,
        letra:
          crudo.length > 1 && crudo.startsWith('&') ? letra(ENTIDADES[crudo] ?? '') : letra(crudo),
      }));
      const partes = tramos(unidades, [...palabras]);
      return partes.length ? envolver(unidades, partes) : trozo;
    })
    .join('');
}

function escapar(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * El trozo del mensaje alrededor de la primera coincidencia, escapado y con lo buscado en `<mark>`.
 * Para la fila de la lista: «…tienen la PlayStation 5 slim?».
 */
export function fragmentoResaltado(
  texto: string,
  palabras: readonly string[],
  margen = 40,
): string {
  const plano = texto.replace(/\s+/g, ' ').trim();
  const unidades = [...plano].map((crudo) => ({ crudo, letra: letra(crudo) }));
  const partes = tramos(unidades, [...palabras]);
  const inicio = partes.length ? Math.max(0, partes[0][0] - margen) : 0;
  const fin = Math.min(unidades.length, (partes.length ? partes[0][1] : 0) + margen * 2);
  const recorte = unidades.slice(inicio, fin).map((u) => ({ crudo: escapar(u.crudo) }));
  const relativas = partes
    .filter(([a, b]) => a >= inicio && b <= fin)
    .map(([a, b]) => [a - inicio, b - inicio] as [number, number]);
  return `${inicio > 0 ? '…' : ''}${envolver(recorte, relativas)}${fin < unidades.length ? '…' : ''}`;
}
