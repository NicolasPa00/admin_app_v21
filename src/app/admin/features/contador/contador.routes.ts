import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { map, take } from 'rxjs';

import { AuthService } from '../../../auth/data-access/auth.service';
import { esSuperAdmin } from '../../../auth/models/roles';
import { EmpresaEscalappService } from '../../data-access/empresa-escalapp.service';

/**
 * Portal del contador (F0). Se monta en `/admin/contador` desde `admin-routing.ts`, que ya lo
 * protege con `adminGuard(['ADMINISTRADOR', 'CONTADOR'])`.
 *
 *   /admin/contador                                   → Mis empresas (el super admin va directo a
 *                                                       la ficha de EscalApp: `contabilidadDeEscalapp`)
 *   /admin/contador/empresa/:id_negocio               → Ficha (Resumen por defecto)
 *   /admin/contador/empresa/:id_negocio/ventas        → Ventas y caja
 *   /admin/contador/empresa/:id_negocio/documentos    → Documentos electrónicos
 *   /admin/contador/empresa/:id_negocio/compras       → Compras y gastos (`?ver=todo|compras|gastos`)
 *   /admin/contador/empresa/:id_negocio/reportes      → Reportes por tercero, categoría y proveedor
 *   /admin/contador/empresa/:id_negocio/compras/efectivo → Pagos en efectivo (art. 771-5)
 *   /admin/contador/empresa/:id_negocio/gastos        → redirige a compras?ver=gastos (enlaces viejos)
 *   /admin/contador/empresa/:id_negocio/contabilidad  → Contabilidad (C0/C1): cuentas, comprobantes,
 *                                                       terceros, saldos iniciales y reportes
 *
 * El periodo vive en la URL (`?periodo=2026-11`) para que la contadora pueda compartir enlaces.
 */
/**
 * La pestaña Gastos se unió a «Compras y gastos»: `…/gastos?periodo=…` pasa a `…/compras?ver=gastos&…`
 * conservando el periodo, el origen y la búsqueda de los enlaces viejos.
 */
