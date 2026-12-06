/**
 * Lógica pura de «Pagos verificados»: sin Angular, para probarla sola.
 *
 * Aquí viven las tres cosas que una persona tiene que entender sin leer código: por qué un aviso
 * del banco NO se aceptó (el `motivo`), si el correo llega lo bastante rápido para un tótem con
 * fila (la latencia), y qué se puede escribir como cuenta (últimos 4 dígitos).
 */
import { AvisoPago, EstadoAviso, LatenciaBuzon } from '../../models/pagos-verificados.models';

// ── Motivos ─────────────────────────────────────────────────────────────────

/**
 * Cada `motivo` del backend en lenguaje llano. La lista sale del contrato
 * (`totem-pagos-api.md`, al final) y de las reglas de `app_core/pagos/verificacion/ingesta.js`.
 */
export const MOTIVOS: Readonly<Record<string, string>> = Object.freeze({
  DKIM_INVALIDO: 'El correo no trae la firma del banco: puede ser falso.',
  FIRMA_NO_ACEPTADA:
    'Trae una firma, pero no es válida del banco (otro dominio o un correo alterado).',
  DKIM_ERROR: 'No se pudo comprobar la firma del banco (falló la consulta). Se revisa a mano.',
  SIN_NEGOCIO: 'Llegó a una dirección que no es de ningún negocio: revisar el reenvío.',
  NEGOCIO_AMBIGUO: 'El correo del dueño está en más de un negocio: no se sabe de cuál es.',
  DESTINATARIO_NO_AUTORIZADO:
    'El banco lo mandó a un correo que no está en la lista del dueño. Agrégalo si es suyo.',
  REENVIO_NO_AUTORIZADO:
    'Lo reenvió un correo que no es el registrado del dueño (o no salió de su servidor de correo).',
  CUENTA_NO_AUTORIZADA:
    'La plata entró a una cuenta que no está registrada (revisa los últimos 4 dígitos).',
  TITULAR_NO_AUTORIZADO:
    'El saludo de Nequi trae un nombre que no está en «Titulares». Cópialo tal cual.',
  // Celular lector de notificaciones (vía C, Nu).
  PAQUETE_NO_AUTORIZADO: 'El celular mandó una notificación de una app que no es la del banco.',
  NO_ES_ABONO: 'Notificación del banco que no es plata recibida (o un formato nuevo del banco).',
  FECHA_FUTURA: 'La notificación trae una hora futura: el reloj del celular está mal puesto.',
  SIN_FECHA: 'La notificación no trae la hora.',
  SIN_DESTINO: 'El aviso no dice a qué cuenta entró la plata: no se puede confirmar.',
  SIN_LEER: 'Es del banco, pero no se entendió el texto (formato nuevo del banco).',
  AVISO_VIEJO: 'El aviso es de hace más de un día: no confirma un pago de hoy.',
  CODIGO_REENVIO: 'Es el código de confirmación de Gmail, no un pago.',
  CORREO_DE_GOOGLE: 'Es un correo de Google (no un pago): se guarda solo para diagnóstico.',
  VARIOS_COBROS: 'Coincide con más de un cobro por el mismo monto: lo decide una persona.',
  PAGO_TARDIO: 'Llegó cuando el cobro ya había vencido: hay que revisarlo en caja.',
  COBRO_CANCELADO: 'El pago llegó para un cobro que el cliente o la caja ya habían cancelado.',
});

/** El motivo en palabras. `null` = el aviso pasó todas las reglas. */
export function motivoEnPalabras(motivo: string | null | undefined): string {
  if (!motivo) return 'Bien: firma del banco y destino del negocio.';
  return MOTIVOS[motivo] ?? `Motivo sin traducir (${motivo}).`;
}

/** Los motivos que no son un pago (avisos informativos, no rechazos). */
export function esInformativo(motivo: string | null | undefined): boolean {
  return motivo === 'CODIGO_REENVIO' || motivo === 'CORREO_DE_GOOGLE';
}

// ── Estado del aviso ────────────────────────────────────────────────────────

export const ESTADOS_AVISO: Readonly<Record<EstadoAviso, string>> = Object.freeze({
  LIBRE: 'Sin cobro',
  CONCILIADO: 'Concilió un cobro',
  DESCARTADO: 'Descartado',
  REVISAR: 'Por revisar',
});

export function estadoEnPalabras(estado: string | null | undefined): string {
  if (!estado) return '—';
  return ESTADOS_AVISO[estado as EstadoAviso] ?? estado;
}

// ── Latencia ────────────────────────────────────────────────────────────────

/** Por encima de esto, un cliente parado frente al tótem ya está esperando demasiado. */
export const UMBRAL_TOTEM_SEG = 30;
/** Con menos avisos que estos, la cifra se da pero se avisa que es poca muestra. */
export const MUESTRA_MINIMA = 5;

export type NivelLatencia = 'sin-datos' | 'apto' | 'no-apto';

export interface LecturaLatencia {
  nivel: NivelLatencia;
  titulo: string;
  texto: string;
}

/**
 * Qué quiere decir la latencia de los últimos 7 días. Se juzga por el p90 y no por la mediana:
 * con fila, lo que estorba es el cliente al que el aviso le tarda, no el promedio.
 */
