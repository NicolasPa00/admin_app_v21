/**
 * «/atajo» suelto en la caja (C-06, auditoría del 2026-12-04, traído de catalogo_app el
 * 2026-12-21): «/hols» le llegaba tal cual al cliente. Si lo escrito es SOLO una barra y una
 * palabra, nunca se manda: o es una respuesta rápida, o se avisa.
 */
export function atajoEscrito(texto: string): string | null {
  const m = /^\/(\S*)$/.exec(String(texto ?? '').trim());
  return m ? m[1] : null;
}

/** La respuesta rápida cuyo atajo es exactamente `atajo` (sin la barra, sin mayúsculas), o `null`. */
export function respuestaDelAtajo<T extends { atajo: string }>(
  atajo: string,
  respuestas: T[],
): T | null {
  const buscado = atajo.toLowerCase();
  return respuestas.find((r) => r.atajo.replace(/^\/+/, '').toLowerCase() === buscado) ?? null;
}
