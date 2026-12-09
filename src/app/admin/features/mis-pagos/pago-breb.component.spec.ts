import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import {
  ESPERA_APLICADO_MS,
  PagoBrebComponent,
  SONDEO_BREB_MS,
  faseDeCobro,
} from './pago-breb.component';
import { FacturaPendiente, PagoBreb } from '../../models/cobranza.models';
import { environment } from '../../../../environments/environment';

const API = environment.apiUrl;

const FACTURA: FacturaPendiente = {
  id_factura: 41,
  referencia: 'ESC-2026-12-0041',
  periodo_inicio: '2026-12-05',
  periodo_fin: '2027-01-04',
  total: 68000,
  moneda: 'COP',
};

function cobro(cambios: Partial<PagoBreb> = {}): PagoBreb {
  return {
    id_cobro: 9,
    estado: 'PENDIENTE',
    monto: 67988,
    total_facturas: 68000,
    vence_en: new Date(Date.now() + 72 * 3600_000).toISOString(),
    id_facturas: [41],
    referencias: ['ESC-2026-12-0041'],
    aplicado: false,
    llave: '@escalapp',
    titular: 'Nicolás P.',
    qr: null,
    ...cambios,
  };
}

describe('PagoBrebComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PagoBrebComponent>;
  let el: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function crear(previo: PagoBreb | null = null, modo: 'modal' | 'en-linea' = 'modal') {
    await TestBed.configureTestingModule({
      imports: [PagoBrebComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PagoBrebComponent);
    fixture.componentRef.setInput('facturas', [FACTURA]);
    fixture.componentRef.setInput('previo', previo);
    fixture.componentRef.setInput('modo', modo);
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  async function montar(inicial: PagoBreb = cobro()) {
    await crear();
    const req = http.expectOne(`${API}/cobranza/breb`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ id_facturas: [41] });
    req.flush({ success: true, data: inicial });
    fixture.detectChanges();
  }

  /** Avanza un ciclo del sondeo y devuelve la consulta que salió. */
  function siguienteConsulta() {
    vi.advanceTimersByTime(SONDEO_BREB_MS);
    return http.expectOne(`${API}/cobranza/breb/9`);
  }

  function contar<T>(emisor: { subscribe: (fn: (v: T) => void) => unknown }): { n: number } {
    const c = { n: 0 };
    emisor.subscribe(() => c.n++);
    return c;
  }

  it('muestra el monto exacto, la advertencia y la llave', async () => {
    await montar();
    expect(el.textContent).toContain('Transfiere exactamente');
    expect(el.querySelector('.pb__monto-valor')?.textContent).toContain('67.988');
    expect(el.textContent).toContain('Ni un peso más ni uno menos');
    expect(el.textContent).toContain('@escalapp');
    // 12 pesos menos que la factura: se explica, corto.
    expect(el.textContent).toMatch(/Son \$\s12 menos que tu factura/);
    expect(el.textContent).toContain('así reconocemos tu pago');
    expect(fixture.componentInstance.sondeando).toBe(true);
  });

  it('tras PAGADO sigue preguntando hasta verlo aplicado; solo entonces avisa «pagado»', async () => {
    await montar();
    const confirmado = contar(fixture.componentInstance.confirmado);
    const pagado = contar(fixture.componentInstance.pagado);

    siguienteConsulta().flush({ success: true, data: cobro() });
    siguienteConsulta().flush({ success: true, data: cobro({ estado: 'PAGADO' }) });
    fixture.detectChanges();
    expect(confirmado.n).toBe(1);
    expect(pagado.n).toBe(0);
    expect(fixture.componentInstance.sondeando).toBe(true);
    expect(el.textContent).toContain('Lo estamos aplicando');

    siguienteConsulta().flush({ success: true, data: cobro({ estado: 'PAGADO' }) });
    siguienteConsulta().flush({ success: true, data: cobro({ estado: 'PAGADO', aplicado: true }) });
    fixture.detectChanges();
    expect(confirmado.n).toBe(1);
    expect(pagado.n).toBe(1);
    expect(fixture.componentInstance.sondeando).toBe(false);
    expect(el.textContent).toContain('¡Recibimos tu pago!');

    vi.advanceTimersByTime(SONDEO_BREB_MS * 3);
    http.expectNone(`${API}/cobranza/breb/9`);
  });

  it('pagado sin aplicar por más de 60 s: deja de preguntar y no ofrece pagar de nuevo', async () => {
    await montar();
    const pagado = contar(fixture.componentInstance.pagado);
    siguienteConsulta().flush({ success: true, data: cobro({ estado: 'PAGADO' }) });
    // Sigue preguntando mientras no pase el tope.
    const ciclos = ESPERA_APLICADO_MS / SONDEO_BREB_MS - 1;
    for (let i = 0; i < ciclos; i++) {
      siguienteConsulta().flush({ success: true, data: cobro({ estado: 'PAGADO' }) });
    }
    vi.advanceTimersByTime(SONDEO_BREB_MS);
    http.expectNone(`${API}/cobranza/breb/9`);
    fixture.detectChanges();

    expect(fixture.componentInstance.sondeando).toBe(false);
    expect(pagado.n).toBe(0);
    expect(el.textContent).toContain('en unos minutos se verá aplicado');
    expect(el.textContent).not.toContain('Preparar de nuevo');
  });

  it('al cerrar la ventana deja de preguntar', async () => {
    await montar();
    const cerro = contar(fixture.componentInstance.cerrar);
    siguienteConsulta().flush({ success: true, data: cobro() });

    (el.querySelector('.pb__pie button') as HTMLButtonElement).click();
    expect(cerro.n).toBe(1);
    expect(fixture.componentInstance.sondeando).toBe(false);
    vi.advanceTimersByTime(SONDEO_BREB_MS * 3);
    http.expectNone(`${API}/cobranza/breb/9`);
  });

  it('cerrar con una consulta en vuelo la cancela', async () => {
    await montar();
    vi.advanceTimersByTime(SONDEO_BREB_MS);
    const req = http.expectOne(`${API}/cobranza/breb/9`);
    (el.querySelector('.pb__pie button') as HTMLButtonElement).click();
    expect(req.cancelled).toBe(true);
  });

  it('al destruirse limpia el intervalo', async () => {
    await montar();
    fixture.destroy();
    vi.advanceTimersByTime(SONDEO_BREB_MS * 3);
    http.expectNone(`${API}/cobranza/breb/9`);
  });

  it('destruido ANTES de que responda el POST: se cancela y no nace ningún intervalo', async () => {
    await crear();
    const req = http.expectOne(`${API}/cobranza/breb`);
    const instancia = fixture.componentInstance;
    fixture.destroy();
    expect(req.cancelled).toBe(true);
    expect(instancia.sondeando).toBe(false);
    vi.advanceTimersByTime(SONDEO_BREB_MS * 3);
    http.expectNone(`${API}/cobranza/breb/9`);
  });

  it('al vencer deja de preguntar y ofrece preparar otro', async () => {
    await montar(cobro({ vence_en: new Date(Date.now() + 7_000).toISOString() }));
    siguienteConsulta().flush({
      success: true,
      data: cobro({ vence_en: new Date(Date.now() + 2_000).toISOString() }),
    });
    // El siguiente ciclo ya es después del vencimiento: no sale petición.
    vi.advanceTimersByTime(SONDEO_BREB_MS);
    http.expectNone(`${API}/cobranza/breb/9`);
    fixture.detectChanges();
    expect(fixture.componentInstance.sondeando).toBe(false);
    expect(el.textContent).toContain('Este pago ya venció');
    expect(el.textContent).toContain('Preparar de nuevo');
  });

  it('un fallo suelto de red no detiene el sondeo', async () => {
    await montar();
    siguienteConsulta().flush({ success: false }, { status: 502, statusText: 'Bad Gateway' });
    expect(fixture.componentInstance.sondeando).toBe(true);
    siguienteConsulta().flush({ success: true, data: cobro({ estado: 'REVISAR' }) });
    fixture.detectChanges();
    expect(fixture.componentInstance.sondeando).toBe(false);
    expect(el.textContent).toContain('la estamos revisando');
  });

  it('tres 4xx seguidos detienen el sondeo con un mensaje; un éxito en medio reinicia la cuenta', async () => {
    await montar();
    const no = { success: false, message: 'No encontramos ese pago.' };
    const err404 = { status: 404, statusText: 'Not Found' };
    siguienteConsulta().flush(no, err404);
    siguienteConsulta().flush(no, err404);
    siguienteConsulta().flush({ success: true, data: cobro() });
    siguienteConsulta().flush(no, err404);
    siguienteConsulta().flush(no, err404);
    expect(fixture.componentInstance.sondeando).toBe(true);
    siguienteConsulta().flush(no, err404);
    fixture.detectChanges();
    expect(fixture.componentInstance.sondeando).toBe(false);
    expect(el.textContent).toContain('No pudimos consultar este pago');
    vi.advanceTimersByTime(SONDEO_BREB_MS * 3);
    http.expectNone(`${API}/cobranza/breb/9`);
  });

  it('reutiliza el cobro vivo que ya tenía la pantalla: no pide otro, consulta el suyo', async () => {
    await crear(cobro());
    http.expectNone(`${API}/cobranza/breb`);
    http.expectOne(`${API}/cobranza/breb/9`).flush({ success: true, data: cobro() });
    fixture.detectChanges();
    expect(el.querySelector('.pb__monto-valor')?.textContent).toContain('67.988');
    expect(fixture.componentInstance.sondeando).toBe(true);
  });

  it('un cobro previo vencido no se reutiliza: se pide uno nuevo', async () => {
    await crear(cobro({ estado: 'VENCIDO' }));
    http.expectOne(`${API}/cobranza/breb`).flush({ success: true, data: cobro() });
  });

  it('un cobro previo con OTRO total (pasó a anual) no se reutiliza: se pide uno nuevo', async () => {
    await crear(cobro({ total_facturas: 680000, monto: 679990 }));
    http.expectOne(`${API}/cobranza/breb`).flush({ success: true, data: cobro() });
    http.expectNone(`${API}/cobranza/breb/9`);
  });

  it('el sondeo lo ve CANCELADO por TOTAL_CAMBIO: pide otro en silencio y avisa a la pantalla', async () => {
    await montar();
    const cambio = contar(fixture.componentInstance.totalCambio);
    siguienteConsulta().flush({
      success: true,
      data: cobro({ estado: 'CANCELADO', motivo_cancelacion: 'TOTAL_CAMBIO' }),
    });
    expect(cambio.n).toBe(1);
    const req = http.expectOne(`${API}/cobranza/breb`);
    expect(req.request.body).toEqual({ id_facturas: [41] });
    req.flush({
      success: true,
      data: cobro({ id_cobro: 10, total_facturas: 680000, monto: 679990 }),
    });
    fixture.detectChanges();
    expect(el.querySelector('.pb__monto-valor')?.textContent).toContain('679.990');
    // Nunca pasó por «venció»: no hay botón de preparar otro.
    expect(el.textContent).not.toContain('Preparar de nuevo');
    expect(fixture.componentInstance.sondeando).toBe(true);
    vi.advanceTimersByTime(SONDEO_BREB_MS);
    http
      .expectOne(`${API}/cobranza/breb/10`)
      .flush({ success: true, data: cobro({ id_cobro: 10 }) });
  });

  it('cancelado por otra razón sigue siendo «vencido» (no se prepara solo)', async () => {
    await montar();
    siguienteConsulta().flush({
      success: true,
      data: cobro({ estado: 'CANCELADO', motivo_cancelacion: 'OTRAS_FACTURAS' }),
    });
    http.expectNone(`${API}/cobranza/breb`);
    expect(fixture.componentInstance.sondeando).toBe(false);
  });

  describe('en línea', () => {
    async function montarEnLinea(inicial: PagoBreb = cobro()) {
      await crear(null, 'en-linea');
      http.expectOne(`${API}/cobranza/breb`).flush({ success: true, data: inicial });
      fixture.detectChanges();
    }

    it('es un panel de la pantalla, no una ventana: sin fondo, sin «Cerrar»', async () => {
      await montarEnLinea();
      expect(el.querySelector('[role="dialog"]')).toBeNull();
      expect(el.querySelector('.pb__overlay')).toBeNull();
      expect(el.querySelector('.pb--en-linea')).not.toBeNull();
      expect(
        [...el.querySelectorAll('button')].some((b) => b.textContent?.includes('Cerrar')),
      ).toBe(false);
      expect(el.textContent).toContain('Paga con Bre-B');
      // «Sin comisión» es cosa nuestra: no se le muestra al cliente.
      expect(el.textContent).not.toContain('Sin comisión');
      expect(el.textContent).toContain('Puedes salir de esta pantalla');
      expect(fixture.componentInstance.sondeando).toBe(true);
    });

    it('si llegan las mismas facturas en objetos nuevos (recarga), no pide otro cobro', async () => {
      await montarEnLinea();
      fixture.componentRef.setInput('facturas', [{ ...FACTURA }]);
      fixture.detectChanges();
      http.expectNone(`${API}/cobranza/breb`);
    });

    it('si la misma factura cambia de total (activar anual / volver a mensual), pide otro cobro', async () => {
      await montarEnLinea();
      fixture.componentRef.setInput('facturas', [{ ...FACTURA, total: 680000 }]);
      fixture.detectChanges();
      const anual = http.expectOne(`${API}/cobranza/breb`);
      expect(anual.request.body).toEqual({ id_facturas: [41] });
      anual.flush({
        success: true,
        data: cobro({ id_cobro: 11, total_facturas: 680000, monto: 680000 }),
      });
      fixture.detectChanges();
      expect(el.querySelector('.pb__monto-valor')?.textContent).toContain('680.000');

      fixture.componentRef.setInput('facturas', [{ ...FACTURA }]);
      fixture.detectChanges();
      http.expectOne(`${API}/cobranza/breb`).flush({ success: true, data: cobro() });
      fixture.detectChanges();
      expect(el.querySelector('.pb__monto-valor')?.textContent).toContain('67.988');
    });

    it('si cambia el juego de facturas, pide el cobro de las nuevas', async () => {
      await montarEnLinea();
      fixture.componentRef.setInput('facturas', [FACTURA, { ...FACTURA, id_factura: 42 }]);
      fixture.detectChanges();
      const req = http.expectOne(`${API}/cobranza/breb`);
      expect(req.request.body).toEqual({ id_facturas: [41, 42] });
      req.flush({ success: true, data: cobro({ id_facturas: [41, 42] }) });
    });

    it('si el cobro no se puede preparar, avisa a la pantalla y ofrece reintentar', async () => {
      await crear(null, 'en-linea');
      const fallo = contar(fixture.componentInstance.fallo);
      http
        .expectOne(`${API}/cobranza/breb`)
        .flush({ success: false, message: 'Sin llave' }, { status: 503, statusText: 'x' });
      fixture.detectChanges();
      expect(fallo.n).toBe(1);
      expect(el.textContent).toContain('Sin llave');
      expect(fixture.componentInstance.sondeando).toBe(false);
      const reintentar = [...el.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Preparar de nuevo'),
      );
      reintentar!.click();
      http.expectOne(`${API}/cobranza/breb`).flush({ success: true, data: cobro() });
    });

    it('al destruirse (salir de la pantalla) deja de preguntar', async () => {
      await montarEnLinea();
      fixture.destroy();
      vi.advanceTimersByTime(SONDEO_BREB_MS * 3);
      http.expectNone(`${API}/cobranza/breb/9`);
    });
  });
});

describe('faseDeCobro', () => {
  const ahora = Date.parse('2026-12-03T15:00:00Z');
  const base = { vence_en: '2026-12-05T15:00:00Z' } as PagoBreb;

  it('traduce cada estado', () => {
    expect(faseDeCobro({ ...base, estado: 'PENDIENTE' }, ahora)).toBe('esperando');
    expect(faseDeCobro({ ...base, estado: 'PAGADO', aplicado: false }, ahora)).toBe('aplicando');
    expect(faseDeCobro({ ...base, estado: 'PAGADO', aplicado: true }, ahora)).toBe('confirmado');
    expect(faseDeCobro({ ...base, estado: 'REVISAR' }, ahora)).toBe('revisar');
    expect(faseDeCobro({ ...base, estado: 'CANCELADO' }, ahora)).toBe('vencido');
    expect(
      faseDeCobro({ ...base, estado: 'PENDIENTE', vence_en: '2026-12-03T14:00:00Z' }, ahora),
    ).toBe('vencido');
  });
});
