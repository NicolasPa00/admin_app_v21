import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { EmisionContadorService, errorDeEmision, nuevaLlave } from './emision.service';
import { environment } from '../../../../../environments/environment';

const API = `${environment.apiUrl}/contador/empresas`;

describe('EmisionContadorService', () => {
  let service: EmisionContadorService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(EmisionContadorService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('toda escritura lleva la Idempotency-Key que le dan', () => {
    service.crearFactura(41, {} as never, 'portal-llave-1').subscribe();
    const f = http.expectOne(`${API}/41/facturas`);
    expect(f.request.method).toBe('POST');
    expect(f.request.headers.get('Idempotency-Key')).toBe('portal-llave-1');
    f.flush({ success: true, data: { id_documento: 'x' } });

    service
      .corregirComprador(
        41,
        'doc-1',
        { tipo_persona: '2', tipo_documento: '13', numero_documento: '1' },
        'k2',
      )
      .subscribe();
    const c = http.expectOne(`${API}/41/documentos/doc-1/comprador`);
    expect(c.request.method).toBe('PUT');
    expect(c.request.headers.get('Idempotency-Key')).toBe('k2');
    c.flush({ success: true, data: {} });

    const casos: [() => import('rxjs').Observable<unknown>, string][] = [
      [
        () => service.notaCredito(41, 'd', { concepto: '1', motivo: 'm', lineas: [] }, 'k'),
        'nota-credito',
      ],
      [
        () => service.notaDebito(41, 'd', { concepto: '1', motivo: 'm', lineas: [] }, 'k'),
        'nota-debito',
      ],
      [() => service.reintentar(41, 'd', 'k'), 'reintentar'],
      [() => service.reenviarCorreo(41, 'd', { correo: 'a@b.co' }, 'k'), 'reenviar-correo'],
      [() => service.anular(41, 'd', 'motivo largo', 'k'), 'anular'],
    ];
    for (const [llamar, ruta] of casos) {
      llamar().subscribe();
      const r = http.expectOne(`${API}/41/documentos/d/${ruta}`);
      expect(r.request.headers.get('Idempotency-Key')).toBe('k');
      r.flush({ success: true, data: {} });
    }
  });

  it('las lecturas no llevan llave', () => {
    service.estado(41).subscribe();
    const e = http.expectOne(`${API}/41/emision/estado`);
    expect(e.request.headers.has('Idempotency-Key')).toBe(false);
    e.flush({ success: true, data: {} });

    service.buscarComprador(41, '31', ' 900123456 ').subscribe();
    const c = http.expectOne((r) => r.url === `${API}/41/comprador`);
    expect(c.request.params.get('numero_documento')).toBe('900123456');
    c.flush({ success: true, data: { encontrado: false } });
  });

  it('nuevaLlave cumple el formato que acepta el servidor y no se repite', () => {
    const a = nuevaLlave();
    const b = nuevaLlave();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9:_-]{8,100}$/);
  });

  it('errorDeEmision trae el code, el mensaje y las coincidencias del posible duplicado', () => {
    const e = errorDeEmision(
      new HttpErrorResponse({
        status: 409,
        error: {
          code: 'FE_POSIBLE_DUPLICADO',
          message: 'Hay una factura igual',
          data: { coincidencias: [{ numero: 'SETP1', fecha: '2026-11-30T10:00:00', total: 1000 }] },
        },
      }),
      'x',
    );
    expect(e.code).toBe('FE_POSIBLE_DUPLICADO');
    expect(e.data?.coincidencias?.[0].numero).toBe('SETP1');
    expect(errorDeEmision(new HttpErrorResponse({ status: 0 }), 'x').message).toMatch(/conexión/);
    expect(
      errorDeEmision(
        new HttpErrorResponse({
          status: 403,
          error: { code: 'CONTADOR_SIN_ACCESO', message: 'no' },
        }),
        'x',
      ).message,
    ).toMatch(/Ya no tienes acceso/);
  });
});
