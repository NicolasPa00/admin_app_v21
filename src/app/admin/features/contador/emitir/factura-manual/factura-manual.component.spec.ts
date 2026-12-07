import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { FacturaManualComponent } from './factura-manual.component';
import { EstadoEmision } from '../emision.models';
import { environment } from '../../../../../../environments/environment';

const ESTADO: EstadoEmision = {
  proveedor: 'DIAN_DIRECTO',
  ambiente: 'PRODUCCION',
  estado: 'ACTIVO',
  activo: true,
  motivo: null,
  puede_emitir: true,
  tipos: {
    FV: { habilitado: true, ambiente: 'PRODUCCION', estado: 'ACTIVO' },
    POS: { habilitado: false, ambiente: 'PRODUCCION', estado: 'ACTIVO' },
    NC: { habilitado: true, ambiente: 'PRODUCCION', estado: 'ACTIVO' },
    ND: { habilitado: true, ambiente: 'PRODUCCION', estado: 'ACTIVO' },
    DS: { habilitado: false, ambiente: null, estado: 'APAGADO' },
    NOMINA: { habilitado: false, ambiente: null, estado: 'APAGADO' },
  },
  rangos: [],
  certificado_vence_en: null,
  responsable_iva: true,
  responsable_inc: false,
  impuestos: [
    { codigo: '01', tarifa: 19, nombre: 'IVA' },
    { codigo: 'ZZ', tarifa: 0, nombre: 'No causa' },
  ],
  medios_pago: [
    { codigo: '10', nombre: 'Efectivo' },
    { codigo: '47', nombre: 'Transferencia' },
  ],
  tope_aviso_manual: 5237400,
};

type Interno = Record<string, any>;

