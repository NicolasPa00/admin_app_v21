import { describe, it, expect, afterEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { CicloPagoComponent, preciosDeCiclo } from './ciclo-pago.component';
import { environment } from '../../../../environments/environment';

const API = environment.apiUrl;

describe('preciosDeCiclo', () => {
  it('en mensual: el año son 10 meses y el ahorro 2', () => {
    expect(preciosDeCiclo(69999, 'mensual')).toEqual({
      mensual: 69999,
      anual: 699990,
      ahorro: 139998,
    });
  });
  it('en anual: el mes sale del año', () => {
    expect(preciosDeCiclo(699990, 'anual')).toEqual({
      mensual: 69999,
      anual: 699990,
      ahorro: 139998,
    });
  });
  it('sin cobro pendiente no hay cifras', () => {
    expect(preciosDeCiclo(null, 'mensual')).toBeNull();
    expect(preciosDeCiclo(0, 'anual')).toBeNull();
  });
});

describe('CicloPagoComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<CicloPagoComponent>;
  let el: HTMLElement;

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  async function crear(ciclo: 'mensual' | 'anual', total: number | null) {
    await TestBed.configureTestingModule({
      imports: [CicloPagoComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CicloPagoComponent);
    fixture.componentRef.setInput('idNegocio', 22);
    fixture.componentRef.setInput('ciclo', ciclo);
    fixture.componentRef.setInput('total', total);
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  const opciones = () => [...el.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  const boton = (texto: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes(texto),
    );

  it('dos opciones con su monto; la activa marcada', async () => {
    await crear('mensual', 69999);
    const [mensual, anual] = opciones();
    expect(mensual.getAttribute('aria-checked')).toBe('true');
    expect(anual.getAttribute('aria-checked')).toBe('false');
    expect(mensual.textContent).toContain('69.999');
    expect(anual.textContent).toContain('699.990');
    expect(anual.textContent).toContain('2 meses gratis');
    expect(anual.textContent).toContain('Ahorras');
    expect(anual.textContent).toContain('139.998');
  });

  it('elegir anual pide confirmación con el monto nuevo y solo «Sí, cambiar» llama al backend', async () => {
    await crear('mensual', 69999);
    const cambios: number[] = [];
    fixture.componentInstance.actualizado.subscribe(() => cambios.push(1));

    opciones()[0].click(); // la activa: nada
    fixture.detectChanges();
    expect(boton('Sí, cambiar')).toBeUndefined();

    opciones()[1].click();
    fixture.detectChanges();
    expect(el.textContent).toContain('¿Pasar a pago anual?');
    expect(el.textContent).toContain('Tu cobro pendiente pasa a');
    http.expectNone(`${API}/cobranza/mi-ciclo`);

    boton('Sí, cambiar')!.click();
    const req = http.expectOne(`${API}/cobranza/mi-ciclo`);
    expect(req.request.body).toEqual({ id_negocio: 22, ciclo: 'anual' });
    req.flush({
      success: true,
      data: { ciclo: 'anual', mensaje: 'Listo', cobro: { total: 699990 } },
    });
    expect(cambios.length).toBe(1);
  });

  it('en anual, volver a mensual también confirma; «Cancelar» no cambia nada', async () => {
    await crear('anual', 699990);
    expect(opciones()[1].getAttribute('aria-checked')).toBe('true');
    opciones()[0].click();
    fixture.detectChanges();
    expect(el.textContent).toContain('¿Volver a pagar mes a mes?');
    boton('Cancelar')!.click();
    fixture.detectChanges();
    expect(boton('Sí, cambiar')).toBeUndefined();
    http.expectNone(`${API}/cobranza/mi-ciclo`);
  });

  it('sin cobro pendiente dice la regla sin cifras', async () => {
    await crear('mensual', null);
    expect(el.textContent).toContain('Pagas 10 meses y usas 12');
    expect(el.textContent).toContain('próxima renovación');
    expect(el.textContent).not.toContain('$');
  });
});
