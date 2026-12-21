import { Routes } from '@angular/router';

import { authRoutes } from './auth/auth-routing';
import { adminRoutes } from './admin/admin-routing';
import { ayudaRoutes } from './ayuda/ayuda-routing';

export const routes: Routes = [
  // La portada: `/inicio`, la página madre que reparte al visitante entre `/restaurantes` y
  // `/reservas`, pasó a la raíz el 2026-10-27 (pedido del dueño). La landing anterior se borró el
  // 2026-11-18 (llevaba los precios de la facturación de antes); está en la historia de git.
  // SIN `title` a propósito: lo pone `SeoService` desde el componente. El `title` de la ruta lo
  // aplica el router DESPUÉS de construir el componente y pisaba el del servicio.
  {
    path: '',
    loadComponent: () => import('./landing/inicio/inicio.component').then((m) => m.InicioComponent),
    pathMatch: 'full',
  },

  // La dirección vieja de la portada, para los enlaces que ya circulan.
  { path: 'inicio', redirectTo: '', pathMatch: 'full' },

  // El login en la raíz (`/login`) desde el 2026-10-27, más corto de decir y de escribir.
  // `/auth/login` redirige aquí (ver `auth-routing.ts`): los correos ya enviados lo enlazan.
  {
    path: 'login',
    loadComponent: () =>
      import('./auth/features/login/login.component').then((m) => m.LoginComponent),
    title: 'Iniciar sesión',
  },

  // La página del motor de restaurante. Sin `title` por el mismo motivo que la de arriba: lo pone
  // `SeoService` en el constructor del componente, que es lo que exige el prerender.
  {
    path: 'restaurantes',
    loadComponent: () =>
      import('./landing/restaurantes/restaurantes.component').then((m) => m.RestaurantesComponent),
  },

  // La página del motor de reserva. Misma regla que la de restaurantes: sin `title`, lo pone
  // `SeoService` en el constructor del componente, que es lo que exige el prerender.
  {
    path: 'reservas',
    loadComponent: () =>
      import('./landing/reservas/reservas.component').then((m) => m.ReservasComponent),
  },
  // La página de la tienda de celulares. Misma regla: el título lo pone `SeoService`.
  {
    path: 'celulares',
    loadComponent: () =>
      import('./landing/celulares/celulares.component').then((m) => m.CelularesComponent),
  },

  // Documentos legales públicos — SIN guardia a propósito: quien quiere ejercer sus derechos
  // como titular de datos no tiene por qué tener cuenta, y una política de privacidad que exige
  // iniciar sesión para leerla no cumple su función. Se prerenderizan como estáticas.
  //
  // SIN `title` desde el 2026-10-28, como las landings: lo pone `SeoService` desde el componente,
  // junto con la descripción, el canonical y el Open Graph, que es lo que les faltaba.
  {
    path: 'terminos',
    loadComponent: () => import('./legal/legal-page.component').then((m) => m.LegalPageComponent),
    data: { documento: 'terminos' },
  },
  {
    path: 'privacidad',
    loadComponent: () => import('./legal/legal-page.component').then((m) => m.LegalPageComponent),
    data: { documento: 'privacidad' },
  },
  {
    // Meta exige una URL de instrucciones de eliminación de datos para publicar la app, y es un
    // campo distinto del de la política de privacidad. La ruta es propia por eso, y porque quien
    // busca borrar sus datos no debería tener que leerse una política entera para encontrarlo.
    path: 'eliminacion-datos',
    loadComponent: () => import('./legal/legal-page.component').then((m) => m.LegalPageComponent),
    data: { documento: 'eliminacion' },
  },

  // Compra de un plan — SIN guardia: quien compra todavía no tiene cuenta. La vista crea el
  // usuario y el negocio (apagados) y los enciende cuando la pasarela confirma el pago.
  // Es una ruta y no un modal porque a mitad del flujo el visitante se va al checkout de la
  // pasarela: la vuelta tiene que ser una URL con la referencia.
  {
    // SIN `title`: lo pone `SeoService` desde el componente, con la descripción y el canonical.
    path: 'adquirir',
    loadComponent: () =>
      import('./adquirir/adquirir-page.component').then((m) => m.AdquirirPageComponent),
  },

  // Portal de pagos — SIN guardia a propósito: exigir login para pagar es la forma más eficaz de
  // que no paguen. Con el número de identificación del administrador se consulta y se paga.
  // Se prerenderiza como estática; los datos llegan después, desde el navegador.
  {
    path: 'pagar',
    loadComponent: () => import('./pagos/pagar-page.component').then((m) => m.PagarPageComponent),
    title: 'Paga tu mensualidad — EscalApp',
  },

  // Centro de ayuda. PÚBLICO desde el 2026-11-18 —la ayuda hace más falta justo cuando no se
  // puede entrar: contraseña olvidada, prueba vencida, plan caducado—, sin guard.
  //
  // Se estrenó cerrado (super admin) mientras el catálogo estaba a medio grabar. Volver a
  // cerrarlo son TRES cosas juntas: `canActivate: [adminGuard()]` aquí, quitar sus lecturas de
  // `PUBLIC_URLS` del `authInterceptor` y `AYUDA_PUBLICA` fuera del `.env` del servidor.
  // Está escrito en `admin_ws/docs/centro-de-ayuda.md`, sección «Cómo se abre al público».
  { path: 'ayuda', children: ayudaRoutes },

  // «¿A qué negocio entras?» (ADR-037, fase 1): la parada tras el login de quien tiene negocios.
  // Salta directo a su app si todos son del mismo módulo; si no, pregunta.
  {
    path: 'entrar',
    loadComponent: () =>
      import('./auth/features/entrar/entrar.component').then((m) => m.EntrarComponent),
    title: '¿A qué negocio entras?',
  },

  // Ruta neutral para los enlaces que salen de EscalApp (ADR-037, decisión 3). Hoy resuelve a
  // `/admin/...`; ver `destinoCuenta` en `auth/data-access/entrada.ts`.
  {
    path: 'cuenta',
    loadComponent: () =>
      import('./auth/features/cuenta/cuenta.component').then((m) => m.CuentaComponent),
    pathMatch: 'full',
    title: 'Tu cuenta',
  },
  {
    path: 'cuenta/:seccion',
    loadComponent: () =>
      import('./auth/features/cuenta/cuenta.component').then((m) => m.CuentaComponent),
    title: 'Tu cuenta',
  },
  // ADR-037 F3: vuelta de la pasarela a la «Mis pagos» de una app del oficio (`/cuenta/pagos/restaurante`).
  {
    path: 'cuenta/:seccion/:app',
    loadComponent: () =>
      import('./auth/features/cuenta/cuenta.component').then((m) => m.CuentaComponent),
    title: 'Tu cuenta',
  },

  // Módulo de autenticación — /auth/register, /auth/callback, etc. (el login está en /login).
  { path: 'auth', children: authRoutes },

  // Módulo Admin — /admin/dashboard, /admin/tipos-negocio/:id/roles
  { path: 'admin', children: adminRoutes },

  // Alias: redirigir /dashboard → /admin/dashboard
  { path: 'dashboard', redirectTo: 'admin/dashboard', pathMatch: 'full' },

  // Ruta de negocio (placeholder hasta crear el módulo de detalle)
  {
    path: 'dashboard/negocio/:tipoId',
    loadComponent: () =>
      import('./admin/features/admin-dashboard/admin-dashboard.component').then(
        (m) => m.AdminDashboardComponent,
      ),
    title: 'Detalle del negocio',
  },

  // Ruta raíz → landing
  { path: '', redirectTo: '', pathMatch: 'full' },

  // Wildcard — redirige rutas desconocidas a la landing
  { path: '**', redirectTo: '' },
];
