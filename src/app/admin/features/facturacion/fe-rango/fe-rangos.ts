import { FeRango, TipoRangoListado } from '../../../models/facturacion.models';
import { diasHasta, miles } from '../facturacion-textos';

/**
 * Los rangos de numeración dichos para una persona: cuánto se ha usado, cuánto queda y cuándo
 * vencen. Lo comparten la pestaña «Numeración» (factura y POS) y «Otros documentos» (documento
 * soporte y nómina), para que una tarjeta de rango se lea igual en las dos.
 */

/** Cada tipo de rango, dicho para una persona (tarjetas de numeración y avisos). */
export const NOMBRE_RANGO: Record<TipoRangoListado, string> = {
  FV: 'Factura de venta',
  NC: 'Nota crédito',
  ND: 'Nota débito',
  POS: 'Tiquete POS electrónico',
  NAP: 'Nota de ajuste al tiquete POS',
  DS: 'Documento soporte',
  NAS: 'Nota de ajuste al documento soporte',
  NI: 'Nómina electrónica',
  NA: 'Nota de ajuste de nómina',
};

export const PLURAL_RANGO: Record<TipoRangoListado, string> = {
  FV: 'las facturas',
  NC: 'las notas crédito',
  ND: 'las notas débito',
  POS: 'los tiquetes POS',
  NAP: 'las notas de ajuste al POS',
  DS: 'los documentos soporte',
  NAS: 'las notas de ajuste al documento soporte',
  NI: 'la nómina electrónica',
  NA: 'las notas de ajuste de nómina',
};

/**
 * Los tipos cuya numeración autoriza la DIAN con una resolución (y por eso vence). Las notas y la
 * nómina no: su prefijo y su rango los elige el negocio y no tienen fecha de vencimiento.
 */
export const CON_RESOLUCION = new Set<TipoRangoListado>(['FV', 'POS', 'DS']);

/** Un rango listo para pintarse: cuánto se ha usado, cuánto queda y cuándo vence. */
export interface RangoVista {
  rango: FeRango;
  nombre: string;
  /** `SETP990000000` – `SETP995000000`. */
  desdeTexto: string;
  hastaTexto: string;
  total: number | null;
  usados: number;
  quedan: number | null;
  /** 0–100, para la barra. */
  porcentaje: number;
  ultimo: string | null;
  proximo: string | null;
  conResolucion: boolean;
  vence: string | null;
  dias: number | null;
  /** `ok` · `pronto` (menos de 30 días o menos del 10 % del rango) · `vencido` / `agotado`. */
  alerta: 'ok' | 'pronto' | 'vencido' | 'agotado';
  faltaClave: boolean;
}

export function nombreRango(tipo: TipoRangoListado): string {
  return NOMBRE_RANGO[tipo] ?? tipo;
}

export function vistaDeRango(r: FeRango, ahora = new Date()): RangoVista {
  const num = (v: string | number | null | undefined) =>
    v === null || v === undefined || v === '' ? null : Number(v);
  const desde = num(r.rango_desde);
  const hasta = num(r.rango_hasta);
  const ultimo = num(r.consecutivo_actual);
  const prefijo = r.prefijo ?? '';
  const total = desde !== null && hasta !== null && hasta >= desde ? hasta - desde + 1 : null;
  const usados =
    total === null || ultimo === null || desde === null
      ? 0
      : Math.min(Math.max(ultimo - desde + 1, 0), total);
  const quedan = total === null ? null : total - usados;
  const conResolucion = CON_RESOLUCION.has(r.tipo_documento);
  const vence = r.vigencia_hasta ? String(r.vigencia_hasta).slice(0, 10) : null;
  const dias = diasHasta(vence, ahora);
  const vencido = r.vencida || (dias !== null && dias < 0);
  const agotado = quedan === 0;
  const pronto =
    (dias !== null && dias < 30) || (total !== null && quedan !== null && quedan / total < 0.1);
  const proximo =
    agotado || desde === null ? null : `${prefijo}${ultimo === null ? desde : ultimo + 1}`;
  return {
    rango: r,
    nombre: nombreRango(r.tipo_documento),
    desdeTexto: desde === null ? '—' : `${prefijo}${desde}`,
    hastaTexto: hasta === null ? '—' : `${prefijo}${hasta}`,
    total,
    usados,
    quedan,
    porcentaje: total ? Math.min(100, Math.round((usados / total) * 1000) / 10) : 0,
    ultimo: ultimo === null ? null : `${prefijo}${ultimo}`,
    proximo,
    conResolucion,
    vence,
    dias,
    alerta: vencido ? 'vencido' : agotado ? 'agotado' : pronto ? 'pronto' : 'ok',
    faltaClave: r.tipo_documento === 'FV' && !r.clave_tecnica,
  };
}

/** Los rangos de unos tipos, el que está en uso primero y luego en el orden de `tipos`. */
export function vistasDe(rangos: FeRango[], tipos: TipoRangoListado[]): RangoVista[] {
  return rangos
    .filter((r) => tipos.includes(r.tipo_documento))
    .map((r) => vistaDeRango(r))
    .sort(
      (a, b) =>
        Number(b.rango.en_uso) - Number(a.rango.en_uso) ||
        tipos.indexOf(a.rango.tipo_documento) - tipos.indexOf(b.rango.tipo_documento),
    );
}

/** El aviso de un rango, en una frase. */
export function textoAlerta(r: RangoVista): string {
  if (r.alerta === 'vencido') return 'Este rango venció: hay que registrar una resolución nueva.';
  if (r.alerta === 'agotado')
    return 'Se usaron todos los números: hay que registrar un rango nuevo.';
  if (r.alerta === 'pronto') {
    const porFecha = r.dias !== null && r.dias < 30;
    return porFecha
      ? `Vence en ${r.dias === 1 ? '1 día' : `${r.dias} días`}: conviene pedir la resolución nueva ya.`
      : `Quedan pocos números (${miles(r.quedan ?? 0)}): conviene registrar el siguiente rango.`;
  }
  return '';
}