describe('FacturaManualComponent', () => {
  let fixture: ComponentFixture<FacturaManualComponent>;
  let c: FacturaManualComponent & Interno;
  let http: HttpTestingController;

  beforeEach(() => {
    // jsdom no implementa showModal: basta con marcarlo abierto.
    (HTMLDialogElement.prototype as Interno)['showModal'] ||= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    (HTMLDialogElement.prototype as Interno)['close'] ||= function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    TestBed.configureTestingModule({
      imports: [FacturaManualComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    fixture = TestBed.createComponent(FacturaManualComponent);
    fixture.componentRef.setInput('idNegocio', 41);
    fixture.componentRef.setInput('estado', ESTADO);
    fixture.detectChanges();
    c = fixture.componentInstance as FacturaManualComponent & Interno;
    http = TestBed.inject(HttpTestingController);
    c.abrir();
  });

  afterEach(() => http.verify());

  function llenar(): void {
    c['comprador'].set({
      tipo_persona: '1',
      tipo_documento: '31',
      numero_documento: '900123456',
      razon_social: 'CLIENTE SAS',
      correo: 'c@ejemplo.co',
    });
    const id = c['lineas']()[0].id;
    c['ponerLinea'](id, 'descripcion', 'Catering');
    c['ponerLinea'](id, 'cantidad', '2');
    c['ponerLinea'](id, 'precio', '119000');
    c['ponerLinea'](id, 'impuesto', '01|19');
    c['solicitadaPor'].set('Ana, gerente');
    c['soporte'].set('Contrato 12');
  }

  it('arma el cuerpo: comprador limpio, impuesto por línea y un pago = total', () => {
    llenar();
    expect(c['total']()).toBe(238000);
    expect(c['faltan']()).toEqual([]);
    const p = c.peticion();
    expect(p.comprador).toMatchObject({
      tipo_persona: '1',
      numero_documento: '900123456',
      razon_social: 'CLIENTE SAS',
      nombres: null,
    });
    expect(p.items).toEqual([
      {
        descripcion: 'Catering',
        cantidad: 2,
        precio_bruto: 119000,
        codigo_impuesto: '01',
        tarifa_impuesto: 19,
      },
    ]);
    expect(p.pagos).toEqual([{ codigo_dian: '10', valor: 238000 }]);
    expect(p.forma_pago).toBe('1');
    expect(p.vence_en).toBeUndefined();
    expect(p.confirmar_posible_duplicado).toBeUndefined();
  });

  it('consumidor final, a crédito y con vencimiento; sin soporte no deja emitir', () => {
    llenar();
    c['consumidorFinal'].set(true);
    c['formaPago'].set('2');
    expect(c['faltan']()).toContain('la fecha de vencimiento');
    c['venceEn'].set('2099-01-31');
    c['soporte'].set('');
    expect(c['faltan']()).toContain('el soporte');
    c['soporte'].set('Orden 9');
    const p = c.peticion();
    expect(p.comprador).toEqual({ consumidor_final: true });
    expect(p.forma_pago).toBe('2');
    expect(p.vence_en).toBe('2099-01-31');
  });

  it('con dos medios de pago exige que sumen el total', () => {
    llenar();
    c['agregarPago']();
    const [a, b] = c['pagos']();
    c['ponerPago'](a.id, 'valor', '100000');
    c['ponerPago'](b.id, 'valor', '100000');
    expect(c['cuadra']()).toBe(false);
    c['ponerPago'](b.id, 'valor', '138000');
    expect(c['cuadra']()).toBe(true);
    expect(c.peticion().pagos.map((x) => x.valor)).toEqual([100000, 138000]);
  });

  it('con precios antes de impuesto el total suma el IVA y el cuerpo lo dice', () => {
    llenar();
    const id = c['lineas']()[0].id;
    c['ponerLinea'](id, 'impuesto', '01|19');
    c['ponerLinea'](id, 'precio', '100000');
    c['ponerLinea'](id, 'cantidad', '1');
    c['sinImpuesto'].set(true);
    expect(c['total']()).toBe(119000);
    expect(c.peticion().precios_sin_impuesto).toBe(true);
    expect(c.peticion().items[0].precio_bruto).toBe(100000);
  });

  it('avisa por encima de 100 UVT', () => {
    llenar();
    expect(c['sobreTope']()).toBe(false);
    c['ponerLinea'](c['lineas']()[0].id, 'precio', '3000000');
    expect(c['sobreTope']()).toBe(true);
  });

  it('posible duplicado: muestra las coincidencias y reenvía con la confirmación y LA MISMA llave', () => {
    llenar();
    const url = `${environment.apiUrl}/contador/empresas/41/facturas`;
    // El primer clic solo muestra el resumen: nada sale hacia la DIAN sin «Sí, emitir».
    c['enviar']();
    expect(c['revisando']()).toBe(true);
    http.expectNone(url);
    c['enviar']();
    const primera = http.expectOne(url);
    const llave = primera.request.headers.get('Idempotency-Key');
    primera.flush(
      {
        success: false,
        code: 'FE_POSIBLE_DUPLICADO',
        message: 'Hay una igual',
        data: { coincidencias: [{ numero: 'SETP9', fecha: '2026-11-30T10:00:00', total: 238000 }] },
      },
      { status: 409, statusText: 'Conflict' },
    );
    expect(c['coincidencias']()).toHaveLength(1);
    expect(c['faltan']()).toContain('confirmar que no es un duplicado');
    c['confirmarDuplicado'].set(true);
    c['enviar']();
    c['enviar']();
    const segunda = http.expectOne(url);
    expect(segunda.request.headers.get('Idempotency-Key')).toBe(llave);
    expect(segunda.request.body.confirmar_posible_duplicado).toBe(true);
    segunda.flush({
      success: true,
      data: {
        id_documento: 'd',
        estado: 'ACEPTADO',
        numero: 'SETP10',
        alertas: [],
        sobre_tope: false,
      },
    });
  });
  describe('aviso de proveedor (no es una compra)', () => {
    const URL = `${environment.apiUrl}/contador/empresas/41/proveedores/es-proveedor`;
    afterEach(() => vi.useRealTimers());

    it('si el NIT es de un proveedor del negocio, avisa antes de emitir y en la confirmación, sin bloquear', () => {
      vi.useFakeTimers();
      c['ponerComprador']('numero_documento', '900.555.111-2');
      vi.advanceTimersByTime(500);
      const req = http.expectOne((r) => r.url === URL);
      expect(req.request.params.get('documento')).toBe('900.555.111-2');
      req.flush({ success: true, data: { es_proveedor: true, nombre: 'Gaseosas Lux SAS' } });
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const aviso = el.querySelector('.fm-proveedor');
      expect(aviso?.textContent).toContain('Este NIT es de un proveedor del negocio');
      expect(aviso?.textContent).toContain('Gaseosas Lux SAS');
      expect(aviso?.textContent).toContain('factura de VENTA: le cobra a él');
      expect(aviso?.textContent).toContain('Compras y gastos → Registrar compra o gasto');
      expect(aviso?.querySelector('a')?.getAttribute('href')).toContain(
        '/admin/contador/empresa/41/compras',
      );
      // No bloquea: llenando lo demás se puede emitir, y la confirmación lo repite.
      llenar();
      c['ponerComprador']('razon_social', 'GASEOSAS LUX');
      expect(c['faltan']()).toEqual([]);
      c['revisar']();
      fixture.detectChanges();
      expect(el.querySelector('#fm-confirmar')?.parentElement?.textContent).toContain(
        'Ojo: el comprador es un proveedor del negocio',
      );
    });

    it('si no es proveedor, o es consumidor final, no avisa', () => {
      vi.useFakeTimers();
      c['ponerComprador']('numero_documento', '900123456');
      vi.advanceTimersByTime(500);
      http.expectOne((r) => r.url === URL).flush({ success: true, data: { es_proveedor: false, nombre: null } });
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('.fm-proveedor')).toBeNull();
      c['consumidorFinalCambio'](true);
      expect(c['proveedorDetectado']()).toBeNull();
    });

    it('con menos de 5 dígitos ni siquiera pregunta', () => {
      vi.useFakeTimers();
      c['ponerComprador']('numero_documento', '123');
      vi.advanceTimersByTime(500);
      http.expectNone((r) => r.url === URL);
    });
  });
});
