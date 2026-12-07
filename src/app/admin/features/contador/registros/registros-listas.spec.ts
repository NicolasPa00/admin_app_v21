import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { EmpresaResumen, GastosContador } from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { ComprasEmpresaComponent } from '../compras/compras.component';
import { GastosEmpresaComponent } from '../gastos/gastos.component';

const API = `${environment.apiUrl}/contador/empresas/41`;

const compraCaja = (id: number) => ({
  id,
  origen: 'caja',
  id_registro: null,
  fecha: '2026-11-10',
  proveedor: 'Doña Rosa',
  identificacion: '123',
  referencia: `R-${id}`,
  subtotal: 100,
  descuento: 0,
  impuesto_registrado: 0,
  total: 100,
  medio_pago: 'Efectivo',
  medio_tipo: 'EFECTIVO',
  adjunto: 'SIN_ADJUNTO',
  adjunto_url: null,
  estado: 'REGISTRADA',
});

const compraPortal = (idRegistro: number, extra: Record<string, unknown> = {}) => ({
  ...compraCaja(idRegistro),
  origen: 'portal',
  id_registro: idRegistro,
  id_tercero: 5,
  proveedor: 'Papas del Norte',
  concepto: 'Papa pastusa',
  adjunto: 'NO_APLICA',
  forma_pago: 'CONTADO',
  con_factura_electronica: false,
  medio_dian: '10',
  ...extra,
});

const gastoPortal = (idRegistro: number, extra: Record<string, unknown> = {}) => ({
  id: idRegistro,
  origen: 'portal',
  id_registro: idRegistro,
  fecha: '2026-11-12',
  concepto: 'Recibo de la luz',
  tercero: null,
  medio: 'Transferencia',
  medio_dian: '47',
  medio_tipo: 'BANCARIZADO',
  monto: 50000,
  subtotal: 50000,
  impuesto: 0,
  referencia: null,
  categoria: 'SERVICIOS_PUBLICOS',
  forma_pago: 'CONTADO',
  con_factura_electronica: false,
  estado: 'REGISTRADA',
  ...extra,
});

function resumen(rol: string | null): EmpresaResumen {
  return {
    id_negocio: 41,
    nombre: 'Negocio',
    rol,
    cifras: { soportado: false },
  } as unknown as EmpresaResumen;
}

