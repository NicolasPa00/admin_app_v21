import { User } from './auth.models';

/**
 * Reglas de rol del panel, en un archivo sin dependencias.
 *
 * Viven aquí, y no en `admin.guard.ts`, porque las usan a la vez el guard y `AuthService` (que
 * decide adónde va quien acaba de entrar). El guard importa el servicio; si el servicio importara
 * el guard quedaría un ciclo. `admin.guard.ts` las reexporta para no romper a quien ya las usaba.
 */

/** Rol que permite ver todo, sin restricción de tipo de negocio. */
export const SUPER_ADMIN_ROL = 'SUPER ADMINISTRADOR';

/** El dueño del negocio. Es el único rol de negocio que entra a WhatsApp, Facturación y Mis pagos. */
export const ADMINISTRADOR_ROL = 'ADMINISTRADOR';

/** El contador del negocio (restaurante, 2026-11-30): además del dueño, entra a Facturación. */
export const CONTADOR_ROL = 'CONTADOR';

export const normalizarRol = (rol: string): string => rol.trim().toUpperCase();

/** Todos los roles del usuario: los globales y los que tiene en cada uno de sus negocios. */
export function rolesDeUsuario(user: User | null | undefined): string[] {
  if (!user) return [];
  return [
    ...(user.roles_globales ?? []).map((r) => normalizarRol(r.descripcion)),
    ...(user.negocios ?? []).flatMap((n) =>
      (n.roles ?? []).map((r) => normalizarRol(r.descripcion)),
    ),
  ];
}

export function esSuperAdmin(user: User | null | undefined): boolean {
  return rolesDeUsuario(user).includes(SUPER_ADMIN_ROL);
}

/**
 * ¿Es administrador? El super administrador cuenta, y quien es ADMINISTRADOR en algún negocio.
 * Cualquier otro rol (cajero, mesero, domiciliario…) solo ve Inicio y Configuración: esta es la
 * única definición, la usan el menú y los guards para que no puedan discrepar.
 */
export function esAdministrador(user: User | null | undefined): boolean {
  const roles = rolesDeUsuario(user);
  return roles.includes(SUPER_ADMIN_ROL) || roles.includes(ADMINISTRADOR_ROL);
}

/**
 * ¿Ve la pantalla Facturación (ficha fiscal)? El administrador y el CONTADOR del negocio: los datos
 * del RUT los suele llevar el contador. El backend ya lo permitía a cualquiera del negocio
 * (`datosFiscalesController.autorizar`); la configuración de emisión sigue siendo de super admin.
 */
export function veFacturacion(user: User | null | undefined): boolean {
  return esAdministrador(user) || rolesDeUsuario(user).includes(CONTADOR_ROL);
}

/**
 * ¿Entra al Portal del contador (`/admin/contador`)? El super admin (soporte), y quien es
 * CONTADOR o ADMINISTRADOR en algún negocio. Es la misma regla del backend
 * (`ROLES_PORTAL` en `app_core/authz/accesoContador.js`): el dueño ve lo que ve su contador.
 */
export function veContador(user: User | null | undefined): boolean {
  if (tieneCuentaContador(user)) return true;
  const roles = rolesDeUsuario(user);
  return (
    roles.includes(SUPER_ADMIN_ROL) ||
    roles.includes(CONTADOR_ROL) ||
    roles.includes(ADMINISTRADOR_ROL)
  );
}

/** La característica del plan que abre el Portal del contador (`intelligence/core/features.js`). */
export const FEATURE_PORTAL_CONTADOR = 'portal_contador';

/** ¿Tiene ESTE negocio el portal en su plan? Una sesión vieja sin `features` se lee como «no». */
function negocioConPortal(n: { features?: string[] }): boolean {
  return (n.features ?? []).includes(FEATURE_PORTAL_CONTADOR);
}

/**
 * ¿Ofrece el panel el Portal del contador? Es `veContador` (rol) MÁS el plan: el super admin
 * (soporte) y las cuentas de contador (su portada, también para pedir acceso con un NIT) siempre;
 * el resto solo si en algún negocio donde es CONTADOR o ADMINISTRADOR el plan trae `portal_contador`.
 * El candado real es el backend (`PORTAL_CONTADOR_SIN_PLAN`); esto evita ofrecer lo que da 403.
 */
export function vePortalContador(user: User | null | undefined): boolean {
  if (!veContador(user)) return false;
  if (tieneCuentaContador(user) || rolesDeUsuario(user).includes(SUPER_ADMIN_ROL)) return true;
  return (user?.negocios ?? []).some(
    (n) =>
      negocioConPortal(n) &&
      (n.roles ?? []).some((r) =>
        [CONTADOR_ROL, ADMINISTRADOR_ROL].includes(normalizarRol(r.descripcion)),
      ),
  );
}

/** ¿Ofrece el panel «Mi contador»? El administrador de un negocio cuyo plan trae el portal (o el super admin). */
export function veMiContador(user: User | null | undefined): boolean {
  if (rolesDeUsuario(user).includes(SUPER_ADMIN_ROL)) return true;
  return (user?.negocios ?? []).some(
    (n) =>
      negocioConPortal(n) &&
      (n.roles ?? []).some((r) => normalizarRol(r.descripcion) === ADMINISTRADOR_ROL),
  );
}

/** ¿Tiene cuenta de contador (`contador.cuenta`)? Lo manda el login como `cuenta_contador`. */
export function tieneCuentaContador(user: User | null | undefined): boolean {
  return !!user?.cuenta_contador;
}

/**
 * ¿Es SOLO contador? No es super admin, tiene CONTADOR en algún negocio, y en todos sus negocios
 * sus roles son CONTADOR. Un negocio sin roles no cuenta como otro rol, y los roles globales que no
 * son super admin tampoco cuentan.
 *
 * Es el MISMO criterio que `esSoloContador(principal)` del backend (que solo mira los roles por
 * negocio, más `es_super_admin`): a esa persona el panel le abre el portal como inicio y le enseña
 * solo «Mis empresas», «Facturación» y «Configuración». El candado de verdad está en el servidor;
 * esto solo evita ofrecerle pantallas que le contestarían 403.
 */
export function esSoloContador(user: User | null | undefined): boolean {
  if (!user) return false;
  const globales = (user.roles_globales ?? []).map((r) => normalizarRol(r.descripcion));
  if (globales.includes(SUPER_ADMIN_ROL)) return false;
  // Con cuenta de contador (ADR-034 Enmienda 1) lo es SIEMPRE: con cero negocios (contador propio
  // recién registrado) o con todos sus vínculos revocados. Igual que `es_cuenta_contador` del backend.
  if (tieneCuentaContador(user)) return true;

  const deNegocios = (user.negocios ?? []).flatMap((n) =>
    (n.roles ?? []).map((r) => normalizarRol(r.descripcion)),
  );
  if (!deNegocios.includes(CONTADOR_ROL)) return false;
  return deNegocios.every((r) => r === CONTADOR_ROL);
}
