/**
 * Lógica pura de «Salud de los celulares»: sin Angular, para probarla sola.
 *
 * Los estados los decide el backend (`GET /admin/pagos/salud`); aquí solo se dicen en palabras,
 * con su color, y se ordena la lista para que lo que está mal quede arriba.
 */
import { CelularSalud, EstadoCelular } from '../../models/pagos-verificados.models';

export type TonoCelular = 'ok' | 'error' | 'aviso' | 'neutro';

export interface EstadoEnPalabras {
  etiqueta: string;
  tono: TonoCelular;
  /** Qué hacer, en una frase. */
  ayuda: string;
}

/**
 * Rojo lo que deja de leer pagos (mudo o sin permiso); ámbar lo que funciona a medias (versión
 * vieja, avisos ocultos por Android). Un estado que no está aquí se pinta neutro.
 */
export const ESTADOS_CELULAR: Readonly<Record<EstadoCelular, EstadoEnPalabras>> = Object.freeze({
  BIEN: { etiqueta: 'Bien', tono: 'ok', ayuda: 'Lee los avisos del banco y late a tiempo.' },
  MUDO: {
    etiqueta: 'Mudo',
    tono: 'error',
    ayuda: 'No da señales hace más de 40 min: sin batería, sin internet o la app se cerró.',
  },
  SIN_PERMISO: {
    etiqueta: 'Sin permiso',
    tono: 'error',
    ayuda: 'Le quitaron el acceso a las notificaciones: no ve los pagos que llegan.',
  },
  VIEJO: {
    etiqueta: 'App vieja',
    tono: 'aviso',
    ayuda: 'Funciona, pero tiene una versión anterior: pídele que actualice EscalApp Cobros.',
  },
  SMS_OCULTOS: {
    etiqueta: 'Avisos ocultos',
    tono: 'aviso',
    ayuda: 'Android oculta los avisos del banco: usa la app del banco en vez del SMS.',
  },
});

export function estadoCelular(estado: string | null | undefined): EstadoEnPalabras {
  return (
    ESTADOS_CELULAR[estado as EstadoCelular] ?? {
      etiqueta: estado || 'Desconocido',
      tono: 'neutro',
      ayuda: 'Estado que esta pantalla no conoce todavía.',
    }
  );
}

/**
 * Orden de la lista. SMS_OCULTOS es ámbar como VIEJO pero pesa más: pierde pagos ya, mientras que
 * una app vieja todavía los lee.
 */
const PESO_ESTADO: Readonly<Record<string, number>> = {
  MUDO: 0,
  SIN_PERMISO: 0,
  SMS_OCULTOS: 1,
  VIEJO: 2,
  BIEN: 4,
};
const PESO_DESCONOCIDO = 3;

const peso = (estado: string | null | undefined) => PESO_ESTADO[estado ?? ''] ?? PESO_DESCONOCIDO;

/** Primero lo rojo, luego los avisos ocultos, lo viejo, lo desconocido y lo que está bien; dentro de cada grupo, por negocio. */
export function ordenarCelulares(lista: readonly CelularSalud[]): CelularSalud[] {
  return [...lista].sort(
    (a, b) =>
      peso(a.estado) - peso(b.estado) ||
      (a.negocio ?? '').localeCompare(b.negocio ?? '', 'es') ||
      (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es'),
  );
}

/**
 * «hace 12 min», «hace 3 h», «hace 2 días», «ahora mismo», «nunca». Para lo que un humano mira de
 * un vistazo: no hace falta más precisión.
 */
export function haceCuanto(iso: string | null | undefined, ahora = Date.now()): string {
  if (!iso) return 'nunca';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  const seg = Math.max(0, Math.round((ahora - t) / 1000));
  if (seg < 60) return 'ahora mismo';
  const min = Math.floor(seg / 60);
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'hace 1 día' : `hace ${d} días`;
}

/** «Xiaomi Redmi Note 12» sin repetir la marca si el modelo ya la trae. */
export function equipo(fabricante: string | null, modelo: string | null): string | null {
  const f = (fabricante ?? '').trim();
  const m = (modelo ?? '').trim();
  if (!f && !m) return null;
  if (!f) return m;
  if (!m) return f;
  return m.toLowerCase().startsWith(f.toLowerCase()) ? m : `${f} ${m}`;
}

/** NU → Nu, BANCOLOMBIA → Bancolombia. */
export function nombreBanco(banco: string | null | undefined): string | null {
  if (!banco) return null;
  const b = banco.trim().toUpperCase();
  if (b === 'NU') return 'Nu';
  if (b === 'BANCOLOMBIA') return 'Bancolombia';
  if (b === 'NEQUI') return 'Nequi';
  return banco.charAt(0).toUpperCase() + banco.slice(1).toLowerCase();
}
