import { evaluarVencimiento, PlanConVencimiento } from '../../core/utils/estado-plan';

/**
 * A dónde va quien acaba de entrar (ADR-037, fase 1). Funciones puras, sin Angular: las prueba
 * `entrada.spec.ts` y las usan `AuthService`, `EntradaNegocioService` y la ruta `/cuenta`.
 *
 *   super admin ────────────► /admin (siempre, aunque también sea dueño: usa los de ejemplo)
 *   solo contador ──────────► /admin/contador
 *   un solo negocio ────────► directo a su app (código de 30 s)
 *   varios negocios ────────► /entrar («¿A qué negocio entras?»), aunque sean del mismo oficio
 */

/** La pantalla «¿A qué negocio entras?». */
export const RUTA_SELECTOR = '/entrar';

/** El inicio de la consola. */
export const RUTA_PANEL = '/admin/dashboard';

/** Prefijo de API y de la app de cada módulo que tiene app propia desplegada. */
export type ModuloApi = 'restaurante' | 'celulares' | 'reserva' | 'gym';

/** Módulo (como lo manda `gener_tipo_negocio.nombre`) → prefijo de su API. */
const API_POR_MODULO: Readonly<Record<string, ModuloApi>> = {
  RESTAURANTE: 'restaurante',
  CELULARES: 'celulares',
  RESERVA: 'reserva',
  GIMNASIO: 'gym',
};

/** «Restaurante», «celulares » → `RESTAURANTE`, `CELULARES`. */
export function claveModulo(modulo: string | null | undefined): string {
  return (modulo ?? '').trim().toUpperCase().replace(/\s+/g, '_');
}

/** El prefijo de API del módulo, o `null` si no tiene app propia (se queda en el panel). */
export function apiDelModulo(modulo: string | null | undefined): ModuloApi | null {
  return API_POR_MODULO[claveModulo(modulo)] ?? null;
}

/** Lo mínimo de un negocio para decidir la entrada (sale de `GET /admin/mis-negocios`). */
export interface NegocioEntrada {
  id_negocio: number;
  nombre: string;
  /** El módulo que lo atiende (RESTAURANTE, CELULARES…). Decide la app. */
  modulo?: string | null;
  /** Lo que el dueño dice ser («Heladería», «Tecnología y videojuegos»). Solo se enseña. */
  oficio?: string | null;
  logo_url?: string | null;
  /** `undefined` = el backend no lo mandó y no se bloquea; `null` = sin plan. */
  plan?: PlanConVencimiento | null;
}

export type DecisionEntrada =
  | { tipo: 'panel' }
  | { tipo: 'saltar'; negocio: NegocioEntrada; modulo: ModuloApi }
  | { tipo: 'elegir'; negocios: NegocioEntrada[] };

/** ¿Su plan deja entrar? Sin dato del plan no se bloquea: decide la app. */
export function puedeEntrar(n: NegocioEntrada): boolean {
  if (n.plan === undefined) return true;
  return evaluarVencimiento(n.plan).puedeEntrar;
}

/**
 * Qué hacer con los negocios de alguien que NO es super admin ni solo contador.
 *
 * - Un solo negocio con app → saltar; si su plan no deja entrar (vencido, sin plan) → al panel,
 *   que es donde están el aviso y «Elegir plan».
 * - Varios negocios (del mismo oficio o no) → elegir, con el último elegido primero.
 * - Ningún negocio con app (o ninguno) → panel.
 *
 * Un negocio de un módulo sin app (parqueadero, tienda…) cuenta como el destino «panel».
 */
export function decidirEntrada(
  negocios: readonly NegocioEntrada[],
  ultimo: number | null,
): DecisionEntrada {
  if (negocios.length === 0) return { tipo: 'panel' };

  const destinos = new Set(negocios.map((n) => apiDelModulo(n.modulo) ?? 'panel'));
  if (destinos.size > 1) return { tipo: 'elegir', negocios: ordenarPorUltimo(negocios, ultimo) };

  const [destino] = [...destinos];
  if (destino === 'panel') return { tipo: 'panel' };

  // Varias sedes del mismo oficio (p. ej. dos restaurantes): también elige cada vez que entra
  // (dueño, 2026-12-20). Antes saltaba a la última elegida.
  if (negocios.length > 1) return { tipo: 'elegir', negocios: ordenarPorUltimo(negocios, ultimo) };

  const [unico] = negocios;
  if (!puedeEntrar(unico)) return { tipo: 'panel' };
  return { tipo: 'saltar', negocio: unico, modulo: destino };
}

/** El último elegido primero; el resto en el orden en que llegaron (el backend ordena por nombre). */
export function ordenarPorUltimo(
  negocios: readonly NegocioEntrada[],
  ultimo: number | null,
): NegocioEntrada[] {
  const lista = [...negocios];
  const i = ultimo == null ? -1 : lista.findIndex((n) => n.id_negocio === ultimo);
  if (i > 0) lista.unshift(...lista.splice(i, 1));
  return lista;
}

// ── Ruta neutral `/cuenta/...` ────────────────────────────────────────────────────────────────

/**
 * Sección de `/cuenta/<seccion>` → pantalla. En la fase 1 todo apunta a `/admin`; cuando la
 * pantalla viva en la app del oficio (fases 3–4), aquí se decide a qué app mandar según la
 * sesión. Los enlaces externos (correos, Wompi, Meta) usan `/cuenta/...` y no se vuelven a tocar.
 */
const DESTINO_CUENTA: Readonly<Record<string, string>> = {
  '': RUTA_PANEL,
  negocios: RUTA_PANEL,
  pagos: '/admin/mis-pagos',
  configuracion: '/admin/configuracion',
  facturacion: '/admin/facturacion',
  contador: '/admin/mi-contador',
  whatsapp: '/admin/whatsapp',
  bandeja: '/admin/bandeja',
};

/** La pantalla a la que lleva `/cuenta/<seccion>`; una sección desconocida va al inicio. */
export function destinoCuenta(seccion: string | null | undefined): string {
  const clave = (seccion ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
  return DESTINO_CUENTA[clave] ?? RUTA_PANEL;
}

/** Apps del oficio con «Mis pagos» propia (`@escalapp/cuenta`, ADR-037 F3). Lista cerrada. */
export type AppVuelta = 'restaurante' | 'celulares' | 'reserva';

const APPS_VUELTA: readonly AppVuelta[] = ['restaurante', 'celulares', 'reserva'];

/**
 * `/cuenta/pagos/<app>`: la vuelta de la pasarela de pago (Wompi) cuando se pagó desde la «Mis
 * pagos» de una app del oficio. El backend la arma (`urlRetornoDe`, con `volver_a`) y la consola
 * solo reenvía a `<app>/cuenta/pagos?id=…`, que confirma el pago con su propia sesión. Devuelve la
 * app o `null` si no es una vuelta conocida (entonces manda `destinoCuenta`, como siempre).
 */
export function appDeVuelta(
  seccion: string | null | undefined,
  app: string | null | undefined,
): AppVuelta | null {
  if ((seccion ?? '').trim().toLowerCase() !== 'pagos') return null;
  const a = (app ?? '').trim().toLowerCase();
  return (APPS_VUELTA as readonly string[]).includes(a) ? (a as AppVuelta) : null;
}

/**
 * ¿Es una ruta interna segura para volver después del login? Solo `/algo` del mismo sitio: con
 * `//otro.com` o `/\otro.com` sería un redirector abierto.
 */
export function esRutaInterna(ruta: string | null | undefined): ruta is string {
  return !!ruta && /^\/[^/\\]/.test(ruta);
}
