/**
 * Lógica pura del diario de un celular (Cobros 1.2.1): sin Angular, para probarla sola.
 *
 * Lo que dice cada evento (título, detalle, nivel) lo traduce el backend —un solo diccionario—;
 * aquí solo se formatea la hora y se elige el color.
 */
import { NivelEventoDiario } from '../../models/pagos-verificados.models';

export type TonoEvento = 'ok' | 'info' | 'aviso' | 'error';

/** Ventanas que se pueden mirar, en horas. */
export const HORAS_DIARIO: readonly { horas: number; etiqueta: string }[] = Object.freeze([
  { horas: 24, etiqueta: '24 h' },
  { horas: 48, etiqueta: '48 h' },
  { horas: 168, etiqueta: '7 días' },
]);

const TONOS: Readonly<Record<NivelEventoDiario, TonoEvento>> = {
  bien: 'ok',
  info: 'info',
  aviso: 'aviso',
  malo: 'error',
};

/** Un nivel que esta consola no conozca se pinta como información. */
export function tonoEvento(nivel: string | null | undefined): TonoEvento {
  return TONOS[nivel as NivelEventoDiario] ?? 'info';
}

const fmt = (opciones: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', ...opciones });
const HORA = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DIA = fmt({ day: 'numeric', month: 'short' });
const CLAVE_DIA = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * «08:32» si fue hoy (en Bogotá), «ayer 23:10» o «1 dic 08:32». Siempre en hora de Bogotá, que
 * es como lo dice el negocio, aunque el navegador esté en otra zona.
 */
export function horaDelEvento(iso: string | null | undefined, ahora = Date.now()): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const hora = HORA.format(d);
  const dia = CLAVE_DIA.format(d);
  if (dia === CLAVE_DIA.format(new Date(ahora))) return hora;
  if (dia === CLAVE_DIA.format(new Date(ahora - 24 * 3600 * 1000))) return `ayer ${hora}`;
  // «1 dic», sin el «de» ni el punto que pone es-CO según el motor.
  const partes = Object.fromEntries(DIA.formatToParts(d).map((p) => [p.type, p.value]));
  return `${partes['day']} ${String(partes['month'] ?? '').replace('.', '')} ${hora}`;
}
