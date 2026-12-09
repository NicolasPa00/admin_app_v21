import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { FichaEstado } from './ficha-empresa/ficha-estado';
import { ContadorService } from '../../data-access/contador.service';
import { rangoValido } from './contador-utils';

/** El rango Desde/Hasta de toda la ficha (2026-12-09). */
describe('rango de la ficha', () => {
  it('rangoValido: solo con los dos extremos, que existan y vayan en orden', () => {
    expect(rangoValido('2026-12-01', '2026-12-15')).toEqual({
      desde: '2026-12-01',
      hasta: '2026-12-15',
    });
    expect(rangoValido('2026-12-01', null)).toBeNull();
    expect(rangoValido('2026-12-20', '2026-12-01')).toBeNull();
    expect(rangoValido('2026-02-30', '2026-03-01')).toBeNull();
  });

  it('FichaEstado: el rango manda sobre el mes en el texto y avisa cuando está a medias', () => {
    TestBed.configureTestingModule({ providers: [FichaEstado] });
    const e = TestBed.inject(FichaEstado);
    e.fijar(7, '2026-11');
    expect(e.rango()).toBeNull();
    expect(e.lapso()).toBe('noviembre de 2026');
    e.fijar(7, '2026-11', '2026-10-20', null);
    expect(e.rango()).toBeNull();
    expect(e.rangoIncompleto()).toBe(true);
    e.fijar(7, '2026-11', '2026-10-20', '2026-11-05');
    expect(e.rango()).toEqual({ desde: '2026-10-20', hasta: '2026-11-05' });
    expect(e.lapso()).toBe('el rango del 20-oct-2026 al 05-nov-2026');
  });
});

describe('ContadorService — rango y ventas sin documento', () => {
  let http: HttpTestingController;
  let svc: ContadorService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    svc = TestBed.inject(ContadorService);
  });
  afterEach(() => http.verify());

  const rango = { desde: '2026-11-10', hasta: '2026-11-20' };

  it('manda desde y hasta en resumen, ventas, compras y gastos y sus descargas', () => {
    svc.resumen(5, '2026-11', rango).subscribe();
    svc.ventas(5, '2026-11', rango).subscribe();
    svc.descargarVentas(5, '2026-11', rango).subscribe();
    svc.descargarComprasGastos(5, '2026-11', 'todo', undefined, rango).subscribe();
    for (const r of http.match(() => true)) {
      expect(r.request.params.get('desde'), r.request.url).toBe('2026-11-10');
      expect(r.request.params.get('hasta'), r.request.url).toBe('2026-11-20');
      expect(r.request.params.get('periodo')).toBe('2026-11');
      r.flush(r.request.responseType === 'blob' ? new Blob([]) : { data: {} });
    }
  });

  it('sin rango no manda desde ni hasta', () => {
    svc.ventas(5, '2026-11').subscribe();
    const r = http.expectOne((x) => x.url.endsWith('/empresas/5/ventas'));
    expect(r.request.params.has('desde')).toBe(false);
    r.flush({ data: { soportado: true } });
  });

  it('ventasSinDocumento pide la ruta nueva con día y página', () => {
    let total = -1;
    svc
      .ventasSinDocumento(5, { periodo: '2026-11', dia: '2026-11-10', pagina: 2, por_pagina: 50 })
      .subscribe((d) => (total = d.total));
    const r = http.expectOne((x) => x.url.endsWith('/empresas/5/ventas/sin-documento'));
    expect(r.request.params.get('dia')).toBe('2026-11-10');
    expect(r.request.params.get('pagina')).toBe('2');
    r.flush({ data: { soportado: true, items: [], total: 3 } });
    expect(total).toBe(3);
  });
});
