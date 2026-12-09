import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../../environments/environment';
import { DsSemanalDialogoComponent, domingoDe, lunesDe } from './ds-semanal-dialogo.component';

const API = `${environment.apiUrl}/contador/empresas/41`;

type Interno = Record<string, any>;

const TERCERO = {
  id_tercero: 5,
  residente: true,
  tipo_documento: '13',
  numero_documento: '1085',
  dv: null,
  tipo_persona: '2',
  nombre: 'Doña Rosa',
  pais: 'CO',
  responsabilidades: [],
  obligado_facturar: false,
  confirmado_obligado_motivo: null,
};
const OBLIGADO = { ...TERCERO, id_tercero: 6, nombre: 'Obligado SAS', obligado_facturar: true };

const CANDIDATOS = [
  {
    origen: 'compra_restaurante',
    id: 1,
    fecha: '2026-11-24',
    descripcion: 'Verduras',
    referencia: 'R-1',
    total: 40000,
  },
  {
    origen: 'gasto_caja',
    id: 2,
    fecha: '2026-11-26',
    descripcion: 'Hielo',
    referencia: null,
    total: 10000,
  },
];

describe('lunesDe / domingoDe', () => {
  it('normaliza cualquier día a su semana de lunes a domingo', () => {
    expect(lunesDe('2026-11-24')).toBe('2026-11-23'); // martes
    expect(lunesDe('2026-11-23')).toBe('2026-11-23'); // lunes
    expect(lunesDe('2026-11-29')).toBe('2026-11-23'); // domingo
    expect(domingoDe('2026-11-24')).toBe('2026-11-29');
    expect(lunesDe('2026-12-01')).toBe('2026-11-30');
  });
});

describe('DsSemanalDialogoComponent', () => {
  let fixture: ComponentFixture<DsSemanalDialogoComponent>;
  let c: any; // acceso a lo protegido del componente
  let http: HttpTestingController;
  let emitidos: unknown[];

  beforeEach(() => {
    (HTMLDialogElement.prototype as Interno)['showModal'] ||= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    (HTMLDialogElement.prototype as Interno)['close'] ||= function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    TestBed.configureTestingModule({
      imports: [DsSemanalDialogoComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(DsSemanalDialogoComponent);
    fixture.componentRef.setInput('idNegocio', 41);
    emitidos = [];
    fixture.componentInstance.emitido.subscribe((r) => emitidos.push(r));
    http = TestBed.inject(HttpTestingController);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  function abrirConTerceros() {
    c.abrir();
    http.expectOne(`${API}/terceros`).flush({ success: true, data: [TERCERO, OBLIGADO] });
    fixture.detectChanges();
  }

  function elegirYBuscar() {
    c.elegirTercero('5');
    c.elegirSemana('2026-11-24');
    const req = http.expectOne((r) => r.url === `${API}/soporte/semanal/candidatos`);
    expect(req.request.params.get('id_tercero')).toBe('5');
    expect(req.request.params.get('semana')).toBe('2026-11-24');
    req.flush({
      success: true,
      data: { desde: '2026-11-23', hasta: '2026-11-29', items: CANDIDATOS },
    });
    fixture.detectChanges();
  }

  it('solo ofrece vendedores que no están obligados a facturar', () => {
    abrirConTerceros();
    const el = fixture.nativeElement as HTMLElement;
    const opciones = [...el.querySelectorAll('select')[0].querySelectorAll('option')]
      .map((o) => o.textContent?.trim())
      .join('|');
    expect(opciones).toContain('Doña Rosa');
    expect(opciones).not.toContain('Obligado SAS');
  });

  it('con vendedor y semana carga las operaciones, las marca todas y suma el total en vivo', () => {
    abrirConTerceros();
    elegirYBuscar();
    expect(c.seleccionados().length).toBe(2);
    expect(c.total()).toBe(50000);
    c.alternar(CANDIDATOS[1], false);
    expect(c.total()).toBe(40000);
    expect(c.valido()).toBe(true);
    c.alternarTodas(false);
    expect(c.valido()).toBe(false);
  });

  it('la semana sin operaciones lo dice y no deja emitir', () => {
    abrirConTerceros();
    c.elegirTercero('5');
    c.elegirSemana('2026-11-24');
    http
      .expectOne((r) => r.url === `${API}/soporte/semanal/candidatos`)
      .flush({ success: true, data: { items: [] } });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No hay compras ni gastos de esa semana',
    );
    expect(c.valido()).toBe(false);
  });

  it('pide confirmación y emite una sola vez con la Idempotency-Key, aunque haya doble clic', () => {
    abrirConTerceros();
    elegirYBuscar();
    c.emitir();
    expect(c.revisando()).toBe(true);
    http.expectNone(`${API}/soporte/semanal`);
    c.emitir();
    c.emitir(); // doble clic mientras se envía
    const req = http.expectOne(`${API}/soporte/semanal`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toBeTruthy();
    expect(req.request.body).toEqual({
      id_tercero: 5,
      semana: '2026-11-24',
      items: [
        { origen: 'compra_restaurante', id: 1 },
        { origen: 'gasto_caja', id: 2 },
      ],
      medio_pago: null,
      confirmar_obligado_motivo: null,
    });
    req.flush({
      success: true,
      data: {
        id_documento: 'x',
        tipo: 'DS',
        numero: 'DS1',
        estado: 'ACEPTADO',
        total: 50000,
        mensaje: 'ok',
      },
    });
    expect(emitidos.length).toBe(1);
    expect(c.enviando()).toBe(false);
  });

  it('un error del servidor se muestra con su mensaje y vuelve al formulario', () => {
    abrirConTerceros();
    elegirYBuscar();
    c.emitir();
    c.emitir();
    http.expectOne(`${API}/soporte/semanal`).flush(
      {
        success: false,
        message: 'La operación 2 ya tiene documento soporte',
        code: 'FE_DS_YA_EXISTE',
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(c.revisando()).toBe(false);
    expect(c.error()).toContain('ya tiene documento soporte');
    expect(emitidos.length).toBe(0);
  });
});
