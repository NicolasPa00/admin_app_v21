import { HttpErrorResponse } from '@angular/common/http';

import {
  AlertaEmpresa,
  CategoriaFactura,
  EstadoDocumentoFe,
  MedioTipo,
  NivelAlerta,
  Semaforo,
  SemaforoEfectivo,
  TipoDocumentoFe,
} from '../../models/contador.models';

/** Formato del periodo en la URL y en la API: `2026-11`. */
export const PERIODO_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const MESES = [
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

/** El mes en curso en Bogotá (la hora del negocio, no la del navegador). */
export function periodoActual(ahora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(ahora);
  const anio = partes.find((p) => p.type === 'year')?.value ?? String(ahora.getFullYear());
  const mes = partes.find((p) => p.type === 'month')?.value ?? '01';
  return `${anio}-${mes}`;
}

/** El periodo pedido si es válido; si no, el mes en curso. */
export function periodoValido(valor: string | null | undefined): string {
  return valor && PERIODO_RE.test(valor) ? valor : periodoActual();
}

/** 'AAAA-MM-DD' si es un día que existe; si no, null. */
export function diaValido(v: string | null | undefined): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v ? v : null;
}

/** El rango de días de la ficha: solo si están los dos extremos, existen y van en orden. */
export function rangoValido(
  desde: string | null | undefined,
  hasta: string | null | undefined,
): { desde: string; hasta: string } | null {
  const d = diaValido(desde);
  const h = diaValido(hasta);
  return d && h && d <= h ? { desde: d, hasta: h } : null;
}

/** «01-dic-2026». */
export function diaConAnio(dia: string): string {
  return `${diaCorto(dia)}-${dia.slice(0, 4)}`;
}

/** «del 01-dic-2026 al 15-dic-2026». */
export function etiquetaRango(rango: { desde: string; hasta: string }): string {
  return `del ${diaConAnio(rango.desde)} al ${diaConAnio(rango.hasta)}`;
}

/** «noviembre de 2026». */
export function etiquetaPeriodo(periodo: string): string {
  const [anio, mes] = periodo.split('-').map(Number);
  const nombre = MESES[(mes || 1) - 1] ?? periodo;
  return `${nombre} de ${anio}`;
}

/** «Noviembre 2026», para el selector. */
export function etiquetaCorta(periodo: string): string {
  const [anio, mes] = periodo.split('-').map(Number);
  const nombre = MESES[(mes || 1) - 1] ?? periodo;
  return `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${anio}`;
}

/**
 * Los periodos del selector: el actual y los 12 anteriores. Si en la URL viene uno más viejo,
 * se añade para que el selector no quede en blanco.
 */
export function periodosDisponibles(elegido?: string, cuantos = 13): string[] {
  const actual = periodoActual();
  let [anio, mes] = actual.split('-').map(Number);
  const lista: string[] = [];
  for (let i = 0; i < cuantos; i++) {
    lista.push(`${anio}-${String(mes).padStart(2, '0')}`);
    mes -= 1;
    if (mes === 0) {
      mes = 12;
      anio -= 1;
    }
  }
  if (elegido && PERIODO_RE.test(elegido) && !lista.includes(elegido)) {
    lista.push(elegido);
    lista.sort().reverse();
  }
  return lista;
}

const formatoPesos = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

/** El año de un periodo `AAAA-MM`; si no es válido, el del mes en curso. */
export function anioDe(periodo: string | null | undefined): number {
  const m = /^(\d{4})-/.exec(periodo ?? '');
  return m ? Number(m[1]) : Number(periodoActual().slice(0, 4));
}

/** Medio de pago de una compra o gasto: texto y tono del sello (siempre con palabra, no solo color). */
export const MEDIO_TIPO: Record<MedioTipo, { texto: string; clase: string }> = {
  EFECTIVO: { texto: 'Efectivo', clase: 'ct-pill--aviso' },
  BANCARIZADO: { texto: 'Bancarizado', clase: 'ct-pill--ok' },
  SIN_MEDIO: { texto: 'Sin medio', clase: '' },
};

