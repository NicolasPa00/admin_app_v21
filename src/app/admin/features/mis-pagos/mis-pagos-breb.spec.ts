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

  function cobro(ids: number[], cambios: Partial<PagoBreb> = {}): PagoBreb {
    return {
      id_cobro: 9,
      estado: 'PENDIENTE',
      monto: 67988 * ids.length,
      total_facturas: 67999 * ids.length,
      vence_en: new Date(Date.now() + 72 * 3600_000).toISOString(),
      id_facturas: ids,
      referencias: ids.map((id) => `ESC-${id}`),
      aplicado: false,
      llave: '@escalapp',
      titular: 'Nicolás P.',
      qr: null,
      ...cambios,
    };
  }

  /** Lo que pidió el panel Bre-B al montarse (o [] si no se montó). */
  let postsBreb: { body: unknown }[] = [];

  /**
   * Responde lo que pidan los hijos (pago automático, ciclo…) con datos vacíos, y el POST de
   * Bre-B con un cobro de las facturas pedidas (o con un error, si `brebFalla`).
   */
  function responderResto(brebFalla = false) {
    for (const r of http.match(() => true)) {
      if (r.cancelled) continue;
      if (r.request.url === `${API}/cobranza/breb` && r.request.method === 'POST') {
        postsBreb.push({ body: r.request.body });
        if (brebFalla) {
          r.flush(
            { success: false, message: 'Bre-B no está disponible.' },
            {
              status: 503,
              statusText: 'Service Unavailable',
            },
          );
        } else {
          const ids = (r.request.body as { id_facturas: number[] }).id_facturas;
          r.flush({ success: true, data: cobro(ids) });
        }
      } else {
        r.flush({ success: true, data: null });
      }
    }
  }

  async function montar(c: CobroNegocio, brebFalla = false) {
    postsBreb = [];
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
    responderResto(brebFalla);
    fixture.detectChanges();
    responderResto(brebFalla);
    fixture.detectChanges();
  }

  const botones = (texto: string) =>
    [...el.querySelectorAll('button')].filter((b) => b.textContent?.includes(texto));

  const panel = () => el.querySelector('app-pago-breb');
  const otras = () => [...el.querySelectorAll<HTMLDetailsElement>('details.mp__otras')];

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('con Bre-B, lo primero es el panel en línea con el monto y la llave, sin abrir nada', async () => {
    await montar(negocio());
    const p = panel();
    expect(p).not.toBeNull();
    // El panel va ANTES que la factura y su pasarela.
    const factura = el.querySelector('.mp__factura')!;
    expect(p!.compareDocumentPosition(factura) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(p!.textContent).toContain('Paga con Bre-B');
    expect(p!.textContent).toContain('Transfiere exactamente');
    expect(p!.textContent).toContain('@escalapp');
    expect(p!.textContent).toContain('Esperando tu transferencia');
    // Sin ventana modal.
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });

  it('la forma de pago (mensual / anual) va ARRIBA del panel Bre-B, con el ahorro en pesos', async () => {
    await montar(negocio());
    const ciclo = el.querySelector('app-ciclo-pago');
    expect(ciclo).not.toBeNull();
    expect(
      ciclo!.compareDocumentPosition(panel()!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(ciclo!.textContent).toContain('¿Cómo quieres pagar?');
    expect(ciclo!.textContent).toContain('2 meses gratis');
    expect(ciclo!.textContent).toContain('679.990'); // 10 meses
    expect(ciclo!.textContent).toContain('Ahorras');
    expect(ciclo!.textContent).toContain('135.998'); // 2 meses
  });

  /** Plan al día, para que la factura diga «se renueva por…». */
  const alDia = {
    fecha_inicio: '2026-01-01',
    fecha_fin: '2099-08-18',
    dias_restantes: 200,
    estado: 'ACTIVO' as const,
  };

  it('en mensual la factura dice «Mensualidad» y «por un mes»', async () => {
    await montar(negocio({ vigencia: alDia }));
    const f = el.querySelector('.mp__factura')!;
    expect(f.textContent).toContain('Mensualidad · Plan Avanzado');
    expect(f.textContent).toContain('se renueva por un mes');
  });

  it('en anual la factura dice «Pago anual» y «por un año», no «por un mes»', async () => {
    await montar(
      negocio({ ciclo: 'anual', vigencia: alDia, facturas: [{ ...factura(41), total: 679990 }] }),
    );
    const f = el.querySelector('.mp__factura')!;
    expect(f.textContent).toContain('Pago anual · Plan Avanzado');
    expect(f.textContent).toContain('se renueva por un año');
    expect(f.textContent).not.toContain('por un mes');
  });

  it('pide UN cobro al mostrarse, aunque la pantalla vuelva a pintar', async () => {
    await montar(negocio());
    fixture.detectChanges();
    fixture.detectChanges();
    expect(postsBreb).toEqual([{ body: { id_facturas: [41] } }]);
  });

  it('las pasarelas quedan en «Otras formas de pago», cerrada', async () => {
    await montar(negocio());
    const d = otras();
    expect(d.length).toBe(1);
    expect(d[0].open).toBe(false);
    expect(d[0].querySelector('summary')?.textContent).toContain('Otras formas de pago');
    expect(d[0].textContent).toContain('con Wompi');
  });

  it('si Bre-B no se puede preparar: lo dice y abre las otras formas de pago', async () => {
    await montar(negocio(), true);
    expect(panel()?.textContent).toContain('Bre-B no está disponible.');
    expect(panel()?.textContent).toContain('paga con otra forma de pago');
    expect(otras()[0].open).toBe(true);
    expect(botones('con Wompi').length).toBe(1);
  });

  it('sin Bre-B todo queda como antes: pasarelas a la vista, sin desplegable', async () => {
    await montar(negocio({ breb: false }));
    expect(panel()).toBeNull();
    expect(otras().length).toBe(0);
    expect(botones('con Wompi').length).toBe(1);
    expect(postsBreb.length).toBe(0);
  });

  it('a un retenedor no le ofrece Bre-B: le explica por qué', async () => {
    await montar(negocio({ es_retenedor: true }));
    expect(panel()).toBeNull();
    expect(postsBreb.length).toBe(0);
    expect(el.textContent).toContain('retiene en la fuente');
    expect(otras().length).toBe(0);
    expect(botones('con Wompi').length).toBe(1);
  });

  it('con varias facturas, UN panel y UN cobro con todas juntas', async () => {
    await montar(negocio({ facturas: [factura(41), factura(42)] }));
    expect(el.querySelectorAll('app-pago-breb').length).toBe(1);
    expect(postsBreb).toEqual([{ body: { id_facturas: [41, 42] } }]);
    expect(panel()?.textContent).toContain('Tus 2 cobros en una sola transferencia');
    expect(otras().length).toBe(2);
  });

  it('con un pago Bre-B recibido y sin aplicar, apaga los botones de pago de esa factura', async () => {
    await montar(negocio());
    const cmp = fixture.componentInstance as unknown as {
      brebConfirmado(p: PagoBreb): void;
    };
    cmp.brebConfirmado({ id_facturas: [41] } as PagoBreb);
    fixture.detectChanges();
    expect(el.textContent).toContain('Recibimos tu pago por Bre-B');
    expect(botones('con Wompi').length).toBe(0);
    expect(otras().length).toBe(0);
  });

  it('si el backend dice breb_pagado_sin_aplicar (p. ej. tras recargar), no hay panel ni pago doble', async () => {
    await montar(
      negocio({
        facturas: [{ ...factura(41), breb_pagado_sin_aplicar: true }, factura(42)],
      }),
    );
    expect(el.textContent).toContain(
      'Recibimos tu pago por Bre-B; en unos minutos se verá aplicado',
    );
    expect(panel()).toBeNull();
    expect(postsBreb.length).toBe(0);
    // La otra factura sí se puede pagar, con la pasarela a la vista.
    expect(botones('con Wompi').length).toBe(1);
  });

  it('cuando el pago queda aplicado, avisa y recarga la pantalla', async () => {
    await montar(negocio());
    const cmp = fixture.componentInstance as unknown as { brebPagado(p: PagoBreb): void };
    cmp.brebPagado(cobro([41], { estado: 'PAGADO', aplicado: true }));
    expect(http.match(`${API}/cobranza/mis-cobros`).length).toBe(1);
  });
});
