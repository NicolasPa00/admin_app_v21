import { errorDeEmision } from '../emitir/emision.service';
import {
  Cuenta,
  EstadoComprobante,
  LineaComprobante,
  Monto,
  Naturaleza,
  RangoFechas,
  TipoDocumentoTercero,
} from './contabilidad.models';

/*
 * Lógica pura de la contabilidad (C0): dinero en centavos, cuadre del comprobante, fechas y
 * errores. Sin Angular, para probarla con Vitest sin montar nada.
 */

// ── Dinero en centavos enteros ───────────────────────────
// 0,10 + 0,20 tiene que dar 0,30 exacto: nada de Number con decimales. Lo que llega del servidor
// («1234.50») y lo que escribe la contadora («1.234,5») se pasa a centavos (BigInt) y se suma ahí.

const MONTO_SERVIDOR = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;
/** numeric(18,2) del servidor: 16 dígitos enteros. */
const MAXIMO = 10n ** 18n - 1n;

/** «1234.5» | «-10.00» del servidor → centavos. Vacío o ilegible → 0n. */
export function aCentavos(valor: Monto | null | undefined): bigint {
  if (valor === null || valor === undefined) return 0n;
  const m = MONTO_SERVIDOR.exec(String(valor).trim());
  if (!m) return 0n;
  const c = BigInt(m[2]) * 100n + BigInt((m[3] ?? '').padEnd(2, '0'));
  return m[1] && c !== 0n ? -c : c;
}