/** Semáforo del informe de efectivo (el servidor dice AMARILLO, no AMBAR). */
export const SEMAFORO_EFECTIVO: Record<
  SemaforoEfectivo,
  { texto: string; icono: string; clase: string }
> = {
  ROJO: { texto: 'Requiere acción', icono: 'x-circle', clase: 'ct-pill--error' },
  AMARILLO: { texto: 'Revisar', icono: 'triangle-alert', clase: 'ct-pill--aviso' },
  VERDE: { texto: 'Dentro de los límites', icono: 'circle-check', clase: 'ct-pill--ok' },
};

/** Tono de una barra de proporción: lo que ya pasó del límite, o está cerca, no pasa en silencio. */
export function tonoProporcion(proporcion: number | null | undefined): 'ok' | 'aviso' | 'error' {
  const p = Number(proporcion) || 0;
  return p >= 1 ? 'error' : p >= 0.8 ? 'aviso' : 'ok';
}

/** `$ 1.234.567`. Un `null` se pinta como raya. */
export function dinero(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return '—';
  return formatoPesos.format(Number(valor));
}

/** `12,5 %` — un decimal, con coma. `valor` ya viene en porcentaje (45 = 45 %). */
export function porcentaje(valor: number | null | undefined): string {
  const n = Number(valor) || 0;
  return `${n.toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;
}

/** `1.234`. */
export function numero(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return '—';
  return Number(valor).toLocaleString('es-CO');
}

const ZONA_NEGOCIO = 'America/Bogota';

const formatoParedBogota = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_NEGOCIO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * ¿El texto trae hora CON zona (`Z` o `±hh:mm`)? Entonces es un instante y hay que pasarlo a
 * Bogotá. Exige la hora delante: `2026-11-01` termina en `-01` y no es una zona.
 */
const CON_ZONA = /\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:Z|[+-]\d{2}(?::?\d{2})?)$/i;
const PARED = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/;

/**
 * La fecha y hora de PARED de Bogotá de un valor del servidor, como `{ dia: 'AAAA-MM-DD',
 * hora: 'HH:MM' | null }`.
 *
 * El backend guarda hora de pared de Bogotá, pero al responder serializa el `Date` como ISO en
 * UTC (`2026-12-01T04:30:00.000Z` es el 30-nov a las 23:30 en Bogotá). Leer los dígitos de ese
 * texto corría la hora 5 h (y el día, de noche): por eso un instante con zona se formatea en
 * America/Bogota, nunca con la zona del navegador ni con los dígitos UTC. Un `AAAA-MM-DD` suelto
 * (columna `date`) o un texto sin zona ya es hora de pared y se respeta tal cual.
 */
export function paredBogota(
  valor: string | Date | null | undefined,
): { dia: string; hora: string | null } | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const texto = valor instanceof Date ? null : String(valor).trim();
  if (texto !== null && !CON_ZONA.test(texto)) {
    const m = PARED.exec(texto);
    return m ? { dia: m[1], hora: m[2] ?? null } : null;
  }
  const fecha = valor instanceof Date ? valor : new Date(texto as string);
  if (Number.isNaN(fecha.getTime())) return null;
  const p = Object.fromEntries(
    formatoParedBogota.formatToParts(fecha).map((x) => [x.type, x.value]),
  ) as Record<string, string>;
  return { dia: `${p['year']}-${p['month']}-${p['day']}`, hora: `${p['hour']}:${p['minute']}` };
}

/** «01-nov» a partir de `2026-11-01` (o de un instante, en el día de Bogotá). */
export function diaCorto(dia: string | Date | null | undefined): string {
  const pared = paredBogota(dia);
  if (!pared) return '—';
  const [, mes, d] = pared.dia.split('-').map(Number);
  const nombre = MESES[(mes || 1) - 1]?.slice(0, 3) ?? '';
  return `${String(d).padStart(2, '0')}-${nombre}`;
}

/** «30-nov 23:30» a partir de una fecha con hora del servidor, siempre en hora de Bogotá. */
export function fechaHora(valor: string | Date | null | undefined): string {
  const pared = paredBogota(valor);
  if (!pared) return '—';
  const fecha = diaCorto(pared.dia);
  return pared.hora ? `${fecha} ${pared.hora}` : fecha;
}

// ── Semáforo y alertas: siempre texto + ícono, nunca solo color ──

export const SEMAFORO: Record<Semaforo, { texto: string; icono: string }> = {
  ROJO: { texto: 'Requiere acción', icono: 'x-circle' },
  AMBAR: { texto: 'Para revisar', icono: 'triangle-alert' },
  VERDE: { texto: 'Al día', icono: 'circle-check' },
};

export const NIVEL_ALERTA: Record<NivelAlerta, { icono: string; etiqueta: string }> = {
  ROJO: { icono: 'x-circle', etiqueta: 'Urgente' },
  AMBAR: { icono: 'triangle-alert', etiqueta: 'Revisar' },
  INFO: { icono: 'info', etiqueta: 'Informativo' },
};

export const TIPO_DOCUMENTO: Record<TipoDocumentoFe, string> = {
  FV: 'Factura de venta',
  POS: 'Tiquete POS',
  NC: 'Nota crédito',
  ND: 'Nota débito',
  NAP: 'Nota de ajuste POS',
};

/** Etiqueta y tono de cada estado. CONTINGENCIA tiene tono propio: no es lo mismo que ACEPTADO. */
export const ESTADO_DOCUMENTO: Record<
  EstadoDocumentoFe,
  {
    texto: string;
    tono: 'ok' | 'contingencia' | 'aviso' | 'error' | 'neutro' | 'anulado';
    icono: string;
  }
> = {
  ACEPTADO: { texto: 'Aceptado', tono: 'ok', icono: 'circle-check' },
  CONTINGENCIA: { texto: 'Contingencia', tono: 'contingencia', icono: 'clock' },
  PENDIENTE_DATOS: { texto: 'Faltan datos', tono: 'aviso', icono: 'triangle-alert' },
  EN_COLA: { texto: 'En cola', tono: 'neutro', icono: 'clock' },
  ENVIANDO: { texto: 'Enviando', tono: 'neutro', icono: 'send' },
  RECHAZADO: { texto: 'Rechazado', tono: 'error', icono: 'x-circle' },
  ERROR: { texto: 'Error', tono: 'error', icono: 'x-circle' },
  ANULADO: { texto: 'Anulado', tono: 'anulado', icono: 'ban' },
};

/** Orden de los filtros por estado en Documentos. */
export const ORDEN_ESTADOS: EstadoDocumentoFe[] = [
  'ACEPTADO',
  'CONTINGENCIA',
  'RECHAZADO',
  'ERROR',
  'PENDIENTE_DATOS',
  'EN_COLA',
  'ENVIANDO',
  'ANULADO',
];

const REGIMENES: Record<string, string> = {
  ORDINARIO: 'Régimen ordinario',
  SIMPLE: 'Régimen simple',
  NO_RESPONSABLE: 'No responsable',
};

/** «Régimen ordinario», o el texto tal cual si el servidor manda otro. */
export function etiquetaRegimen(regimen: string | null | undefined): string | null {
  if (!regimen) return null;
  return REGIMENES[regimen.toUpperCase()] ?? regimen;
}

/** «Activa (Producción)», «Activa (Pruebas)», etc. */
export function etiquetaFe(
  estado: string | null | undefined,
  ambiente: string | null | undefined,
): string {
  const e = (estado ?? '').toUpperCase();
  const textoEstado =
    e === 'ACTIVO' ? 'Activa' : e ? e.charAt(0) + e.slice(1).toLowerCase() : 'Configurada';
  const a = (ambiente ?? '').toUpperCase();
  const textoAmbiente =
    a === 'PRODUCCION' ? 'Producción' : a === 'PRUEBAS' || a === 'HABILITACION' ? 'Pruebas' : '';
  return textoAmbiente ? `${textoEstado} (${textoAmbiente})` : textoEstado;
}

/** El mensaje que mandó el servidor, o uno legible según el código o el estado. */
export function mensajeDeError(err: unknown, porDefecto: string): string {
  if (err instanceof HttpErrorResponse) {
    const cuerpo = err.error as { message?: string; code?: string } | null;
    if (cuerpo && typeof cuerpo === 'object') {
      if (cuerpo.code === 'CONTADOR_SIN_ACCESO') {
        return 'No tienes acceso a esta empresa. Pídele al dueño del negocio que te dé acceso como contador.';
      }
      if (cuerpo.message) return cuerpo.message;
    }
    if (err.status === 0)
      return 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.';
    if (err.status === 403) return 'No tienes acceso a esta información.';
    if (err.status === 404) return 'No se encontró lo que buscabas.';
  }
  return porDefecto;
}

/**
 * El mensaje de error de una descarga: con `responseType: 'blob'` el cuerpo JSON del error llega
 * como Blob, así que hay que leerlo antes de saber qué dijo el servidor.
 */
export async function mensajeDeErrorDescarga(err: unknown, porDefecto: string): Promise<string> {
  if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
    try {
      const texto = await err.error.text();
      const cuerpo = JSON.parse(texto) as { message?: string; code?: string };
      if (cuerpo.code === 'FE_REPORTE_MUY_GRANDE') {
        return cuerpo.message || 'El reporte es demasiado grande para un solo archivo.';
      }
      if (cuerpo.message) return cuerpo.message;
    } catch {
      // Cuerpo no legible: se usa el mensaje por defecto.
    }
  }
  return mensajeDeError(err, porDefecto);
}

/** Primero lo urgente: rojo, ámbar, informativo. */
export function ordenarAlertas(alertas: AlertaEmpresa[] | null | undefined): AlertaEmpresa[] {
  const peso = (a: AlertaEmpresa) => (a.nivel === 'ROJO' ? 0 : a.nivel === 'AMBAR' ? 1 : 2);
  return [...(alertas ?? [])].sort((a, b) => peso(a) - peso(b));
}

/**
 * «Ventas sin documento» por lo que se decidió de la factura al cobrar (seguro de las facturas
 * pedidas, 2026-12-09). El orden es el de los botoncitos.
 */
export const CATEGORIAS_FACTURA: CategoriaFactura[] = ['PEDIDA', 'SIN_FACTURA', 'SIN_DATO'];
export const CATEGORIA_FACTURA: Record<CategoriaFactura, { texto: string; corto: string }> = {
  PEDIDA: { texto: 'Se pidió y no se creó', corto: 'Se pidió' },
  SIN_FACTURA: { texto: 'Se cobró sin factura', corto: 'Sin factura' },
  SIN_DATO: { texto: 'Sin dato', corto: 'Sin dato' },
};

/** La categoría de la URL (`?factura=PEDIDA`), o null si no es una válida. */
export function categoriaValida(v: string | null | undefined): CategoriaFactura | null {
  return v && (CATEGORIAS_FACTURA as string[]).includes(v) ? (v as CategoriaFactura) : null;
}

/** Cómo se pinta la factura de una venta sin documento: texto y piel del sello. */
export function selloFactura(v: { categoria?: CategoriaFactura; pedida_sin_documento?: boolean }): {
  texto: string;
  tono: 'error' | 'aviso' | 'neutro' | 'mudo';
} {
  switch (v.categoria) {
    case 'PEDIDA':
      return v.pedida_sin_documento
        ? { texto: CATEGORIA_FACTURA.PEDIDA.texto, tono: 'error' }
        : { texto: 'Se pidió', tono: 'aviso' };
    case 'SIN_FACTURA':
      return { texto: CATEGORIA_FACTURA.SIN_FACTURA.texto, tono: 'neutro' };
    default:
      return { texto: CATEGORIA_FACTURA.SIN_DATO.texto, tono: 'mudo' };
  }
}
