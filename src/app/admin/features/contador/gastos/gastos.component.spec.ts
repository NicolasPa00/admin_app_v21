import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { GastosContador } from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { GastosEmpresaComponent } from './gastos.component';

const API = `${environment.apiUrl}/contador/empresas/41`;

function gastos(cambios: Partial<GastosContador> = {}): GastosContador {
  return {
    soportado: true,
    items: [
      {
        id: 7,
        origen: 'caja',
        fecha: '2026-11-12',
        concepto: 'Compra de hielo',
        tercero: null,
        medio: 'Efectivo',
        medio_tipo: 'EFECTIVO',
        monto: 25000,
        referencia: null,
        id_caja: 3,
      },
      {
        id: 8,
        origen: 'caja',
        fecha: '2026-11-13',
        concepto: 'Gas',
        tercero: null,
        medio: null,
        medio_tipo: 'SIN_MEDIO',
        monto: 80000,
        referencia: 'G-8',
      },
    ],
    totales: { n: 2, monto: 105000 },
    pagina: 1,
    por_pagina: 50,
    total_filas: 2,
    origenes_disponibles: ['caja'],
    ...cambios,
  };
}

describe('GastosEmpresaComponent', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  async function montar(
    query: Record<string, string>,
    datos: GastosContador,
    soporte: Record<string, unknown> = { habilitado: false, documentos: {} },
  ) {
    const params = convertToParamMap(query);
    TestBed.configureTestingModule({
      imports: [GastosEmpresaComponent],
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
    TestBed.inject(FichaEstado).fijar(41, '2026-11');
    const f = TestBed.createComponent(GastosEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    const lista = http.expectOne((r) => r.url === `${API}/gastos`);
    lista.flush({ success: true, data: datos });
    f.detectChanges();
    await f.whenStable();
    const ds = http.match((r) => r.url.endsWith('/soporte'));
    for (const r of ds) r.flush({ success: true, data: soporte });
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, lista, ds };
  }

  it('pide el periodo, deja que el servidor elija el origen y lista con totales', async () => {
    const { el, lista } = await montar({}, gastos());
    expect(lista.request.params.get('periodo')).toBe('2026-11');
    expect(lista.request.params.has('origen')).toBe(false);
    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    expect(el.querySelector('.ct-totales')?.textContent).toContain('Monto');
    const cabeceras = [...el.querySelectorAll('th')].map((th) => th.textContent?.trim());
    expect(cabeceras).not.toContain('Tercero');
  });

  it('el filtro de origen solo sale si el servidor ofrece más de uno', async () => {
    const a = await montar({}, gastos());
    expect(a.el.querySelector('.ui-filtros')).toBeNull();
    TestBed.resetTestingModule();
    const b = await montar(
      { origen: 'escalapp' },
      gastos({
        origenes_disponibles: ['caja', 'escalapp'],
        items: [
          {
            id: 1,
            origen: 'escalapp',
            fecha: '2026-11-02',
            concepto: 'Servidor',
            tercero: 'Vultr',
            medio: 'Tarjeta',
            medio_tipo: 'BANCARIZADO',
            monto: 90000,
            referencia: 'G-1',
            moneda: 'USD',
            monto_original: 20,
          },
        ],
      }),
    );
    expect(b.lista.request.params.get('origen')).toBe('escalapp');
    const botones = [...b.el.querySelectorAll('.ui-filtro')].map((x) => x.textContent?.trim());
    expect(botones).toEqual(['Todos', 'Caja', 'EscalApp']);
    expect(b.el.querySelector('.ui-filtro--on')?.textContent?.trim()).toBe('EscalApp');
    expect(b.el.textContent).toContain('Vultr');
    expect(b.el.textContent).toContain('20 USD');
  });

  it('con el DS habilitado muestra el número, «semanal» y el botón de los que faltan', async () => {
    const { el, ds } = await montar({}, gastos(), {
      habilitado: true,
      documentos: { '7': { id_documento: 'a', numero: 'DS55', estado: 'ACEPTADO', semanal: true } },
    });
    expect(ds[0].request.url).toBe(`${API}/gastos/caja/soporte`);
    expect(ds[0].request.params.get('ids')).toBe('7,8');
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].textContent).toContain('DS55 · semanal');
    expect(filas[1].querySelector('button.ct-icon-btn')?.textContent).toContain('Documento');
  });

  it('un gasto sin tasa de cambio muestra el aviso y no ofrece el documento soporte', async () => {
    const { el, ds } = await montar(
      { origen: 'escalapp' },
      gastos({
        origenes_disponibles: ['caja', 'escalapp'],
        items: [
          {
            id: 2,
            origen: 'escalapp',
            fecha: '2026-11-03',
            concepto: 'Dominio',
            tercero: 'Registrador',
            medio: 'Tarjeta',
            medio_tipo: 'BANCARIZADO',
            monto: null,
            sin_tasa: true,
            referencia: 'G-2',
            moneda: 'USD',
            monto_original: 20,
          },
        ],
        totales: { n: 1, monto: 0, sin_tasa: 1 },
      }),
      { habilitado: true, documentos: {} },
    );
    expect(ds.length).toBe(1);
    const fila = el.querySelector('tbody tr') as HTMLElement;
    expect(fila.textContent).toContain('Sin tasa de cambio');
    expect(fila.textContent).toContain('20 USD');
    expect(fila.querySelector('button.ct-icon-btn')).toBeNull();
    expect(el.querySelector('.ct-totales')?.textContent).toContain('Sin tasa de cambio');
  });

  it('sin DS habilitado no hay columna de documento soporte', async () => {
    const { el } = await montar({}, gastos());
    expect(el.textContent).not.toContain('Documento soporte');
  });

  it('un módulo que no los lee lo dice y no ofrece nada más', async () => {
    const { el } = await montar({}, { soportado: false, items: [] });
    expect(el.textContent).toContain('todavía no se leen desde el portal');
    expect(el.querySelector('table')).toBeNull();
  });

  it('sin gastos explica de dónde salen', async () => {
    const { el } = await montar({}, gastos({ items: [], totales: { n: 0, monto: 0 } }));
    expect(el.textContent).toContain('Todavía no hay gastos en');
  });
});
