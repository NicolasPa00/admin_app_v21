/**
 * Lógica pura de «Salud de los celulares»: sin Angular, para probarla sola.
 *
 * Los estados los decide el backend (`GET /admin/pagos/salud`); aquí solo se dicen en palabras,
 * con su color, y se ordena la lista para que lo que está mal quede arriba.
 */
import { CelularSalud, EstadoCelular } from '../../models/pagos-verificados.models';

export type TonoCelular = 'ok' | 'error' | 'aviso';

export interface EstadoEnPalabras {
  etiqueta: string;
  tono: TonoCelular;
  /** Qué hacer, en una frase. */
  ayuda: string;
}

/**
 * Rojo lo que deja de leer pagos (mudo o sin permiso); ámbar lo que funciona pero hay que
 * actualizar (versión vieja).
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
});

export function estadoCelular(estado: string | null | undefined): EstadoEnPalabras {
  return (
    ESTADOS_CELULAR[estado as EstadoCelular] ?? {
      etiqueta: estado || 'Desconocido',
      tono: 'aviso',
      ayuda: 'Estado que esta pantalla no conoce todavía.',
    }
  );
}

const PESO: Record<TonoCelular, number> = { error: 0, aviso: 1, ok: 2 };

/** Primero lo rojo, luego lo ámbar, luego lo que está bien; dentro de cada grupo, por negocio. */
export function ordenarCelulares(lista: readonly CelularSalud[]): CelularSalud[] {
  return [...lista].sort(
    (a, b) =>
      PESO[estadoCelular(a.estado).tono] - PESO[estadoCelular(b.estado).tono] ||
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
