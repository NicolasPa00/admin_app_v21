import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ContadorService, nombreDeDisposicion } from './contador.service';
import { Empresa } from '../models/contador.models';
import { environment } from '../../../environments/environment';

const API = `${environment.apiUrl}/contador`;

function empresaDePrueba(cambios: Partial<Empresa> = {}): Empresa {
  return {
    id_negocio: 41,
    nombre: 'Mi Pueblo Pastuso',
    modulo: 'RESTAURANTE',
    rol: 'CONTADOR',
    fiscal: {
      numero_documento: '900123456',
      dv: '7',
      razon_social: 'Mi Pueblo SAS',
      regimen: 'ORDINARIO',
      responsable_iva: false,
      responsable_inc: true,
      completo: true,
    },
    fe: { configurada: true, estado: 'ACTIVO', ambiente: 'PRODUCCION' },
    cifras: {
      ventas_cobradas: 14518700,
      propina: 0,
      pedidos: 664,
      documentado: 5736700,
      documentos: 286,
      compras: 0,
      compras_n: 0,
      soportado: true,
    },
    alertas: [],
    semaforo: 'VERDE',
    ...cambios,
  };
}

describe('ContadorService', () => {
  let service: ContadorService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ContadorService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('carga «Mis empresas» con el periodo y deja la lista en las señales', () => {
    let recibido: unknown = null;
    service.cargarEmpresas('2026-11').subscribe((r) => (recibido = r));
    expect(service.cargando()).toBe(true);

    const req = http.expectOne((r) => r.url === `${API}/empresas`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('periodo')).toBe('2026-11');
    req.flush({
      success: true,
      message: 'ok',
      data: { periodo: '2026-11', empresas: [empresaDePrueba()] },
    });

    expect(service.cargando()).toBe(false);
    expect(service.empresas().length).toBe(1);
    expect(service.empresas()[0].nombre).toBe('Mi Pueblo Pastuso');
    expect(service.periodo()).toBe('2026-11');
    expect((recibido as { empresas: Empresa[] }).empresas.length).toBe(1);
  });

  it('sin `data`, la lista queda vacía y no se rompe', () => {
    service.cargarEmpresas('2026-11').subscribe();
    http.expectOne((r) => r.url === `${API}/empresas`).flush({ success: true, message: 'ok' });
    expect(service.empresas()).toEqual([]);
  });

  it('documentos manda solo los filtros con valor (un filtro vacío no viaja)', () => {
    service
      .documentos(41, {
        periodo: '2026-11',
        estado: 'RECHAZADO',
        tipo: '',
        q: '',
        pagina: 2,
        por_pagina: 50,
      })
      .subscribe();
    const req = http.expectOne((r) => r.url === `${API}/empresas/41/documentos`);
    expect(req.request.params.get('estado')).toBe('RECHAZADO');
    expect(req.request.params.get('pagina')).toBe('2');
    expect(req.request.params.has('tipo')).toBe(false);
    expect(req.request.params.has('q')).toBe(false);
    req.flush({ success: true, message: 'ok', data: { configurada: false, items: [] } });
  });

  it('compras con soportado:false llega tal cual', () => {
    let datos: unknown = null;
    service.compras(7, { periodo: '2026-11' }).subscribe((d) => (datos = d));
    http
      .expectOne((r) => r.url === `${API}/empresas/7/compras`)
      .flush({ success: true, message: 'ok', data: { soportado: false } });
    expect(datos).toEqual({ soportado: false, items: [] });
  });

  it('una descarga es un Blob y toma el nombre de Content-Disposition', () => {
    let archivo: { blob: Blob; nombre: string } | null = null;
    service.descargarVentas(41, '2026-11').subscribe((a) => (archivo = a));
    const req = http.expectOne((r) => r.url === `${API}/empresas/41/ventas.xlsx`);
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.get('periodo')).toBe('2026-11');
    req.flush(new Blob(['xlsx']), {
      headers: { 'Content-Disposition': 'attachment; filename="mi-pueblo-ventas-2026-11.xlsx"' },
    });
    expect(archivo!.nombre).toBe('mi-pueblo-ventas-2026-11.xlsx');
    expect(archivo!.blob instanceof Blob).toBe(true);
  });

  it('sin Content-Disposition usa un nombre por defecto; el XML va por su id', () => {
    let archivo: { nombre: string } | null = null;
    service.descargarXml(41, 'a1b2', 'POS-12').subscribe((a) => (archivo = a));
    http.expectOne(`${API}/empresas/41/documentos/a1b2/xml`).flush(new Blob(['<xml/>']));
    expect(archivo!.nombre).toBe('POS-12.xml');
  });
});

describe('nombreDeDisposicion', () => {
  it('entiende filename* con tildes (RFC 5987)', () =>
    expect(nombreDeDisposicion("attachment; filename*=UTF-8''pi%C3%B1a-compras.xlsx")).toBe(
      'piña-compras.xlsx',
    ));
  it('entiende filename sin comillas', () =>
    expect(nombreDeDisposicion('attachment; filename=reporte.xlsx')).toBe('reporte.xlsx'));
  it('null si no hay cabecera', () => expect(nombreDeDisposicion(null)).toBeNull());
});