export const gastosACompras: CanActivateFn = (_route, state) => {
  const destino = inject(Router).parseUrl(state.url.replace(/\/gastos(?=[?#]|$)/, '/compras'));
  destino.queryParams = { ...destino.queryParams, ver: 'gastos' };
  return destino;
};

/**
 * Para el super admin, «Contabilidad» es la de EscalApp (decisión del dueño, 2026-12-11): entra
 * directo a la ficha del negocio de tipo ESCALAPP, sin la lista de clientes. Los libros de un
 * cliente se abren desde «Negocios» → «Más acciones» → «Contabilidad». La contadora y quien
 * administra su negocio siguen viendo «Mis empresas». Si no aparece el negocio ESCALAPP, la lista
 * de siempre.
 */
export const contabilidadDeEscalapp: CanActivateFn = (route) => {
  if (!esSuperAdmin(inject(AuthService).currentUser())) return true;
  const router = inject(Router);
  return inject(EmpresaEscalappService)
    .empresa()
    .pipe(
      take(1),
      map((emp) =>
        emp
          ? router.createUrlTree(['/admin/contador/empresa', emp.id_negocio], {
              queryParams: route.queryParams,
            })
          : true,
      ),
    );
};

export const CONTADOR_ROUTES: Routes = [
  {
    path: '',
    canActivate: [contabilidadDeEscalapp],
    loadComponent: () =>
      import('./mis-empresas/mis-empresas.component').then((m) => m.MisEmpresasComponent),
    title: 'Mis empresas',
  },
  {
    path: 'empresa/:id_negocio',
    loadComponent: () =>
      import('./ficha-empresa/ficha-empresa.component').then((m) => m.FichaEmpresaComponent),
    children: [
      { path: '', redirectTo: 'resumen', pathMatch: 'full' },
      {
        path: 'resumen',
        loadComponent: () =>
          import('./resumen/resumen.component').then((m) => m.ResumenEmpresaComponent),
        title: 'Resumen de la empresa',
      },
      {
        path: 'ventas',
        loadComponent: () =>
          import('./ventas/ventas.component').then((m) => m.VentasEmpresaComponent),
        title: 'Ventas y caja',
      },
      {
        path: 'documentos',
        loadComponent: () =>
          import('./documentos/documentos.component').then((m) => m.DocumentosEmpresaComponent),
        title: 'Documentos electrónicos',
      },
      {
        path: 'compras',
        loadComponent: () =>
          import('./compras-gastos/compras-gastos.component').then(
            (m) => m.ComprasGastosEmpresaComponent,
          ),
        title: 'Compras y gastos',
      },
      // Reportes por tercero, por categoría de gasto y compras por proveedor
      {
        path: 'reportes',
        loadComponent: () =>
          import('./reportes/reportes.component').then((m) => m.ReportesEmpresaComponent),
        title: 'Reportes de compras y gastos',
      },
      // Pagos en efectivo de las compras (art. 771-5 ET): el detalle de la tarjeta de Compras
      {
        path: 'compras/efectivo',
        loadComponent: () =>
          import('./compras/efectivo/efectivo.component').then((m) => m.ComprasEfectivoComponent),
        title: 'Pagos en efectivo',
      },
      // La pestaña Gastos se unió a «Compras y gastos»: los enlaces viejos conservan lo que traían.
      {
        path: 'gastos',
        children: [],
        canActivate: [gastosACompras],
      },
      // DOCUMENTO-SOPORTE: documentos soporte (05) y notas de ajuste (95)
      {
        path: 'soporte',
        loadComponent: () =>
          import('./soporte/soporte.component').then((m) => m.SoporteEmpresaComponent),
        title: 'Documento soporte',
      },
      // fin DOCUMENTO-SOPORTE
      // NOMINA: nómina electrónica (NI 102 y notas de ajuste 103); estado vacío si no está habilitada
      {
        path: 'nomina',
        loadComponent: () =>
          import('./nomina/nomina.component').then((m) => m.NominaEmpresaComponent),
        title: 'Nómina electrónica',
      },
      // fin NOMINA
      // CONTABILIDAD: contabilidad nativa C0 (ADR-036). Secciones en botoncitos dentro de la pestaña.
      {
        path: 'contabilidad',
        loadComponent: () =>
          import('./contabilidad/contabilidad.component').then((m) => m.ContabilidadComponent),
        title: 'Contabilidad',
        children: [
          { path: '', redirectTo: 'cuentas', pathMatch: 'full' },
          {
            path: 'cuentas',
            loadComponent: () =>
              import('./contabilidad/plan-cuentas/plan-cuentas.component').then(
                (m) => m.PlanCuentasComponent,
              ),
            title: 'Plan de cuentas',
          },
          {
            path: 'comprobantes',
            loadComponent: () =>
              import('./contabilidad/comprobantes/comprobantes.component').then(
                (m) => m.ComprobantesComponent,
              ),
            title: 'Comprobantes contables',
          },
          // `nuevo` y el id comparten ruta: al guardar el primer borrador la URL pasa de
          // `comprobantes/nuevo` a `comprobantes/:id` sin volver a crear el componente.
          {
            path: 'comprobantes/:id_comprobante',
            loadComponent: () =>
              import('./contabilidad/comprobante/comprobante.component').then(
                (m) => m.ComprobanteComponent,
              ),
            title: 'Comprobante contable',
          },
          {
            path: 'terceros',
            loadComponent: () =>
              import('./contabilidad/terceros/terceros.component').then(
                (m) => m.TercerosContablesComponent,
              ),
            title: 'Terceros y centros de costo',
          },
          {
            path: 'reportes',
            loadComponent: () =>
              import('./contabilidad/reportes/reportes.component').then(
                (m) => m.ReportesContablesComponent,
              ),
            title: 'Reportes contables',
          },
        ],
      },
      // fin CONTABILIDAD
    ],
  },
];

export default CONTADOR_ROUTES;
