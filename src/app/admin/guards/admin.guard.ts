import { CanActivateFn, Router } from '@angular/router';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { AuthService } from '../../auth/data-access/auth.service';
import { User } from '../../auth/models/auth.models';
import {
  SUPER_ADMIN_ROL,
  normalizarRol,
  rolesDeUsuario,
  esSuperAdmin,
  tieneCuentaContador,
  CONTADOR_ROL,
} from '../../auth/models/roles';

// Las reglas de rol viven en `auth/models/roles.ts` (las usa también AuthService, que este guard
// importa). Se reexportan aquí para que el menú y las pantallas sigan importándolas de siempre.
export {
  SUPER_ADMIN_ROL,
  ADMINISTRADOR_ROL,
  CONTADOR_ROL,
  rolesDeUsuario,
  esSuperAdmin,
  esAdministrador,
  veFacturacion,
  veContador,
  vePortalContador,
  veMiContador,
  esSoloContador,
} from '../../auth/models/roles';

const normalizar = normalizarRol;

/** Rol de caja en un negocio. Ya no abre WhatsApp aquí; ver `veWhatsapp`. */
export const CAJERO_ROL = 'CAJERO';
/** La feature del plan que trae WhatsApp (ver `intelligence/core/features.js`). */
export const FEATURE_WHATSAPP_PLAN = 'asistente_ia';

/**
 * ¿Ve la vista de WhatsApp de ESTE panel? **Solo el super administrador** (2026-10-08).
 *
 * Hasta esa fecha entraban también el ADMINISTRADOR del negocio y su CAJERO, porque la Bandeja
 * del asistente vivía aquí y era el único sitio donde se podía contestar. Ya no: la Bandeja está
 * en `negocio_app` (`/conversaciones`), que es donde vive la operación del inquilino, y allá
 * los permisos salen de `gener_nivel` como los de cualquier otra vista.
 *
 * Lo que queda aquí es otra cosa con la misma pantalla: **seguimiento interno**. Un super admin
 * mira a la vez todos los inquilinos —qué conversaciones escalan, cómo se está portando el
 * asistente, qué negocios lo están usando— y eso es trabajo nuestro, no del cliente.
 *
 * El backend no cambió ni hacía falta: `/intelligence/bandeja/*` siempre acotó por
 * `alcanceDeNegocios()`, que para un super admin es «todos» y para cualquier otro «los suyos».
 * Este guard decide qué puerta se ofrece, no a qué datos se llega.
 */
export function veWhatsapp(user: User | null | undefined): boolean {
  return esSuperAdmin(user);
}

/**
 * Cambiar la contraseña temporal y aceptar los Términos vigentes van antes que cualquier pantalla
 * del panel, también para un super admin (ver AuthService.pasoObligatorio y authGuard).
 *
 * Solo mira el PASO OBLIGATORIO, nunca el inicio del panel: antes comparaba con
 * `'/admin/dashboard'`, y con un inicio que depende del rol (el contador arranca en
 * `/admin/contador`) eso habría mandado a quien solo es contador a su portada desde cualquier
 * pantalla —también desde la portada misma—, que es un bucle de redirecciones.
 */
function pasoPendiente(authService: AuthService, router: Router): boolean {
  const paso = authService.pasoObligatorio();
  if (!paso) return false;
  router.navigate([paso]);
  return true;
}

/** Protege `/admin/whatsapp` con `veWhatsapp`. Misma forma que `adminGuard`. */
export function whatsappGuard(): CanActivateFn {
  return () => {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;
    const authService = inject(AuthService);
    const router = inject(Router);
    if (!authService.isAuthenticated() || !authService.currentUser()) {
      router.navigate(['/login']);
      return false;
    }
    if (pasoPendiente(authService, router)) return false;
    if (veWhatsapp(authService.currentUser())) return true;
    router.navigate([authService.inicioDelPanel()]);
    return false;
  };
}

/**
 * adminGuard — Protege rutas del módulo Admin.
 *
 * Reglas de acceso:
 *   1. Usuario NO autenticado → redirige a /login.
 *   2. Usuario con rol "SUPER ADMINISTRADOR" → acceso completo.
 *   3. Usuario con algún rol en `allowedRoles` → acceso parcial (ve sus tipos).
 *   4. Ninguna condición satisfecha → redirige a /admin/dashboard (tiene sesión, pero no permiso).
 *
 * @param allowedRoles  Lista de roles adicionales que pueden acceder.
 *                      Si se omite, solo SUPER ADMINISTRADOR tiene acceso.
 *
 * Uso en rutas:
 *   canActivate: [adminGuard()]                         // solo super admin
 *   canActivate: [adminGuard(['ADMINISTRADOR RESTAURANTE', 'CAJERO RESTAURANTE'])]
 */
export function adminGuard(allowedRoles: string[] = []): CanActivateFn {
  return () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    // El token vive solo en localStorage: en el servidor (SSR) nunca existe, así que este guard
    // vería "no autenticado" hasta a un usuario con sesión real y lo mandaría al login en cada
    // recarga o link directo. La seguridad real la da el backend en cada petición; aquí se deja
    // pasar el render del servidor y el chequeo real queda para el cliente ya hidratado.
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return true;
    }

    // 1. Verificar autenticación
    if (!authService.isAuthenticated()) {
      router.navigate(['/login']);
      return false;
    }

    const user = authService.currentUser();
    if (!user) {
      router.navigate(['/login']);
      return false;
    }
    if (pasoPendiente(authService, router)) return false;

    // 2. Recopilar todos los roles del usuario (sin importar mayúsculas ni espacios)
    const userRoles = rolesDeUsuario(user);

    // 3. Super administrador: acceso sin restricción
    if (userRoles.includes(SUPER_ADMIN_ROL)) {
      return true;
    }

    // 4. Roles adicionales permitidos
    const permitted = [SUPER_ADMIN_ROL, ...allowedRoles].map(normalizar);
    if (permitted.some((role) => userRoles.includes(role))) {
      return true;
    }
    // Una cuenta de contador sin negocios todavía (o con todos revocados) entra igual a las rutas
    // que admiten CONTADOR: su portada es «Mis empresas», donde acepta invitaciones o pide acceso.
    if (permitted.includes(CONTADOR_ROL) && tieneCuentaContador(user)) {
      return true;
    }

    // 5. Sin acceso. Tiene sesión, así que el login no es el sitio: se le devuelve a SU inicio, que
    //    sí puede ver. (Antes lo mandaba al login, y una persona con sesión rebotaba sin explicación.)
    //    Para quien solo es contador ese inicio es `/admin/contador`, que este mismo guard le abre:
    //    nunca lo devuelve a la ruta que le acaba de negar.
    router.navigate([authService.inicioDelPanel()]);
    return false;
  };
}
