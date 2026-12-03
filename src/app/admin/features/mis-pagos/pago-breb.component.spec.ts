import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { PagoBrebComponent, SONDEO_BREB_MS, faseDeCobro } from './pago-breb.component';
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

  async function montar(inicial: PagoBreb = cobro()) {
    await TestBed.configureTestingModule({
      imports: [PagoBrebComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PagoBrebComponent);
    fixture.componentRef.setInput('facturas', [FACTURA]);
    el = fixture.nativeElement;
    fixture.detectChanges();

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

  it('muestra el monto exacto, la advertencia y la llave', async () => {
    await montar();
    expect(el.textContent).toContain('Transfiere exactamente');
    expect(el.querySelector('.pb__monto-valor')?.textContent).toContain('67.988');
    expect(el.textContent).toContain('Ni un peso más ni uno menos');
    expect(el.textContent).toContain('@escalapp');
    // 12 pesos menos que la factura: se explica.
    expect(el.textContent).toContain('menos que tu factura');
    expect(fixture.componentInstance.sondeando).toBe(true);
  });

  it('pregunta cada 5 s y se detiene al confirmarse, avisando una sola vez', async () => {
    await montar();
    let avisos = 0;
    fixture.componentInstance.pagado.subscribe(() => avisos++);

    siguienteConsulta().flush({ success: true, data: cobro() });
    siguienteConsulta().flush({ success: true, data: cobro({ estado: 'PAGADO' }) });
    fixture.detectChanges();

    expect(el.textContent).toContain('¡Recibimos tu pago!');
    expect(avisos).toBe(1);
    expect(fixture.componentInstance.sondeando).toBe(false);

    vi.advanceTimersByTime(SONDEO_BREB_MS * 3);
    http.expectNone(`${API}/cobranza/breb/9`);
  });

  it('al cerrar la ventana deja de preguntar', async () => {
    await montar();
    let cerro = false;
    fixture.componentInstance.cerrar.subscribe(() => (cerro = true));
    siguienteConsulta().flush({ success: true, data: cobro() });

    (el.querySelector('.pb__pie button') as HTMLButtonElement).click();
    expect(cerro).toBe(true);
    expect(fixture.componentInstance.sondeando).toBe(false);
    vi.advanceTimersByTime(SONDEO_BREB_MS * 3);
    http.expectNone(`${API}/cobranza/breb/9`);
  });

  it('al destruirse limpia el intervalo', async () => {
    await montar();
    fixture.destroy();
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
});

describe('faseDeCobro', () => {
  const ahora = Date.parse('2026-12-03T15:00:00Z');
  const base = { vence_en: '2026-12-05T15:00:00Z' } as PagoBreb;

  it('traduce cada estado', () => {
    expect(faseDeCobro({ ...base, estado: 'PENDIENTE' }, ahora)).toBe('esperando');
    expect(faseDeCobro({ ...base, estado: 'PAGADO' }, ahora)).toBe('confirmado');
    expect(faseDeCobro({ ...base, estado: 'REVISAR' }, ahora)).toBe('revisar');
    expect(faseDeCobro({ ...base, estado: 'CANCELADO' }, ahora)).toBe('vencido');
    expect(
      faseDeCobro({ ...base, estado: 'PENDIENTE', vence_en: '2026-12-03T14:00:00Z' }, ahora),
    ).toBe('vencido');
  });
});
