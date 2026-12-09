import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../../environments/environment';
import { EgresoDialogoComponent } from './egreso-dialogo.component';
import { EgresoParaAnotar } from '../registros.models';

const API = `${environment.apiUrl}/contador/empresas/41`;

type Interno = Record<string, any>;

const GENERICO = {
  id_tercero: 1,
  tipo_documento: '13',
  numero_documento: '222222222222',
  nombre: 'Consumidor final / Otros',
  es_generico: true,
  obligado_facturar: false,
};
const PROVEEDOR = {
  id_tercero: 5,
  tipo_documento: '31',
  numero_documento: '1085',
  dv: '3',
  nombre: 'Doña Rosa',
  es_generico: false,
  obligado_facturar: false,
};
const EGRESO: EgresoParaAnotar = {
  id_movimiento: 77,
  fecha: '2026-12-08',
  concepto: 'Hielo para la barra',
  monto: 12000,
  categoria: null,
  id_tercero: null,
  nota: null,
  conDocumentoSoporte: false,
};

describe('EgresoDialogoComponent', () => {
  let fixture: ComponentFixture<EgresoDialogoComponent>;
  let c: any;
  let http: HttpTestingController;
  let guardados: number;

  beforeEach(() => {
    (HTMLDialogElement.prototype as Interno)['showModal'] ||= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    (HTMLDialogElement.prototype as Interno)['close'] ||= function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    TestBed.configureTestingModule({
      imports: [EgresoDialogoComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(EgresoDialogoComponent);
    fixture.componentRef.setInput('idNegocio', 41);
    guardados = 0;
    fixture.componentInstance.guardado.subscribe(() => (guardados += 1));
    http = TestBed.inject(HttpTestingController);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  function abrir(e: EgresoParaAnotar = EGRESO) {
    c.abrir(e);
    http.expectOne(`${API}/terceros`).flush({ success: true, data: [GENERICO, PROVEEDOR] });
    fixture.detectChanges();
  }

  it('ofrece «Consumidor final / Otros» como proveedor, sin el número en el texto', () => {
    abrir();
    const texto = fixture.nativeElement.textContent as string;
    expect(texto).toContain('Consumidor final / Otros');
    expect(texto).not.toContain('Consumidor final / Otros · 222222222222');
    expect(texto).toContain('Doña Rosa · 1085-3');
  });

  it('guarda la categoría, el proveedor y la nota con PUT y llave de idempotencia', () => {
    abrir();
    c.categoria.set('MANTENIMIENTO');
    c.idTercero.set(5);
    c.nota.set('  Falta la factura ');
    c.guardar();
    const req = http.expectOne(`${API}/gastos/caja/77/anotacion`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.headers.get('Idempotency-Key')).toBeTruthy();
    expect(req.request.body).toEqual({
      categoria: 'MANTENIMIENTO',
      id_tercero: 5,
      nota: 'Falta la factura',
    });
    req.flush({ success: true, data: { id_movimiento: 77, anotacion: null } });
    expect(guardados).toBe(1);
  });

  it('todo vacío manda nulos (quita lo anotado)', () => {
    abrir({ ...EGRESO, categoria: 'OTROS', id_tercero: 5 });
    c.categoria.set('');
    c.idTercero.set(null);
    c.guardar();
    const req = http.expectOne(`${API}/gastos/caja/77/anotacion`);
    expect(req.request.body).toEqual({ categoria: null, id_tercero: null, nota: null });
    req.flush({ success: true, data: { id_movimiento: 77, anotacion: null } });
  });

  it('con documento soporte el proveedor queda fijo', () => {
    abrir({ ...EGRESO, id_tercero: 5, conDocumentoSoporte: true });
    expect(c.terceroFijo()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('nota de ajuste');
  });

  it('un error del servidor se muestra y no cierra', () => {
    abrir();
    c.categoria.set('OTROS');
    c.guardar();
    http
      .expectOne(`${API}/gastos/caja/77/anotacion`)
      .flush(
        {
          success: false,
          message: 'Este egreso ya tiene documento soporte',
          code: 'EGRESO_CON_DS',
        },
        { status: 409, statusText: 'Conflict' },
      );
    expect(c.error()).toContain('documento soporte');
    expect(c.enviando()).toBe(false);
    expect(guardados).toBe(0);
  });
});
