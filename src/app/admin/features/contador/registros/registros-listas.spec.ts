import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { EmpresaResumen } from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { ComprasGastosEmpresaComponent } from '../compras-gastos/compras-gastos.component';

const API = `${environment.apiUrl}/contador/empresas/41`;

const compraCaja = (id: number) => ({
  tipo: 'COMPRA',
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
  tipo: 'GASTO',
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

describe('Compras y gastos: registros del portal', () => {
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

  /** Monta la pestaña única con las filas dadas; `soporte` se reparte por «compra:caja», «gasto:portal»… */
  async function montar(
    rol: string | null,
    items: unknown[],
    soporte: Record<string, unknown> | null = null,
    extra: Record<string, unknown> = {},
    query: Record<string, string> = {},
  ) {
    preparar(rol, query);
    const f = TestBed.createComponent(ComprasGastosEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    http
      .expectOne((r) => r.url === `${API}/compras/efectivo`)
      .flush({ message: 'x' }, { status: 500, statusText: 'Error' });
    const lista = http.expectOne((r) => r.url === `${API}/compras-gastos`);
    lista.flush({
      success: true,
      data: {
        soportado: true,
        con_caja: true,
        origenes_disponibles: ['caja', 'portal'],
        items,
        total: items.length,
        totales: {
          compras: {
            subtotal: 0,
            descuento: 0,
            impuesto_registrado: 0,
            total: 0,
            n: 0,
            sin_adjunto: 0,
          },
          gastos: { n: 0, monto: 0 },
          n: items.length,
          total: 0,
        },
        ...extra,
      },
    });
    f.detectChanges();
    await f.whenStable();
    const pedidos = http.match((r) => r.url.endsWith('/soporte'));
    for (const r of pedidos) {
      const url = r.request.url;
      const llave = url.includes('/compras/')
        ? `compra:${url.includes('/portal/') ? 'portal' : 'caja'}`
        : `gasto:${url.split('/gastos/')[1].split('/')[0]}`;
      const docs = (soporte as Record<string, unknown>)?.[llave] ?? {};
      r.flush({ success: true, data: { habilitado: soporte !== null, documentos: docs } });
    }
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, pedidos, lista };
  }

  const boton = (el: HTMLElement) => el.querySelector('.cg__barra .btn--primary');

  it('una compra del portal lleva la pill «Portal» y su concepto; la de la caja, no', async () => {
    const { el } = await montar('CONTADOR', [compraCaja(1), compraPortal(1)]);
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].querySelector('.cg__portal')).toBeNull();
    expect(filas[1].querySelector('.cg__portal')?.textContent).toContain('Portal');
    expect(filas[1].textContent).toContain('Papa pastusa');
    expect(filas[1].textContent).not.toContain('Sin adjunto'); // el portal no lleva adjunto
  });

  it('el DS se consulta aparte para la caja y para el portal, y no se confunden sus ids', async () => {
    const { el, pedidos } = await montar('CONTADOR', [compraCaja(1), compraPortal(1)], {
      'compra:caja': {},
      'compra:portal': {
        '1': { id_documento: 'd', numero: 'DS77', estado: 'ACEPTADO', semanal: false },
      },
    });
    expect(pedidos.map((p) => p.request.url).sort()).toEqual([
      `${API}/compras/portal/soporte`,
      `${API}/compras/restaurante/soporte`,
    ]);
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].textContent).not.toContain('DS77'); // la compra 1 de la caja NO tiene DS
    expect(filas[1].textContent).toContain('DS77'); // el registro 1 del portal sí
  });

  it('quien puede emitir ve un solo botón «Registrar compra o gasto», «Corregir» y «Anular» en sus registros', async () => {
    const { el } = await montar('CONTADOR', [compraCaja(1), compraPortal(2)], {
      'compra:caja': {},
      'compra:portal': {},
    });
    expect(boton(el)?.textContent).toContain('Registrar compra o gasto');
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].textContent).not.toContain('Corregir'); // lo de la caja no se toca desde el portal
    expect(filas[1].textContent).toContain('Corregir');
    expect(filas[1].textContent).toContain('Anular');
    expect(
      filas[1].querySelector('td[data-label="Documento soporte"] button')?.textContent,
    ).toContain('Documento');
  });

  it('el ADMINISTRADOR del negocio también registra', async () => {
    const { el } = await montar('ADMINISTRADOR', [compraPortal(2)]);
    expect(boton(el)).not.toBeNull();
  });

  it('el soporte de EscalApp (sin impersonar) y quien no tiene rol ven la lista sin botones de escritura', async () => {
    for (const rol of ['SOPORTE', null]) {
      TestBed.resetTestingModule();
      const { el } = await montar(rol, [compraPortal(2), gastoPortal(3)]);
      expect(boton(el)).toBeNull();
      expect(el.textContent).not.toContain('Corregir');
      expect(el.textContent).not.toContain('Anular');
    }
  });

  it('con documento soporte no se corrige ni se anula y lo dice; con factura electrónica no ofrece DS', async () => {
    const { el } = await montar(
      'CONTADOR',
      [
        compraPortal(2),
        compraPortal(3, { con_factura_electronica: true, cufe: 'ABC' }),
        compraPortal(4, { impuesto_registrado: 19000 }),
      ],
      {
        'compra:caja': {},
        'compra:portal': {
          '2': { id_documento: 'd', numero: 'DS1', estado: 'ACEPTADO', semanal: true },
        },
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
    const { el } = await montar('CONTADOR', [compraPortal(2, { estado: 'ANULADA' })], {
      'compra:caja': {},
      'compra:portal': {},
    });
    const fila = el.querySelector('tbody tr') as HTMLElement;
    expect(fila.textContent).toContain('Anulada · no suma');
    expect(fila.textContent).not.toContain('Corregir');
  });

  it('en un módulo sin caja, sin registros ofrece anotar el primero', async () => {
    const { el } = await montar('CONTADOR', [], null, { con_caja: false, origenes_disponibles: ['portal'] });
    expect(el.textContent).toContain('Todavía no hay compras ni gastos');
    expect(el.textContent).toContain('Registrar compra o gasto');
  });

  it('un gasto del portal muestra su origen, su categoría y las acciones de quien emite', async () => {
    const { el } = await montar('CONTADOR', [
      {
        tipo: 'GASTO',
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
    ]);
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[1].querySelector('.cg__portal')?.textContent).toContain('Portal');
    expect(filas[1].querySelector('td[data-label="Tipo"]')?.textContent).toContain('Gasto');
    expect(filas[1].textContent).toContain('Servicios públicos');
    expect(filas[1].textContent).toContain('Corregir');
    expect(filas[0].textContent).not.toContain('Corregir');
  });

  it('el DS de los gastos se consulta por origen y las llaves no se mezclan con las de las compras ni entre sí', async () => {
    const { el, pedidos } = await montar(
      'CONTADOR',
      [
        compraCaja(3),
        {
          tipo: 'GASTO',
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
      {
        'gasto:portal': {
          '3': { id_documento: 'd', numero: 'DS9', estado: 'ACEPTADO', semanal: false },
        },
      },
    );
    expect(pedidos.map((p) => p.request.url).sort()).toEqual([
      `${API}/compras/restaurante/soporte`,
      `${API}/gastos/caja/soporte`,
      `${API}/gastos/portal/soporte`,
    ]);
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].textContent).not.toContain('DS9'); // la compra 3 de la caja
    expect(filas[1].textContent).not.toContain('DS9'); // el gasto 3 de la caja
    expect(filas[2].textContent).toContain('DS9'); // el gasto 3 del portal
    expect(filas[2].textContent).not.toContain('Corregir'); // con DS, no se toca
  });
});
