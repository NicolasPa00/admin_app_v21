import { Routes } from '@angular/router';

/**
 * Portal del contador (F0). Se monta en `/admin/contador` desde `admin-routing.ts`, que ya lo
 * protege con `adminGuard(['ADMINISTRADOR', 'CONTADOR'])`.
 *
 *   /admin/contador                                   → Mis empresas
 *   /admin/contador/empresa/:id_negocio               → Ficha (Resumen por defecto)
 *   /admin/contador/empresa/:id_negocio/ventas        → Ventas y caja
 *   /admin/contador/empresa/:id_negocio/documentos    → Documentos electrónicos
 *   /admin/contador/empresa/:id_negocio/compras       → Compras
 *   /admin/contador/empresa/:id_negocio/contabilidad  → Contabilidad (C0): cuentas, comprobantes,
 *                                                       terceros y reportes
 *
 * El periodo vive en la URL (`?periodo=2026-11`) para que la contadora pueda compartir enlaces.
 */
export const CONTADOR_ROUTES: Routes = [
  {
    path: '',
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
          import('./compras/compras.component').then((m) => m.ComprasEmpresaComponent),
        title: 'Compras',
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
