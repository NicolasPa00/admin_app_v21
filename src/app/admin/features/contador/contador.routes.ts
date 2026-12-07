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
 *   /admin/contador/empresa/:id_negocio/compras/efectivo → Pagos en efectivo (art. 771-5)
 *   /admin/contador/empresa/:id_negocio/gastos        → Gastos (caja y EscalApp)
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
      // Pagos en efectivo de las compras (art. 771-5 ET): el detalle de la tarjeta de Compras
      {
        path: 'compras/efectivo',
        loadComponent: () =>
          import('./compras/efectivo/efectivo.component').then((m) => m.ComprasEfectivoComponent),
        title: 'Pagos en efectivo',
      },
      {
        path: 'gastos',
        loadComponent: () =>
          import('./gastos/gastos.component').then((m) => m.GastosEmpresaComponent),
        title: 'Gastos',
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
    ],
  },
];

export default CONTADOR_ROUTES;
