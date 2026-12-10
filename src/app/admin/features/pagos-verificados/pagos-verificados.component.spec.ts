import { describe, it, expect, afterEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { PagosVerificadosComponent } from './pagos-verificados.component';
import { AvisoPago, Buzon, Totem } from '../../models/pagos-verificados.models';
import { environment } from '../../../../environments/environment';

const API = environment.apiUrl;

function buzon(cambios: Partial<Buzon> = {}): Buzon {
  return {
    negocio: 'Zona Burger',
    id_negocio: 6,
    activo: false,
    es_demo: false,
    simular_pagos: false,
    correos: ['dueno@gmail.com'],
    cuentas: ['1234'],
    titulares: [],
    llave_cobro: null,
    titular_cobro: null,
    qr_cobro: null,
    qr_llave: null,
    direccion_reenvio: 'pagos+abc123@escalapp.cloud',
    filtro_gmail: 'from:(a@banco.com OR b@nequi.com.co)',
    bancos_soportados: ['BANCOLOMBIA', 'NEQUI'],
    codigo_reenvio: null,
    latencia: { avisos: 12, p50_seg: 9, p90_seg: 21, max_seg: 60 },
    ...cambios,
  };
}

const AVISOS: AvisoPago[] = [
  {
    id_aviso: 1,
    banco: 'NEQUI',
    remitente: null,
    destinatario: null,
    asunto: null,
    dkim_dominio: 'nequi.com.co',
    autentico: true,
    motivo: null,
    monto: '35000.00',
    fecha_hora_banco: null,
    pagador: 'Ana Pérez',
    cuenta_destino: null,
    llave: null,
    canal: null,
    fecha_correo: null,
    recibido_en: '2026-12-01T15:00:00Z',
    latencia_seg: 12,
    estado: 'CONCILIADO',
    id_cobro: 3,
  },
  {
    id_aviso: 2,
    banco: null,
    remitente: 'x@falso.co',
    destinatario: null,
    asunto: null,
    dkim_dominio: null,
    autentico: false,
    motivo: 'DKIM_INVALIDO',
    monto: null,
    fecha_hora_banco: null,
    pagador: null,
    cuenta_destino: null,
    llave: null,
    canal: null,
    fecha_correo: null,
    recibido_en: '2026-12-01T14:00:00Z',
    latencia_seg: null,
    estado: 'DESCARTADO',
    id_cobro: null,
  },
];

const TOTEM: Totem = {
  id_totem: 7,
  id_negocio: 6,
  nombre: 'Entrada',
  codigo: 'ABCDEFGHJK',
  activo: true,
  fecha_creacion: '2026-12-01T10:00:00Z',
  url: 'https://escalapp.cloud/restaurante/carta/6?t=ABCDEFGHJK',
};

describe('PagosVerificadosComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PagosVerificadosComponent>;
  let el: HTMLElement;

  async function montar(b: Buzon = buzon()) {
    await TestBed.configureTestingModule({
      imports: [PagosVerificadosComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PagosVerificadosComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne(`${API}/negocios/admin`).flush({
      success: true,
      data: [
        { id_negocio: 6, nombre: 'Zona Burger', estado: 'A' },
        { id_negocio: 9, nombre: 'Cerrado', estado: 'I' },
      ],
    });
    // Backend sin `/pagos/salud` (anterior a Cobros 1.2): la franja no aparece y nada se rompe.
    http
      .expectOne(`${API}/pagos/salud`)
      .flush(
        { success: false, message: 'No encontrado' },
        { status: 404, statusText: 'Not Found' },
      );
    http.expectOne(`${API}/pagos/6/buzon`).flush({ success: true, data: b });
    http.expectOne((r) => r.url === `${API}/pagos/6/avisos`).flush({ success: true, data: AVISOS });
    http.expectOne(`${API}/pagos/6/totems`).flush({ success: true, data: [TOTEM] });
    fixture.detectChanges();
  }

  const boton = (texto: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(texto)) as
      | HTMLButtonElement
      | undefined;

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('pinta los pasos del alta con la dirección y el filtro, y «Aún no llega» sin código', async () => {
    await montar();
    expect(el.querySelector('h1')?.textContent).toContain('Pagos verificados');
    expect(el.textContent).toContain('pagos+abc123@escalapp.cloud');
    expect(el.textContent).toContain('from:(a@banco.com OR b@nequi.com.co)');
    expect(el.textContent).toContain('Aún no llega');
    expect(el.textContent).toContain('dueno@gmail.com');
  });

  it('enseña el código de Gmail en grande cuando llegó', async () => {
    await montar(
      buzon({
        codigo_reenvio: {
          codigo: '987654321',
          enlace: null,
          de: 'dueno@gmail.com',
          en: '2026-12-01T15:00:00Z',
        },
      }),
    );
    expect(el.querySelector('.pv-codigo__valor')?.textContent).toContain('987654321');
    expect(el.textContent).not.toContain('Aún no llega');
  });

  it('Gmail en español: enseña el ENLACE de confirmación con un botón, sin código', async () => {
    const enlace = 'https://mail.google.com/mail/vf-%5BABC%5D-xyz';
    await montar(
      buzon({
        codigo_reenvio: { codigo: null, enlace, de: 'dueno@gmail.com', en: '2026-12-01T15:00:00Z' },
      }),
    );
    const a = el.querySelector<HTMLAnchorElement>('.pv-codigo a');
    expect(a?.getAttribute('href')).toBe(enlace);
    expect(a?.getAttribute('rel')).toContain('noopener');
    expect(el.querySelector('.pv-codigo__valor')).toBeNull();
  });

  it('el QR cargado viaja al guardar, y «Quitar» lo manda en null', async () => {
    await montar(buzon({ qr_cobro: '000201abc', qr_llave: '@nequinic99' }));
    expect(el.textContent).toContain('QR cargado');
    expect(el.textContent).toContain('@nequinic99');
    boton('Quitar')!.click();
    fixture.detectChanges();
    boton('Guardar')!.click();
    const req = http.expectOne(`${API}/pagos/6/buzon`);
    expect(req.request.body.qr_cobro).toBeNull();
  });

  it('muestra el 422 BUZON_INCOMPLETO con su mensaje y apaga el interruptor', async () => {
    await montar();
    fixture.componentInstance.activo.set(true);
    fixture.detectChanges();
    boton('Guardar')!.click();
    const req = http.expectOne(`${API}/pagos/6/buzon`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toMatchObject({
      activo: true,
      correos: ['dueno@gmail.com'],
      cuentas: ['1234'],
    });
    req.flush(
      { success: false, message: 'Para activar el buzón hacen falta…', code: 'BUZON_INCOMPLETO' },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Para activar el buzón');
    expect(el.textContent).toContain('BUZON_INCOMPLETO');
    expect(fixture.componentInstance.activo()).toBe(false);
  });

  it('no deja agregar una cuenta que no sea de 4 dígitos', async () => {
    await montar();
    const c = fixture.componentInstance;
    c.escribir('cuentas', '1234567890');
    c.agregar('cuentas');
    fixture.detectChanges();
    expect(c.cuentas()).toEqual(['1234']);
    expect(el.textContent).toContain('serían 7890');
  });

  it('«Cambiar dirección» pide confirmación propia, nunca confirm()', async () => {
    await montar();
    const confirmSpy = vi.spyOn(window, 'confirm');
    boton('Cambiar dirección')!.click();
    fixture.detectChanges();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain('Gmail');
    fixture.componentInstance.confirmar();
    http
      .expectOne(`${API}/pagos/6/buzon/rotar`)
      .flush({ success: true, data: buzon({ direccion_reenvio: 'pagos+nuevo@escalapp.cloud' }) });
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(el.textContent).toContain('pagos+nuevo@escalapp.cloud');
  });

  it('avisos: latencia interpretada, motivo traducido y filtro de rechazados', async () => {
    await montar();
    fixture.componentInstance.cambiarSeccion('avisos');
    fixture.detectChanges();
    expect(el.textContent).toContain('Apto para el tótem con fila');
    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    expect(el.textContent).toContain('no trae la firma del banco');
    expect(el.textContent).toContain('Ana Pérez');
    boton('Rechazados')!.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
  });

  it('tótems: enlace, cambiar código con confirmación y desactivar', async () => {
    await montar();
    fixture.componentInstance.cambiarSeccion('totems');
    fixture.detectChanges();
    expect(el.textContent).toContain(TOTEM.url);
    // Cambiar código y Activar/Desactivar viven en el menú «Más acciones» del tótem.
    const abrirMenu = () => {
      (el.querySelector('.pv-totem button[aria-haspopup="menu"]') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    abrirMenu();
    boton('Cambiar código')!.click();
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain('deja de servir');
    fixture.componentInstance.confirmar();
    const req = http.expectOne(`${API}/pagos/6/totems/7`);
    expect(req.request.body).toEqual({ regenerar: true });
    req.flush({ success: true, data: { ...TOTEM, codigo: 'ZZZZZZZZZZ' } });
    fixture.detectChanges();
    abrirMenu();
    boton('Desactivar')!.click();
    const off = http.expectOne(`${API}/pagos/6/totems/7`);
    expect(off.request.body).toEqual({ activo: false });
    off.flush({ success: true, data: { ...TOTEM, activo: false } });
    fixture.detectChanges();
    abrirMenu();
    expect(boton('Activar')).toBeTruthy();
  });

  it('«Sin negocio» se pide al abrir la pestaña', async () => {
    await montar();
    fixture.componentInstance.cambiarSeccion('sin-negocio');
    http
      .expectOne((r) => r.url === `${API}/pagos/avisos-sin-negocio`)
      .flush({
        success: true,
        data: [
          {
            id_aviso: 9,
            banco: 'BANCOLOMBIA',
            remitente: 'a@b.co',
            destinatario: 'pagos+viejo@escalapp.cloud',
            asunto: 'Transferencia',
            dkim_dominio: null,
            motivo: 'SIN_NEGOCIO',
            recibido_en: '2026-12-01T15:00:00Z',
          },
        ],
      });
    fixture.detectChanges();
    expect(el.textContent).toContain('pagos+viejo@escalapp.cloud');
    expect(el.textContent).toContain('no es de ningún negocio');
  });
  it('«Pagos de prueba» no aparece en un negocio real', async () => {
    await montar();
    expect(el.textContent).not.toContain('Pagos de prueba');
  });

  it('«Pagos de prueba» aparece en un negocio de demostración y viaja al guardar', async () => {
    await montar(buzon({ es_demo: true, activo: true, llave_cobro: '@x' }));
    const textoSwitch = () =>
      [...el.querySelectorAll('.pv-switch span')].map((s) => s.textContent?.trim());
    expect(textoSwitch()).toContain('Pagos de prueba');
    fixture.componentInstance.simular.set(true);
    fixture.detectChanges();
    boton('Guardar')!.click();
    const req = http.expectOne(`${API}/pagos/6/buzon`);
    expect(req.request.body).toMatchObject({ simular_pagos: true });
    req.flush({ success: true, data: buzon({ es_demo: true, simular_pagos: true, activo: true }) });
  });

  it('«Anunciar pagos en voz alta» nace apagado y viaja al guardar', async () => {
    await montar(buzon({ activo: true, llave_cobro: '@x' }));
    const textoSwitch = () =>
      [...el.querySelectorAll('.pv-switch span')].map((s) => s.textContent?.trim());
    expect(textoSwitch()).toContain('Anunciar pagos en voz alta');
    expect(fixture.componentInstance.voz()).toBe(false);
    fixture.componentInstance.voz.set(true);
    fixture.detectChanges();
    boton('Guardar')!.click();
    const req = http.expectOne(`${API}/pagos/6/buzon`);
    expect(req.request.body).toMatchObject({ anunciar_pagos_voz: true });
    req.flush({ success: true, data: buzon({ activo: true, anunciar_pagos_voz: true }) });
    fixture.detectChanges();
    expect(fixture.componentInstance.voz()).toBe(true);
  });

  it('«Verificar transferencias del POS» nace apagado y viaja al guardar', async () => {
    await montar(buzon({ activo: true, llave_cobro: '@x' }));
    const textoSwitch = () =>
      [...el.querySelectorAll('.pv-switch span')].map((s) => s.textContent?.trim());
    expect(textoSwitch()).toContain('Verificar transferencias del POS');
    expect(fixture.componentInstance.transferenciasPos()).toBe(false);
    fixture.componentInstance.transferenciasPos.set(true);
    fixture.detectChanges();
    boton('Guardar')!.click();
    const req = http.expectOne(`${API}/pagos/6/buzon`);
    expect(req.request.body).toMatchObject({ verificar_transferencias_pos: true });
    req.flush({ success: true, data: buzon({ activo: true, verificar_transferencias_pos: true }) });
    fixture.detectChanges();
    expect(fixture.componentInstance.transferenciasPos()).toBe(true);
  });
});
