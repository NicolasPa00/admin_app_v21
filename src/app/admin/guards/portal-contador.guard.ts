import { CanActivateFn, Router } from '@angular/router';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { AuthService } from '../../auth/data-access/auth.service';
import { veMiContador, vePortalContador } from '../../auth/models/roles';

/** Pantalla llana a la que cae quien entra por URL a un portal que su plan no incluye. */
export const RUTA_PORTAL_SIN_PLAN = '/admin/portal-contador-sin-plan';

/**
 * Cierra `/admin/contador` y `/admin/mi-contador` a los negocios cuyo plan no trae el portal.
 * Va DESPUÉS de `adminGuard` (que decide el rol). No muestra un error: redirige a una pantalla que
 * explica qué plan lo trae. En el servidor (SSR) deja pasar, igual que `adminGuard`: la sesión solo
 * existe en el navegador y el backend responde `PORTAL_CONTADOR_SIN_PLAN` de todos modos.
 */
function guardiaPortal(
  permite: (user: ReturnType<AuthService['currentUser']>) => boolean,
): CanActivateFn {
  return () => {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;
    const router = inject(Router);
    const user = inject(AuthService).currentUser();
    return permite(user) ? true : router.parseUrl(RUTA_PORTAL_SIN_PLAN);
  };
}

export const portalContadorGuard: CanActivateFn = guardiaPortal(vePortalContador);
export const miContadorGuard: CanActivateFn = guardiaPortal(veMiContador);