/** centavos → «1234.50» (el formato que pide el servidor). */
export function aTexto(centavos: bigint): Monto {
  const negativo = centavos < 0n;
  const abs = negativo ? -centavos : centavos;
  return `${negativo ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
}

/**
 * Lo que escribe la contadora → centavos, o `null` si no se entiende. Vacío = 0n.
 *
 * Convención colombiana: punto de miles y coma decimal («1.234.567,50»). Sin coma, un único punto
 * seguido de 1 o 2 dígitos al final se lee como decimal («1234.5»); si no, los puntos son de miles
 * («1.234»). Se ignoran «$» y espacios. Más de dos decimales o letras → `null`.
 */
export function leerMonto(entrada: string | null | undefined): bigint | null {
  let s = String(entrada ?? '')
    .replace(/[$\s]/g, '')
    .trim();
  if (!s) return 0n;
  let entero: string;
  let decimales = '';
  if (s.includes(',')) {
    const partes = s.split(',');
    if (partes.length !== 2) return null;
    entero = partes[0].replace(/\./g, '');
    decimales = partes[1];
  } else {
    const puntos = s.split('.');
    if (puntos.length === 2 && /^\d{1,2}$/.test(puntos[1])) {
      entero = puntos[0];
      decimales = puntos[1];
    } else {
      if (puntos.length > 1 && !puntos.slice(1).every((p) => /^\d{3}$/.test(p))) return null;
      entero = s.replace(/\./g, '');
    }
  }
  s = entero;
  if (!/^\d+$/.test(s || '0') || !/^\d{0,2}$/.test(decimales)) return null;
  const c = BigInt(s || '0') * 100n + BigInt(decimales.padEnd(2, '0') || '0');
  return c > MAXIMO ? null : c;
}

const miles = (n: bigint): string => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** centavos o «1234.50» → «1.234,50» (con «-» si es negativo). */
export function formatoMonto(valor: bigint | Monto | null | undefined): string {
  const c = typeof valor === 'bigint' ? valor : aCentavos(valor);
  const negativo = c < 0n;
  const abs = negativo ? -c : c;
  return `${negativo ? '-' : ''}${miles(abs / 100n)},${String(abs % 100n).padStart(2, '0')}`;
}

/** Igual que `formatoMonto`, pero un cero se pinta vacío (columnas de débito y crédito). */
export function montoOVacio(valor: Monto | null | undefined): string {
  return aCentavos(valor) === 0n ? '' : formatoMonto(valor);
}

// ── Líneas y cuadre del comprobante ──────────────────────

/** Una línea tal como está en el formulario (los montos, como los escribió la contadora). */
export interface LineaFormulario {
  clave: number;
  id_cuenta: number | null;
  id_tercero: number | null;
  id_centro_costo: number | null;
  detalle: string;
  debito: string;
  credito: string;
}

export interface Totales {
  debitos: bigint;
  creditos: bigint;
  /** débitos − créditos. */
  diferencia: bigint;
  /** Débitos = créditos, más de cero y al menos dos líneas con valor. */
  cuadra: boolean;
  lineasConValor: number;
}

/** Suma en centavos; lo que no se entiende cuenta como cero (y lo señala `problemasDeLinea`). */
export function totalesDe(lineas: Pick<LineaFormulario, 'debito' | 'credito'>[]): Totales {
  let debitos = 0n;
  let creditos = 0n;
  let lineasConValor = 0;
  for (const l of lineas) {
    const d = leerMonto(l.debito) ?? 0n;
    const c = leerMonto(l.credito) ?? 0n;
    debitos += d;
    creditos += c;
    if (d > 0n || c > 0n) lineasConValor += 1;
  }
  return {
    debitos,
    creditos,
    diferencia: debitos - creditos,
    cuadra: debitos === creditos && debitos > 0n && lineasConValor >= 2,
    lineasConValor,
  };
}

/** ¿La línea está en blanco del todo? (las que están en blanco no se mandan). */
export function lineaVacia(l: LineaFormulario): boolean {
  return (
    !l.id_cuenta &&
    !l.id_tercero &&
    !l.id_centro_costo &&
    !l.detalle.trim() &&
    !l.debito.trim() &&
    !l.credito.trim()
  );
}

/** Lo que le falta a una línea, en palabras. Una línea vacía no tiene problemas. */
export function problemasDeLinea(l: LineaFormulario, cuenta: Cuenta | null | undefined): string[] {
  if (lineaVacia(l)) return [];
  const p: string[] = [];
  if (!l.id_cuenta) p.push('Elige la cuenta.');
  else if (cuenta && (!cuenta.es_movimiento || cuenta.estado !== 'A')) {
    p.push('La cuenta no recibe movimientos (no es auxiliar o está inactiva).');
  }
  const d = leerMonto(l.debito);
  const c = leerMonto(l.credito);
  if (d === null) p.push('El débito no es un valor válido (máximo dos decimales).');
  if (c === null) p.push('El crédito no es un valor válido (máximo dos decimales).');
  if (d !== null && c !== null) {
    if (d > 0n && c > 0n) p.push('Escribe el valor en el débito o en el crédito, no en los dos.');
    if (d === 0n && c === 0n) p.push('Escribe el valor en el débito o en el crédito.');
  }
  if (cuenta?.exige_tercero && !l.id_tercero) p.push('Esta cuenta pide el tercero.');
  if (cuenta?.exige_centro_costo && !l.id_centro_costo) {
    p.push('Esta cuenta pide el centro de costo.');
  }
  return p;
}

let siguienteClave = 1;
export function lineaNueva(): LineaFormulario {
  return {
    clave: siguienteClave++,
    id_cuenta: null,
    id_tercero: null,
    id_centro_costo: null,
    detalle: '',
    debito: '',
    credito: '',
  };
}

/** Una línea guardada → la del formulario (montos con formato de pantalla, cero vacío). */
export function lineaDesdeServidor(l: LineaComprobante): LineaFormulario {
  return {
    clave: siguienteClave++,
    id_cuenta: l.id_cuenta,
    id_tercero: l.id_tercero,
    id_centro_costo: l.id_centro_costo,
    detalle: l.detalle ?? '',
    debito: montoOVacio(l.debito),
    credito: montoOVacio(l.credito),
  };
}

// ── Fechas (hora de Bogotá) ──────────────────────────────

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «AAAA-MM-DD» de hoy en Bogotá. */
export function hoyBogota(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

/** Primer y último día del periodo «2026-11». */
export function rangoDelPeriodo(periodo: string): RangoFechas {
  const [anio, mes] = periodo.split('-').map(Number);
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const mm = String(mes).padStart(2, '0');
  return { desde: `${anio}-${mm}-01`, hasta: `${anio}-${mm}-${String(ultimo).padStart(2, '0')}` };
}

export function esDia(valor: string | null | undefined): valor is string {
  if (!valor || !DIA.test(valor)) return false;
  const d = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor;
}

/** «04-dic-2026». */
export function fechaContable(dia: string | null | undefined): string {
  if (!dia) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dia);
  if (!m) return dia;
  return `${m[3]}-${MESES[Number(m[2]) - 1] ?? m[2]}-${m[1]}`;
}

// ── Etiquetas ────────────────────────────────────────────

export const NIVEL: Record<number, string> = {
  1: 'Clase',
  2: 'Grupo',
  3: 'Cuenta',
  4: 'Subcuenta',
  5: 'Auxiliar',
};

export const NATURALEZA: Record<Naturaleza, string> = { D: 'Débito', C: 'Crédito' };

export const ESTADO_COMPROBANTE: Record<
  EstadoComprobante,
  { texto: string; tono: 'neutro' | 'ok' | 'anulado'; icono: string }
> = {
  BORRADOR: { texto: 'Borrador', tono: 'neutro', icono: 'pencil' },
  CONTABILIZADO: { texto: 'Contabilizado', tono: 'ok', icono: 'circle-check' },
  ANULADO: { texto: 'Anulado', tono: 'anulado', icono: 'ban' },
};

export const TIPOS_DOCUMENTO: { codigo: TipoDocumentoTercero; texto: string }[] = [
  { codigo: '31', texto: 'NIT' },
  { codigo: '13', texto: 'Cédula de ciudadanía' },
  { codigo: '22', texto: 'Cédula de extranjería' },
  { codigo: '12', texto: 'Tarjeta de identidad' },
  { codigo: '11', texto: 'Registro civil' },
  { codigo: '41', texto: 'Pasaporte' },
  { codigo: '47', texto: 'Permiso especial de permanencia' },
  { codigo: '48', texto: 'Permiso por protección temporal' },
  { codigo: '42', texto: 'Documento de identificación extranjero' },
  { codigo: '50', texto: 'NIT de otro país' },
  { codigo: '21', texto: 'Tarjeta de extranjería' },
  { codigo: '91', texto: 'NUIP' },
];

/** Nivel que corresponde a un código: 1, 2, 4, 6 u 8–20 dígitos. `null` si no es válido. */
export function nivelDeCodigo(codigo: string): number | null {
  if (!/^\d+$/.test(codigo)) return null;
  const n = codigo.length;
  if (n === 1) return 1;
  if (n === 2) return 2;
  if (n === 4) return 3;
  if (n === 6) return 4;
  if (n >= 8 && n <= 20) return 5;
  return null;
}

/** Cuántos dígitos lleva una hija de una cuenta de este nivel (la de nivel 5 alarga 2). */
export function largoDeHija(codigoPadre: string): number {
  const n = codigoPadre.length;
  if (n === 1) return 2;
  if (n === 2) return 4;
  if (n === 4) return 6;
  if (n === 6) return 8;
  return n + 2;
}

// ── Errores del servidor ─────────────────────────────────

export interface ErrorContable {
  code: string | null;
  message: string;
  data?: unknown;
}

/** Códigos cuyo mensaje del servidor es genérico: se dicen mejor aquí. */
const MENSAJES: Record<string, string> = {
  CONTA_DESCUADRADO:
    'El comprobante no cuadra: la suma de los débitos tiene que ser igual a la de los créditos.',
  CONTA_MOVIMIENTOS_INSUFICIENTES: 'Un comprobante contabilizado lleva al menos dos líneas.',
  CONTA_COMPROBANTE_INMUTABLE:
    'Este comprobante ya está contabilizado o anulado y no se puede cambiar. Si tiene un error, anúlalo y haz uno nuevo.',
  CONTA_PERIODO_CERRADO:
    'El mes de esa fecha está cerrado: no se puede contabilizar ni anular con esa fecha.',
  CONTA_NO_INSTALADA:
    'La contabilidad todavía no está activa en este servidor. Avísale al soporte de EscalApp.',
  CONTADOR_EMISION_SOPORTE:
    'El soporte de EscalApp solo puede consultar la contabilidad. Para registrar, entra impersonando al administrador del negocio.',
};

/** El error del servidor en palabras de la contadora, con su código y sus datos (errores por fila). */
export function errorDeContabilidad(err: unknown, porDefecto: string): ErrorContable {
  const base = errorDeEmision(err, porDefecto);
  const code = base.code ?? null;
  const message = (code && MENSAJES[code]) || base.message;
  return { code, message, data: base.data ?? undefined };
}

// ── Archivos ─────────────────────────────────────────────

/** El servidor acepta hasta 2.100.000 caracteres en base64: ~1,5 MB de archivo. */
export const MAXIMO_ARCHIVO_BYTES = 1_500_000;

/** Bytes → base64, en trozos para no reventar la pila con archivos grandes. */
export function bytesABase64(bytes: Uint8Array): string {
  let binario = '';
  const trozo = 0x8000;
  for (let i = 0; i < bytes.length; i += trozo) {
    binario += String.fromCharCode(...bytes.subarray(i, i + trozo));
  }
  return btoa(binario);
}

export async function archivoABase64(archivo: Blob): Promise<string> {
  return bytesABase64(new Uint8Array(await archivo.arrayBuffer()));
}

/**
 * ¿Se puede mandar este archivo a un importador? Devuelve el problema en palabras de la contadora,
 * o null. `que` completa el consejo del tamaño («las columnas que no son …»).
 */
export function problemaDeArchivo(f: { name: string; size: number }, que: string): string | null {
  if (!/\.(xlsx|csv|txt)$/i.test(f.name)) {
    return /\.xls$/i.test(f.name)
      ? 'El formato .xls antiguo no se puede leer: ábrelo en Excel y guárdalo como .xlsx o CSV.'
      : 'Elige un archivo de Excel (.xlsx) o CSV.';
  }
  if (f.size === 0) return 'El archivo está vacío.';
  if (f.size > MAXIMO_ARCHIVO_BYTES) {
    return `El archivo pasa de 1,5 MB. Quita las columnas que no son ${que}.`;
  }
  return null;
}

// ── Saldos iniciales (C1) ────────────────────────────────

/** Cómo quedan débitos y créditos del archivo: cuadra, o cuánto y de qué lado sobra. */
export interface CuadreSaldos {
  cuadra: boolean;
  /** Valor absoluto de la diferencia, ya formateado («1.234,50»). */
  diferencia: string;
  /** El lado que pesa más, o null si cuadra. */
  sobra: 'débitos' | 'créditos' | null;
}

export function cuadreDeSaldos(t: { debitos: Monto; creditos: Monto }): CuadreSaldos {
  const d = aCentavos(t.debitos) - aCentavos(t.creditos);
  return {
    cuadra: d === 0n,
    diferencia: formatoMonto(d < 0n ? -d : d),
    sobra: d === 0n ? null : d > 0n ? 'débitos' : 'créditos',
  };
}

/** «Filas 3 y 9» / «Fila 3» para una línea que reúne varias filas del archivo. */
export function textoFilas(filas: number[]): string {
  if (filas.length <= 1) return `Fila ${filas[0] ?? ''}`.trim();
  return `Filas ${filas.slice(0, -1).join(', ')} y ${filas[filas.length - 1]}`;
}

/** Último día del mes anterior a `hoy` (AAAA-MM-DD): la fecha de corte que casi siempre se usa. */
export function corteSugerido(hoy: string): string {
  const [y, m] = hoy.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 0));
  return d.toISOString().slice(0, 10);
}

/** Nombre legible de los campos que cambian al reimportar un tercero. */
export const CAMPO_TERCERO: Record<string, string> = {
  dv: 'DV',
  nombre: 'nombre',
  correo: 'correo',
  telefono: 'teléfono',
  direccion: 'dirección',
  municipio_dane: 'municipio',
};
