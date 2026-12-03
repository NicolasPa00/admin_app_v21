import { describe, it, expect, afterEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { CobranzaComponent } from './cobranza.component';
import { FilaCartera } from '../../models/cobranza.models';
import { environment } from '../../../../environments/environment';

const API = environment.apiUrl;

function fila(cambios: Partial<FilaCartera> = {}): FilaCartera {
  return {
    id_suscripcion: 1,
    id_negocio: 6,
    negocio: 'Zona Burger',
    email_contacto: null,
    id_plan: 3,
    plan: 'Plan Avanzado',
    ciclo: 'mensual',
    moneda: 'COP',
    pasarela: 'wompi',
    estado: 'activa',
    proximo_cobro: null,
    es_retenedor: false,
    plan_hasta: '2026-12-05',
    facturas_pendientes: 0,
    deuda: 0,
    pendiente_desde: null,
    ...cambios,
  };
}

describe('Cobranza · interruptor de Bre-B', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<CobranzaComponent>;
  let el: HTMLElement;

  async function montar(f: FilaCartera, resumen: Record<string, unknown> = {}) {
    await TestBed.configureTestingModule({
      imports: [CobranzaComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CobranzaComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne((r) => r.url === `${API}/cobranza/cartera`).flush({ success: true, data: [f] });
    http.expectOne((r) => r.url === `${API}/cobranza/ingresos`).flush({ success: true, data: [] });
    fixture.detectChanges();
    (el.querySelector('.cob__toggle') as HTMLButtonElement).click();
    http
      .expectOne((r) => r.url === `${API}/cobranza/mi-suscripcion`)
      .flush({
        success: true,
        data: { suscripcion: null, precio: 1, facturas: [], pasarelas: [], pais: 'CO', ...resumen },
      });
    fixture.detectChanges();
  }

  const interruptor = () => el.querySelector('.cob__breb input') as HTMLInputElement;

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('lee breb_habilitado de la raíz del resumen', async () => {
    await montar(fila(), { breb_habilitado: true });
    expect(interruptor().checked).toBe(true);
    expect(interruptor().disabled).toBe(false);
  });

  it('a un retenedor apagado no se le puede encender, y se dice por qué', async () => {
    await montar(fila({ es_retenedor: true, breb_habilitado: false }));
    expect(interruptor().disabled).toBe(true);
    expect(el.querySelector('.cob__breb')?.textContent).toContain('Retiene en la fuente');
  });

  it('a un retenedor encendido sí se le puede apagar', async () => {
    await montar(fila({ es_retenedor: true, breb_habilitado: true }));
    expect(interruptor().disabled).toBe(false);
    interruptor().click();
    const req = http.expectOne(`${API}/cobranza/negocios/6/breb`);
    expect(req.request.body).toEqual({ habilitado: false });
    req.flush({ success: true, data: { habilitado: false } });
  });
});
