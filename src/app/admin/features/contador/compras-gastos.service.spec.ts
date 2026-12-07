import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../environments/environment';
import { ContadorService } from '../../data-access/contador.service';
import { SoporteContadorService } from './soporte/soporte.service';

const API = `${environment.apiUrl}/contador/empresas/41`;

describe('Servicios de compras y gastos', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  function servicios() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    return { c: TestBed.inject(ContadorService), s: TestBed.inject(SoporteContadorService) };
  }

  it('informe de efectivo y gastos: rutas y parámetros; un filtro vacío no viaja', () => {
    const { c } = servicios();
    c.comprasEfectivo(41, 2026).subscribe();
    const e = http.expectOne((r) => r.url === `${API}/compras/efectivo`);
    expect(e.request.params.get('anio')).toBe('2026');
    e.flush({ success: true, data: {} });
    c.gastos(41, { periodo: '2026-11', origen: 'escalapp', q: '', pagina: 2 }).subscribe();
    const g = http.expectOne((r) => r.url === `${API}/gastos`);
    expect(g.request.params.get('origen')).toBe('escalapp');
    expect(g.request.params.get('pagina')).toBe('2');
    expect(g.request.params.has('q')).toBe(false);
    g.flush({ success: true, data: null });
  });

  it('las descargas usan las rutas .xlsx', () => {
    const { c } = servicios();
    c.descargarComprasEfectivo(41, 2026).subscribe();
    http.expectOne((r) => r.url === `${API}/compras/efectivo.xlsx`).flush(new Blob(['x']));
    c.descargarGastos(41, '2026-11', 'caja').subscribe();
    const r = http.expectOne((x) => x.url === `${API}/gastos.xlsx`);
    expect(r.request.params.get('origen')).toBe('caja');
    r.flush(new Blob(['x']));
  });

  it('el DS de un gasto y el semanal llevan la Idempotency-Key', () => {
    const { s } = servicios();
    s.emitirDesdeGasto(41, 'caja', 7, { id_tercero: 3 }, 'llave-1').subscribe();
    const a = http.expectOne(`${API}/gastos/caja/7/soporte`);
    expect(a.request.method).toBe('POST');
    expect(a.request.headers.get('Idempotency-Key')).toBe('llave-1');
    a.flush({ success: true, data: {} });
    s.emitirSemanal(
      41,
      { id_tercero: 3, semana: '2026-11-24', items: [{ origen: 'gasto_caja', id: 7 }] },
      'llave-2',
    ).subscribe();
    const b = http.expectOne(`${API}/soporte/semanal`);
    expect(b.request.headers.get('Idempotency-Key')).toBe('llave-2');
    b.flush({ success: true, data: {} });
  });

  it('candidatos semanales acepta un objeto o una lista directa; DS de gastos vacío = no habilitado', () => {
    const { s } = servicios();
    let r: unknown;
    s.candidatosSemanales(41, 3, '2026-11-24').subscribe((x) => (r = x));
    http
      .expectOne((q) => q.url === `${API}/soporte/semanal/candidatos`)
      .flush({ success: true, data: [{ origen: 'gasto_caja', id: 1 }] });
    expect((r as { items: unknown[] }).items.length).toBe(1);
    s.dsDeGastos(41, 'escalapp', [1, 2]).subscribe((x) => (r = x));
    http
      .expectOne((q) => q.url === `${API}/gastos/escalapp/soporte`)
      .flush({ success: true, data: null });
    expect(r).toEqual({ habilitado: false, documentos: {} });
  });
  it('compras y gastos juntos: ruta, tipo y filtros; el Excel y el aviso de proveedor', () => {
    const { c } = servicios();
    c.comprasGastos(41, { periodo: '2026-11', tipo: 'gastos', origen: 'caja', q: '' }).subscribe();
    const l = http.expectOne((r) => r.url === `${API}/compras-gastos`);
    expect(l.request.params.get('tipo')).toBe('gastos');
    expect(l.request.params.get('origen')).toBe('caja');
    expect(l.request.params.has('q')).toBe(false);
    l.flush({ success: true, data: null });

    c.descargarComprasGastos(41, '2026-11', 'compras').subscribe();
    const x = http.expectOne((r) => r.url === `${API}/compras-gastos.xlsx`);
    expect(x.request.params.get('tipo')).toBe('compras');
    x.flush(new Blob(['x']));

    let r: unknown;
    c.esProveedor(41, '900.555.111-2').subscribe((v) => (r = v));
    const p = http.expectOne((q) => q.url === `${API}/proveedores/es-proveedor`);
    expect(p.request.params.get('documento')).toBe('900.555.111-2');
    p.flush({ success: true, data: { es_proveedor: true, nombre: 'Gaseosas Lux' } });
    expect(r).toEqual({ es_proveedor: true, nombre: 'Gaseosas Lux' });
  });
});