describe('Compras y Gastos: registros del portal', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  function preparar(rol: string | null, query: Record<string, string> = {}) {
    const params = convertToParamMap(query);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        FichaEstado,
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(params), snapshot: { queryParamMap: params } },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const estado = TestBed.inject(FichaEstado);
    estado.fijar(41, '2026-11');
    estado.ponerResumen(resumen(rol));
  }

  async function montarCompras(rol: string | null, items: unknown[], soporte: unknown = null) {
    preparar(rol);
    const f = TestBed.createComponent(ComprasEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    http
      .expectOne((r) => r.url === `${API}/compras/efectivo`)
      .flush({ message: 'x' }, { status: 500, statusText: 'Error' });
    http
      .expectOne((r) => r.url === `${API}/compras`)
      .flush({
        success: true,
        data: {
          soportado: true,
          con_caja: true,
          items,
          total: items.length,
          totales: {
            subtotal: 0,
            descuento: 0,
            impuesto_registrado: 0,
            total: 0,
            n: items.length,
            sin_adjunto: 0,
          },
        },
      });
    f.detectChanges();
    await f.whenStable();
    const pedidos = http.match((r) => r.url.endsWith('/soporte'));
    for (const r of pedidos) {
      const docs =
        (soporte as Record<string, unknown>)?.[
          r.request.url.includes('/portal/') ? 'portal' : 'caja'
        ] ?? {};
      r.flush({ success: true, data: { habilitado: soporte !== null, documentos: docs } });
    }
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, pedidos };
  }

  it('una compra del portal lleva la pill «Portal», su concepto y «No aplica» en adjunto', async () => {
    const { el } = await montarCompras('CONTADOR', [compraCaja(1), compraPortal(1)]);
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].querySelector('.cp__portal')).toBeNull();
    expect(filas[1].querySelector('.cp__portal')?.textContent).toContain('Portal');
    expect(filas[1].textContent).toContain('Papa pastusa');
    expect(filas[1].querySelector('td[data-label="Adjunto"]')?.textContent).toContain('No aplica');
  });

  it('el DS se consulta aparte para la caja y para el portal, y no se confunden sus ids', async () => {
    const { el, pedidos } = await montarCompras('CONTADOR', [compraCaja(1), compraPortal(1)], {
      caja: {},
      portal: { '1': { id_documento: 'd', numero: 'DS77', estado: 'ACEPTADO', semanal: false } },
    });
    expect(pedidos.map((p) => p.request.url).sort()).toEqual([
      `${API}/compras/portal/soporte`,
      `${API}/compras/restaurante/soporte`,
    ]);
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].textContent).not.toContain('DS77'); // la compra 1 de la caja NO tiene DS
    expect(filas[1].textContent).toContain('DS77'); // el registro 1 del portal sí
  });

  it('quien puede emitir ve «Registrar compra», «Corregir» y «Anular» en sus registros', async () => {
    const { el } = await montarCompras('CONTADOR', [compraCaja(1), compraPortal(2)], {
      caja: {},
      portal: {},
    });
    expect(el.querySelector('.cp__barra .btn--primary')?.textContent).toContain('Registrar compra');
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].textContent).not.toContain('Corregir'); // lo de la caja no se toca desde el portal
    expect(filas[1].textContent).toContain('Corregir');
    expect(filas[1].textContent).toContain('Anular');
    expect(
      filas[1].querySelector('td[data-label="Documento soporte"] button')?.textContent,
    ).toContain('Documento');
  });

  it('el ADMINISTRADOR del negocio también registra', async () => {
    const { el } = await montarCompras('ADMINISTRADOR', [compraPortal(2)]);
    expect(el.querySelector('.cp__barra .btn--primary')).not.toBeNull();
  });

  it('el soporte de EscalApp (sin impersonar) y quien no tiene rol ven las compras sin botones de escritura', async () => {
    for (const rol of ['SOPORTE', null]) {
      TestBed.resetTestingModule();
      const { el } = await montarCompras(rol, [compraPortal(2)]);
      expect(el.querySelector('.cp__barra .btn--primary')).toBeNull();
      expect(el.textContent).not.toContain('Corregir');
      expect(el.textContent).not.toContain('Anular');
    }
  });

  it('con documento soporte no se corrige ni se anula y lo dice; con factura electrónica no ofrece DS', async () => {
    const { el } = await montarCompras(
      'CONTADOR',
      [
        compraPortal(2),
        compraPortal(3, { con_factura_electronica: true, cufe: 'ABC' }),
        compraPortal(4, { impuesto_registrado: 19000 }),
      ],
      {
        caja: {},
        portal: { '2': { id_documento: 'd', numero: 'DS1', estado: 'ACEPTADO', semanal: true } },
      },
    );
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].textContent).toContain('DS1 · semanal');
    expect(filas[0].textContent).not.toContain('Corregir');
    expect(filas[0].textContent).toContain('Con documento soporte');
    expect(filas[1].textContent).toContain('Con factura electrónica');
    expect(filas[1].querySelector('td[data-label="Documento soporte"] button')).toBeNull();
    expect(filas[2].querySelector('td[data-label="Documento soporte"] button')).toBeNull(); // con impuesto
  });

  it('un registro anulado se ve marcado y sin acciones', async () => {
    const { el } = await montarCompras('CONTADOR', [compraPortal(2, { estado: 'ANULADA' })], {
      caja: {},
      portal: {},
    });
    const fila = el.querySelector('tbody tr') as HTMLElement;
    expect(fila.textContent).toContain('Anulada · no suma');
    expect(fila.textContent).not.toContain('Corregir');
  });

  it('en un módulo sin caja, sin compras ofrece anotar la primera', async () => {
    preparar('CONTADOR');
    const f = TestBed.createComponent(ComprasEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    http
      .expectOne((r) => r.url === `${API}/compras/efectivo`)
      .flush({ message: 'x' }, { status: 500, statusText: 'Error' });
    http
      .expectOne((r) => r.url === `${API}/compras`)
      .flush({
        success: true,
        data: { soportado: true, con_caja: false, items: [], total: 0 },
      });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Todavía no hay compras anotadas en el portal');
    expect(el.textContent).toContain('Registrar compra');
  });

  async function montarGastos(
    rol: string | null,
    datos: GastosContador,
    query: Record<string, string> = {},
    soporte: Record<string, unknown> = {},
  ) {
    preparar(rol, query);
    const f = TestBed.createComponent(GastosEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    const lista = http.expectOne((r) => r.url === `${API}/gastos`);
    lista.flush({ success: true, data: datos });
    f.detectChanges();
    await f.whenStable();
    const pedidos = http.match((r) => r.url.endsWith('/soporte'));
    for (const r of pedidos) {
      const origen = r.request.url.split('/gastos/')[1].split('/')[0];
      r.flush({ success: true, data: { habilitado: true, documentos: soporte[origen] ?? {} } });
    }
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, lista, pedidos };
  }

  it('Gastos: «Todos» es el filtro predeterminado y ofrece cada origen', async () => {
    const { el, lista } = await montarGastos('CONTADOR', {
      soportado: true,
      origen: 'todos',
      origenes_disponibles: ['caja', 'portal'],
      items: [gastoPortal(3)],
      totales: { n: 1, monto: 50000 },
      total_filas: 1,
    } as unknown as GastosContador);
    expect(lista.request.params.has('origen')).toBe(false);
    const botones = [...el.querySelectorAll('.ui-filtro')].map((b) => b.textContent?.trim());
    expect(botones).toEqual(['Todos', 'Caja', 'Portal']);
    expect(el.querySelector('.ui-filtro--on')?.textContent?.trim()).toBe('Todos');
  });

  it('Gastos: el registro del portal muestra su origen, su categoría y las acciones de quien emite', async () => {
    const { el } = await montarGastos('CONTADOR', {
      soportado: true,
      origen: 'todos',
      origenes_disponibles: ['caja', 'portal'],
      items: [
        {
          id: 3,
          origen: 'caja',
          fecha: '2026-11-11',
          concepto: 'Hielo',
          tercero: null,
          medio: null,
          monto: 1000,
          referencia: null,
        },
        gastoPortal(3),
      ],
      totales: { n: 2, monto: 51000 },
      total_filas: 2,
    } as unknown as GastosContador);
    expect(el.querySelector('.gs__barra .btn--primary')?.textContent).toContain('Registrar gasto');
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[1].querySelector('td[data-label="Origen"]')?.textContent).toContain('Portal');
    expect(filas[1].textContent).toContain('Servicios públicos');
    expect(filas[1].textContent).toContain('Corregir');
    expect(filas[0].textContent).not.toContain('Corregir');
  });

  it('Gastos: el DS se consulta por origen y las llaves no se mezclan (mismo id en caja y portal)', async () => {
    const { el, pedidos } = await montarGastos(
      'CONTADOR',
      {
        soportado: true,
        origen: 'todos',
        origenes_disponibles: ['caja', 'portal'],
        items: [
          {
            id: 3,
            origen: 'caja',
            fecha: '2026-11-11',
            concepto: 'Hielo',
            tercero: null,
            medio: null,
            monto: 1000,
            referencia: null,
          },
          gastoPortal(3),
        ],
        totales: { n: 2, monto: 51000 },
        total_filas: 2,
      } as unknown as GastosContador,
      {},
      { portal: { '3': { id_documento: 'd', numero: 'DS9', estado: 'ACEPTADO', semanal: false } } },
    );
    expect(pedidos.map((p) => p.request.url).sort()).toEqual([
      `${API}/gastos/caja/soporte`,
      `${API}/gastos/portal/soporte`,
    ]);
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].textContent).not.toContain('DS9');
    expect(filas[1].textContent).toContain('DS9');
    expect(filas[1].textContent).not.toContain('Corregir'); // con DS, no se toca
  });

  it('Gastos: sin rol de emisión no hay botones de escritura', async () => {
    const { el } = await montarGastos('SOPORTE', {
      soportado: true,
      origenes_disponibles: ['portal'],
      items: [gastoPortal(3)],
      totales: { n: 1, monto: 50000 },
      total_filas: 1,
    } as unknown as GastosContador);
    expect(el.querySelector('.gs__barra .btn--primary')).toBeNull();
    expect(el.textContent).not.toContain('Corregir');
  });
});
