import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Observable } from 'rxjs';

import { ContabilidadService } from './contabilidad.service';
import { environment } from '../../../../../environments/environment';

const BASE = `${environment.apiUrl}/contador/empresas/41/contabilidad`;

describe('ContabilidadService', () => {
  let api: ContabilidadService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ContabilidadService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('toda escritura lleva la Idempotency-Key que le dan, con su método y su ruta', () => {
    const casos: [(k: string) => Observable<unknown>, string, string][] = [
      [(k) => api.crearCuenta(41, { codigo: '110505', nombre: 'Caja' }, k), 'POST', 'cuentas'],
      [(k) => api.actualizarCuenta(41, 7, { nombre: 'Caja' }, k), 'PUT', 'cuentas/7'],
      [(k) => api.eliminarCuenta(41, 7, k), 'POST', 'cuentas/7/eliminar'],
      [(k) => api.sembrarPuc(41, k), 'POST', 'cuentas/sembrar'],
      [
        (k) => api.importarPuc(41, { archivo_base64: 'YQ==', nombre_archivo: 'p.csv' }, k),
        'POST',
        'cuentas/importar',
      ],
      [(k) => api.crearTercero(41, { nombre: 'Ana' }, k), 'POST', 'terceros'],
      [(k) => api.actualizarTercero(41, 3, { nombre: 'Ana' }, k), 'PUT', 'terceros/3'],
      [(k) => api.crearCentro(41, { codigo: 'ADM', nombre: 'A' }, k), 'POST', 'centros-costo'],
      [(k) => api.actualizarCentro(41, 2, { nombre: 'A' }, k), 'PUT', 'centros-costo/2'],
      [
        (k) =>
          api.crearComprobante(41, { id_tipo_comprobante: 1, fecha: '2026-12-04', lineas: [] }, k),
        'POST',
        'comprobantes',
      ],
      [
        (k) =>
          api.editarComprobante(
            41,
            9,
            { id_tipo_comprobante: 1, fecha: '2026-12-04', lineas: [] },
            k,
          ),
        'PUT',
        'comprobantes/9',
      ],
      [(k) => api.contabilizar(41, 9, k), 'POST', 'comprobantes/9/contabilizar'],
      [(k) => api.anular(41, 9, 'Error de digitación', k), 'POST', 'comprobantes/9/anular'],
      [(k) => api.eliminarComprobante(41, 9, k), 'POST', 'comprobantes/9/eliminar'],
      [
        (k) => api.importarTerceros(41, { archivo_base64: 'YQ==', nombre_archivo: 't.csv' }, k),
        'POST',
        'terceros/importar',
      ],
      [
        (k) => api.aplicarSaldos(41, { archivo_base64: 'YQ==', fecha_corte: '2026-10-31' }, k),
        'POST',
        'saldos-iniciales',
      ],
    ];
    for (const [i, [llamar, metodo, ruta]] of casos.entries()) {
      // Una llave distinta por caso: se comprueba que viaja justo la que se pasó.
      const llave = `portal-llave-${i}`;
      llamar(llave).subscribe();
      const r = http.expectOne(`${BASE}/${ruta}`);
      expect(r.request.method).toBe(metodo);
      expect(r.request.headers.get('Idempotency-Key')).toBe(llave);
      r.flush({ success: true, data: {} });
    }
  });

  it('no hay DELETE: borrar es POST …/eliminar', () => {
    api.eliminarComprobante(41, 5, 'k1').subscribe();
    const r = http.expectOne(`${BASE}/comprobantes/5/eliminar`);
    expect(r.request.method).toBe('POST');
    r.flush({ success: true, data: { id_comprobante: 5, eliminado: true } });
  });

  it('la vista previa del PUC no escribe: va sin Idempotency-Key y con el archivo en base64', () => {
    api.vistaPreviaPuc(41, { archivo_base64: 'YQ==', nombre_archivo: 'puc.csv' }).subscribe();
    const r = http.expectOne(`${BASE}/cuentas/importar/vista-previa`);
    expect(r.request.method).toBe('POST');
    expect(r.request.headers.has('Idempotency-Key')).toBe(false);
    expect(r.request.body).toEqual({ archivo_base64: 'YQ==', nombre_archivo: 'puc.csv' });
    r.flush({ success: true, data: { resumen: {} } });
  });

  it('el anular manda el motivo; las líneas viajan con los montos como texto', () => {
    api.anular(41, 9, 'Se registró dos veces', 'k').subscribe();
    const a = http.expectOne(`${BASE}/comprobantes/9/anular`);
    expect(a.request.body).toEqual({ motivo: 'Se registró dos veces' });
    a.flush({ success: true, data: {} });

    api
      .crearComprobante(
        41,
        {
          id_tipo_comprobante: 1,
          fecha: '2026-12-04',
          lineas: [
            { id_cuenta: 5, debito: '0.10', credito: '0.00' },
            { id_cuenta: 6, debito: '0.00', credito: '0.10' },
          ],
        },
        'k',
      )
      .subscribe();
    const c = http.expectOne(`${BASE}/comprobantes`);
    expect(c.request.body.lineas[0].debito).toBe('0.10');
    expect(typeof c.request.body.lineas[1].credito).toBe('string');
    c.flush({ success: true, data: {} });
  });

  it('los filtros vacíos no viajan (el validador los rechazaría)', () => {
    api.comprobantes(41, { desde: '2026-12-01', hasta: null, estado: null, pagina: 2 }).subscribe();
    const r = http.expectOne((req) => req.url === `${BASE}/comprobantes`);
    expect(r.request.params.get('desde')).toBe('2026-12-01');
    expect(r.request.params.has('hasta')).toBe(false);
    expect(r.request.params.has('estado')).toBe(false);
    expect(r.request.params.get('pagina')).toBe('2');
    r.flush({ success: true, data: { total: 0, pagina: 2, por_pagina: 50, items: [] } });

    api.cuentas(41, { soloMovimiento: true, estado: 'A' }).subscribe();
    const c = http.expectOne((req) => req.url === `${BASE}/cuentas`);
    expect(c.request.params.get('solo_movimiento')).toBe('true');
    expect(c.request.params.get('estado')).toBe('A');
    expect(c.request.params.has('q')).toBe(false);
    c.flush({ success: true, data: [] });
  });

  it('el balance pide rango y nivel, y el Excel baja como archivo con su nombre', () => {
    const rango = { desde: '2026-11-01', hasta: '2026-11-30' };
    api.balance(41, rango, 4).subscribe();
    const b = http.expectOne((req) => req.url === `${BASE}/balance-prueba`);
    expect(b.request.params.get('nivel')).toBe('4');
    expect(b.request.params.has('incluir_ceros')).toBe(false);
    b.flush({ success: true, data: {} });

    let nombre = '';
    api.auxiliarXlsx(41, rango, { id_cuenta: 7, id_tercero: null }).subscribe((a) => {
      nombre = a.nombre;
    });
    const x = http.expectOne((req) => req.url === `${BASE}/auxiliar.xlsx`);
    expect(x.request.responseType).toBe('blob');
    expect(x.request.params.get('id_cuenta')).toBe('7');
    expect(x.request.params.has('id_tercero')).toBe(false);
    x.flush(new Blob(['x']), {
      headers: { 'Content-Disposition': 'attachment; filename="auxiliar-1105.xlsx"' },
    });
    expect(nombre).toBe('auxiliar-1105.xlsx');
  });

  it('C1: las vistas previas no llevan Idempotency-Key y mandan el archivo y la fecha de corte', () => {
    api.vistaPreviaTerceros(41, { archivo_base64: 'YQ==', nombre_archivo: 't.csv' }).subscribe();
    const t = http.expectOne(`${BASE}/terceros/importar/vista-previa`);
    expect(t.request.method).toBe('POST');
    expect(t.request.headers.has('Idempotency-Key')).toBe(false);
    t.flush({ success: true, data: {} });

    api
      .vistaPreviaSaldos(41, {
        archivo_base64: 'YQ==',
        nombre_archivo: 's.csv',
        fecha_corte: '2026-10-31',
      })
      .subscribe();
    const s = http.expectOne(`${BASE}/saldos-iniciales/vista-previa`);
    expect(s.request.headers.has('Idempotency-Key')).toBe(false);
    expect(s.request.body).toEqual({
      archivo_base64: 'YQ==',
      nombre_archivo: 's.csv',
      fecha_corte: '2026-10-31',
    });
    s.flush({ success: true, data: {} });
  });

  it('C1: la plantilla baja como archivo, con el nombre del servidor o uno por defecto', () => {
    const nombres: string[] = [];
    api.plantilla(41, 'saldos-iniciales.xlsx').subscribe((a) => nombres.push(a.nombre));
    const a = http.expectOne(`${BASE}/plantillas/saldos-iniciales.xlsx`);
    expect(a.request.method).toBe('GET');
    expect(a.request.responseType).toBe('blob');
    a.flush(new Blob(['x']), {
      headers: { 'Content-Disposition': 'attachment; filename="plantilla-saldos-iniciales.xlsx"' },
    });
    api.plantilla(41, 'puc.xlsx').subscribe((x) => nombres.push(x.nombre));
    http.expectOne(`${BASE}/plantillas/puc.xlsx`).flush(new Blob(['x']));
    expect(nombres).toEqual(['plantilla-saldos-iniciales.xlsx', 'plantilla-puc.xlsx']);
  });
});
