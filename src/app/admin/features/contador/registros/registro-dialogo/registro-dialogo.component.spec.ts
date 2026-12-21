import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../../environments/environment';
import { RegistroDialogoComponent } from './registro-dialogo.component';
import { RegistroPortal } from '../registros.models';

const API = `${environment.apiUrl}/contador/empresas/41`;

type Interno = Record<string, any>;

const PROVEEDOR = {
  id_tercero: 5,
  residente: true,
  tipo_documento: '31',
  numero_documento: '1085',
  dv: '3',
  tipo_persona: '2',
  nombre: 'Doña Rosa',
  pais: 'CO',
  responsabilidades: [],
  obligado_facturar: false,
  confirmado_obligado_motivo: null,
};

const GUARDADO = { id_registro: 9, tipo: 'COMPRA', total: 119000 } as unknown as RegistroPortal;

describe('RegistroDialogoComponent', () => {
  let fixture: ComponentFixture<RegistroDialogoComponent>;
  let c: any; // acceso a lo protegido del componente
  let http: HttpTestingController;
  let guardados: unknown[];

  beforeEach(() => {
    (HTMLDialogElement.prototype as Interno)['showModal'] ||= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    (HTMLDialogElement.prototype as Interno)['close'] ||= function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    TestBed.configureTestingModule({
      imports: [RegistroDialogoComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(RegistroDialogoComponent);
    fixture.componentRef.setInput('idNegocio', 41);
    guardados = [];
    fixture.componentInstance.guardado.subscribe((r) => guardados.push(r));
    http = TestBed.inject(HttpTestingController);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });
  afterEach(() => {
    // Al pasar a la confirmación se pregunta por posibles duplicados: sin parecidos en estas pruebas.
    http
      .match((r) => r.url.endsWith('/registros/posibles-duplicados'))
      .forEach((r) => r.flush({ success: true, data: [] }));
    http.verify();
  });

  function abrir(tipo: 'COMPRA' | 'GASTO') {
    c.abrirNuevo(tipo);
    http.expectOne(`${API}/terceros`).flush({ success: true, data: [PROVEEDOR] });
    fixture.detectChanges();
  }

  function llenarCompra() {
    c.idTercero.set(5);
    c.concepto.set('Papa pastusa');
    c.subtotal.set('100000');
    c.impuesto.set('19000');
    fixture.detectChanges();
  }

  it('el total es el subtotal más el impuesto, y acepta coma decimal', () => {
    abrir('COMPRA');
    c.subtotal.set('100000');
    c.impuesto.set('19000');
    expect(c.total()).toBe(119000);
    c.subtotal.set('100,50');
    c.impuesto.set('');
    expect(c.total()).toBe(100.5);
    c.subtotal.set('abc');
    expect(c.total()).toBe(0);
  });

  it('una compra pide proveedor y un gasto pide categoría; ninguno pasa con total cero', () => {
    abrir('COMPRA');
    c.concepto.set('Papa');
    c.subtotal.set('1000');
    expect(c.valido()).toBe(false); // sin proveedor
    c.idTercero.set(5);
    expect(c.valido()).toBe(true);
    c.subtotal.set('');
    expect(c.valido()).toBe(false); // total cero
    TestBed.resetTestingModule();
  });

  it('un gasto no pide proveedor pero sí categoría', () => {
    abrir('GASTO');
    c.concepto.set('Luz');
    c.subtotal.set('50000');
    expect(c.valido()).toBe(false);
    c.categoria.set('SERVICIOS_PUBLICOS');
    expect(c.valido()).toBe(true);
    expect(c.titulo()).toBe('Registrar gasto');
  });

  it('una fecha posterior a hoy no deja guardar y lo avisa', () => {
    abrir('COMPRA');
    llenarCompra();
    c.fecha.set('2999-01-01');
    fixture.detectChanges();
    expect(c.valido()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'La fecha no puede ser posterior a hoy.',
    );
  });

  it('pide confirmación y guarda UNA vez con la Idempotency-Key, aunque haya doble clic', () => {
    abrir('COMPRA');
    llenarCompra();
    c.referencia.set('F-100');
    c.guardar(); // primer paso: resumen
    expect(c.revisando()).toBe(true);
    http.expectNone(`${API}/registros`);
    c.guardar();
    c.guardar(); // doble clic mientras envía
    const req = http.expectOne(`${API}/registros`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toMatch(/^portal-/);
    expect(req.request.body).toMatchObject({
      tipo: 'COMPRA',
      id_tercero: 5,
      referencia: 'F-100',
      concepto: 'Papa pastusa',
      subtotal: 100000,
      impuesto: 19000,
      total: 119000,
      medio_pago: '10',
      forma_pago: 'CONTADO',
      con_factura_electronica: false,
      categoria: null,
    });
    req.flush({ success: true, data: GUARDADO }, { status: 201, statusText: 'Created' });
    expect(guardados).toEqual([GUARDADO]);
  });

  it('antes de «Sí, guardar» avisa si el negocio ya anotó algo parecido (no bloquea)', () => {
    abrir('GASTO');
    c.concepto.set('Luz de noviembre');
    c.categoria.set('SERVICIOS_PUBLICOS');
    c.subtotal.set('85000');
    c.guardar();
    const req = http.expectOne((r) => r.url.endsWith('/registros/posibles-duplicados'));
    expect(req.request.params.get('total')).toBe('85000');
    req.flush({
      success: true,
      data: [
        {
          origen: 'negocio', tipo: 'GASTO', id: 7, fecha: '2026-12-03', total: 85000,
          nombre: 'Cedenar', categoria: 'Servicios públicos', referencia: null,
          registrado_por_negocio: true,
        },
      ],
    });
    fixture.detectChanges();
    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('¿Ya está anotado?');
    expect(texto).toContain('registrado por el negocio');
    c.guardar();
    http.expectOne(`${API}/registros`).flush({ success: true, data: GUARDADO });
    expect(guardados).toEqual([GUARDADO]);
  });

  it('a crédito no manda medio de pago real y la factura electrónica lleva el CUFE', () => {
    abrir('COMPRA');
    llenarCompra();
    c.elegirForma('CREDITO');
    c.conFactura.set(true);
    c.cufe.set(' ABC123 ');
    c.guardar();
    c.guardar();
    const req = http.expectOne(`${API}/registros`);
    expect(req.request.body).toMatchObject({
      forma_pago: 'CREDITO',
      medio_pago: 'ZZZ',
      con_factura_electronica: true,
      cufe: 'ABC123',
    });
    req.flush({ success: true, data: GUARDADO });
  });

  it('un error del servidor se muestra con su mensaje, vuelve al formulario y reintenta con la misma llave', () => {
    abrir('COMPRA');
    llenarCompra();
    c.guardar();
    c.guardar();
    const primero = http.expectOne(`${API}/registros`);
    const llave = primero.request.headers.get('Idempotency-Key');
    primero.flush(
      {
        success: false,
        message: 'La fecha no puede ser posterior a hoy.',
        code: 'REGISTRO_FECHA_FUTURA',
      },
      { status: 422, statusText: 'Unprocessable' },
    );
    fixture.detectChanges();
    expect(c.error()).toBe('La fecha no puede ser posterior a hoy.');
    expect(c.revisando()).toBe(false);
    expect(c.enviando()).toBe(false);
    c.guardar();
    c.guardar();
    const segundo = http.expectOne(`${API}/registros`);
    expect(segundo.request.headers.get('Idempotency-Key')).toBe(llave);
    segundo.flush({ success: true, data: GUARDADO });
  });

  it('corregir abre con los datos del registro y manda un PUT', () => {
    c.abrirEditar({
      id_registro: 9,
      tipo: 'GASTO',
      fecha: '2026-11-10',
      id_tercero: null,
      referencia: null,
      concepto: 'Luz',
      categoria: 'SERVICIOS_PUBLICOS',
      subtotal: 50000,
      impuesto: 0,
      medio_dian: '47',
      forma_pago: 'CONTADO',
      con_factura_electronica: false,
      cufe: null,
    });
    http.expectOne(`${API}/terceros`).flush({ success: true, data: [] });
    fixture.detectChanges();
    expect(c.titulo()).toBe('Corregir gasto');
    expect(c.total()).toBe(50000);
    expect(c.medioPago()).toBe('47');
    c.concepto.set('Luz de noviembre');
    c.guardar();
    c.guardar();
    const req = http.expectOne(`${API}/registros/9`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toMatchObject({
      concepto: 'Luz de noviembre',
      categoria: 'SERVICIOS_PUBLICOS',
    });
    req.flush({ success: true, data: { ...GUARDADO, tipo: 'GASTO' } });
  });

  it('explica con palabras sencillas qué es la factura electrónica del proveedor', () => {
    abrir('COMPRA');
    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('¿El proveedor te dio factura electrónica?');
    expect(texto).toContain('código llamado CUFE');
    expect(texto).toContain('no cambia la caja ni el inventario');
  });
  describe('primera pregunta «¿Qué pagó el negocio?»', () => {
    function abrirSinTipo() {
      c.abrirNuevo();
      http.expectOne(`${API}/terceros`).flush({ success: true, data: [PROVEEDOR] });
      fixture.detectChanges();
    }
    const texto = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

    it('al abrir sin tipo pregunta con dos opciones explicadas y no muestra el formulario', () => {
      abrirSinTipo();
      expect(c.eligiendo()).toBe(true);
      expect(texto()).toContain('¿Qué pagó el negocio?');
      expect(texto()).toContain('Algo para vender o preparar');
      expect(texto()).toContain('Algo para funcionar');
      expect(texto()).toContain('carne, pan, gaseosas, desechables');
      expect(texto()).toContain('arriendo, servicios, gas, aseo, mantenimiento, honorarios');
      expect(texto()).toContain('podrás hacerle el documento soporte');
      expect(fixture.nativeElement.querySelector('[aria-labelledby="rg-titulo"] form.em-cuerpo')).toBeNull();
    });

    it('elegir «Algo para funcionar» deja un gasto y «Cambiar» vuelve a preguntar', () => {
      abrirSinTipo();
      const opciones = fixture.nativeElement.querySelectorAll('.rg-tipo') as NodeListOf<HTMLElement>;
      opciones[1].click();
      fixture.detectChanges();
      expect(c.tipo()).toBe('GASTO');
      expect(c.eligiendo()).toBe(false);
      expect(texto()).toContain('Vas a registrar un gasto');
      (fixture.nativeElement.querySelector('.rg-cambiar') as HTMLElement).click();
      fixture.detectChanges();
      expect(c.eligiendo()).toBe(true);
    });

    it('con el tipo ya dicho, o al corregir, no pregunta', () => {
      abrir('COMPRA');
      expect(c.eligiendo()).toBe(false);
      expect(texto()).not.toContain('¿Qué pagó el negocio?');
    });
  });
});
