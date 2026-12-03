import { describe, it, expect, afterEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { MisPagosComponent } from './mis-pagos.component';
import { CobroNegocio, FacturaPendiente, PagoBreb } from '../../models/cobranza.models';
import { environment } from '../../../../environments/environment';

const API = environment.apiUrl;

function factura(id: number): FacturaPendiente {
  return {
    id_factura: id,
    referencia: `ESC-${id}`,
    periodo_inicio: '2026-12-05',
    periodo_fin: '2027-01-04',
    total: 67999,
    moneda: 'COP',
    tipo: 'renovacion',
    plan: 'Plan Avanzado',
    lineas: [],
  };
}

function negocio(cambios: Partial<CobroNegocio> = {}): CobroNegocio {
  return {
    id_negocio: 6,
    negocio: 'Zona Burger',
    plan: 'Plan Avanzado',
    id_plan: 3,
    ciclo: 'mensual',
    moneda: 'COP',
    vigencia: null,
    facturas: [factura(41)],
    pasarelas: [{ codigo: 'wompi', nombre: 'Wompi', recomendada: true }],
    planes: [],
    breb: true,
    es_retenedor: false,
    ...cambios,
  };
}

describe('MisPagos · Bre-B', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<MisPagosComponent>;
  let el: HTMLElement;

  /** Responde todo lo que pidan los hijos (pago automático, ciclo…) con datos vacíos. */
  function responderResto() {
    for (const r of http.match(() => true)) {
      if (!r.cancelled) r.flush({ success: true, data: null });
    }
  }

  async function montar(c: CobroNegocio) {
    await TestBed.configureTestingModule({
      imports: [MisPagosComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MisPagosComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne(`${API}/cobranza/mis-cobros`).flush({ success: true, data: [c] });
    fixture.detectChanges();
    responderResto();
    fixture.detectChanges();
  }

  const botones = (texto: string) =>
    [...el.querySelectorAll('button')].filter((b) => b.textContent?.includes(texto));

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('ofrece «Pagar con Bre-B» si el backend dice breb y no retiene', async () => {
    await montar(negocio());
    expect(botones('Pagar con Bre-B').length).toBe(1);
  });

  it('a un retenedor no le ofrece Bre-B: le explica por qué', async () => {
    await montar(negocio({ es_retenedor: true }));
    expect(botones('Bre-B').length).toBe(0);
    expect(el.textContent).toContain('retiene en la fuente');
  });

  it('con varias facturas solo ofrece pagarlas todas juntas', async () => {
    await montar(negocio({ facturas: [factura(41), factura(42)] }));
    expect(botones('Pagar con Bre-B').length).toBe(0);
    expect(botones('con Bre-B').length).toBe(1);
    expect(el.textContent).toContain('en una sola transferencia');
  });

  it('con un pago Bre-B recibido y sin aplicar, apaga los botones de pago de esa factura', async () => {
    await montar(negocio());
    const cmp = fixture.componentInstance as unknown as {
      brebConfirmado(p: PagoBreb): void;
    };
    cmp.brebConfirmado({ id_facturas: [41] } as PagoBreb);
    fixture.detectChanges();
    expect(el.textContent).toContain('Recibimos tu pago por Bre-B');
    expect(botones('Bre-B').length).toBe(0);
    expect(botones('con Wompi').length).toBe(0);
  });

  it('si el backend dice breb_pagado_sin_aplicar (p. ej. tras recargar), tampoco hay botones', async () => {
    await montar(
      negocio({
        facturas: [{ ...factura(41), breb_pagado_sin_aplicar: true }, factura(42)],
      }),
    );
    expect(el.textContent).toContain(
      'Recibimos tu pago por Bre-B; en unos minutos se verá aplicado',
    );
    // Ni «pagar todo» ni la pasarela de la factura bloqueada; la otra factura sí se puede pagar.
    expect(botones('con Bre-B').length).toBe(0);
    expect(botones('con Wompi').length).toBe(1);
  });

  it('sin el campo (backend viejo) todo se ofrece como antes', async () => {
    await montar(negocio());
    expect(el.textContent).not.toContain('Recibimos tu pago por Bre-B');
    expect(botones('con Wompi').length).toBe(1);
  });

  it('el botón de pagar todo con Bre-B se apaga mientras se procesa otro pago', async () => {
    await montar(negocio({ facturas: [factura(41), factura(42)] }));
    const cmp = fixture.componentInstance as unknown as { procesando: { set(v: string): void } };
    cmp.procesando.set('ESC-41');
    fixture.detectChanges();
    expect((botones('con Bre-B')[0] as HTMLButtonElement).disabled).toBe(true);
  });
});