export function interpretarLatencia(lat: LatenciaBuzon | null | undefined): LecturaLatencia {
  if (!lat || !lat.avisos || lat.p90_seg == null) {
    return {
      nivel: 'sin-datos',
      titulo: 'Sin datos todavía',
      texto:
        'Aún no hay avisos auténticos en los últimos 7 días. Haz una transferencia de prueba ' +
        '(por ejemplo $1.000) y mira cuánto tarda en aparecer.',
    };
  }
  const poca =
    lat.avisos < MUESTRA_MINIMA
      ? ` Ojo: son solo ${lat.avisos} aviso${lat.avisos === 1 ? '' : 's'}, la cifra puede cambiar.`
      : '';
  if (lat.p90_seg < UMBRAL_TOTEM_SEG) {
    return {
      nivel: 'apto',
      titulo: 'Apto para el tótem con fila',
      texto:
        `9 de cada 10 avisos llegan en menos de ${formatearSegundos(lat.p90_seg)}: el cliente ` +
        `ve su pago confirmado sin estorbar la fila.${poca}`,
    };
  }
  const mediana =
    lat.p50_seg != null && lat.p50_seg < UMBRAL_TOTEM_SEG
      ? ' La mayoría llega rápido, pero 1 de cada 10 tarda más.'
      : '';
  return {
    nivel: 'no-apto',
    titulo: 'No apto para el tótem con fila',
    texto:
      `El 10 % más lento tarda ${formatearSegundos(lat.p90_seg)} o más (el límite es ` +
      `${UMBRAL_TOTEM_SEG} s).${mediana} Sirve para confirmar pagos en caja, no para que el ` +
      `cliente espere frente a la pantalla.${poca}`,
  };
}

/** 12 → «12 s»; 95 → «1 min 35 s»; 120 → «2 min». */
export function formatearSegundos(seg: number | string | null | undefined): string {
  if (seg == null || seg === '') return '—';
  const n = Math.round(Number(seg));
  if (!Number.isFinite(n)) return '—';
  if (n < 60) return `${n} s`;
  if (n < 3600) {
    const m = Math.floor(n / 60);
    const s = n % 60;
    return s ? `${m} min ${s} s` : `${m} min`;
  }
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

// ── Validación de los campos del buzón ──────────────────────────────────────

export interface Validacion {
  ok: boolean;
  /** El valor ya limpio, listo para la lista. */
  valor: string;
  error: string | null;
}

/**
 * Una cuenta se guarda por sus últimos 4 dígitos. Se aceptan adornos («•••• 1234», «*1234»),
 * pero si quedan más o menos de 4 cifras es que pegaron el número entero o lo cortaron.
 */
export function validarCuenta(texto: string): Validacion {
  const digitos = String(texto ?? '').replace(/\D/g, '');
  if (!digitos) return { ok: false, valor: '', error: 'Escribe los últimos 4 dígitos.' };
  if (digitos.length !== 4) {
    return {
      ok: false,
      valor: digitos,
      error:
        digitos.length > 4
          ? `Solo los últimos 4 dígitos (serían ${digitos.slice(-4)}).`
          : 'Faltan dígitos: son exactamente 4.',
    };
  }
  return { ok: true, valor: digitos, error: null };
}

/** El mismo criterio del backend (`limpiarCorreos`). */
export function validarCorreo(texto: string): Validacion {
  const c = String(texto ?? '')
    .trim()
    .toLowerCase();
  if (!c) return { ok: false, valor: '', error: 'Escribe un correo.' };
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(c)) {
    return { ok: false, valor: c, error: `«${c}» no es un correo válido.` };
  }
  return { ok: true, valor: c, error: null };
}

/** El titular se compara con el saludo de Nequi: se respeta la escritura, solo se quitan espacios. */
export function validarTitular(texto: string): Validacion {
  const t = String(texto ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length < 3) return { ok: false, valor: t, error: 'Escribe el nombre como sale en Nequi.' };
  if (t.length > 120) return { ok: false, valor: t, error: 'Máximo 120 caracteres.' };
  return { ok: true, valor: t, error: null };
}

/** Añade sin repetir (las cuentas y los correos se comparan sin mayúsculas). */
export function agregarSinRepetir(lista: readonly string[], valor: string, max: number): string[] {
  if (lista.some((v) => v.toLowerCase() === valor.toLowerCase())) return [...lista];
  if (lista.length >= max) return [...lista];
  return [...lista, valor];
}

// ── Avisos ──────────────────────────────────────────────────────────────────

export type FiltroAvisos = 'todos' | 'autenticos' | 'rechazados';

export function filtrarAvisos(avisos: readonly AvisoPago[], filtro: FiltroAvisos): AvisoPago[] {
  if (filtro === 'autenticos') return avisos.filter((a) => a.autentico);
  if (filtro === 'rechazados') return avisos.filter((a) => !a.autentico);
  return [...avisos];
}

/** Monto del aviso (Postgres `numeric` llega como texto). */
export function montoNumero(monto: number | string | null | undefined): number | null {
  if (monto == null || monto === '') return null;
  const n = Number(monto);
  return Number.isFinite(n) ? n : null;
}

/** «$35.000» en pesos colombianos, sin decimales y sin espacio tras el signo (como en toda la consola). */
export function dinero(valor: number | string | null | undefined): string {
  const n = montoNumero(valor);
  if (n == null) return '—';
  const cifra = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(
    Math.abs(Math.round(n)),
  );
  return (n < 0 ? '-' : '') + '$' + cifra;
}

/** Fecha y hora en Bogotá, con segundos (la latencia se mide en segundos). */
export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(d);
}
