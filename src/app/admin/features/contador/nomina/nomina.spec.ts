import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../environments/environment';
import { NominaContadorService } from './nomina.service';
import { estadoFila, etiquetaMes, finDeMes, liquidacionInicial, totales } from './nomina-utils';
import { LiquidacionDialogoComponent } from './liquidacion-dialogo/liquidacion-dialogo.component';
import { EmpleadoDialogoComponent } from './empleado-dialogo/empleado-dialogo.component';
import { Empleado } from './nomina.models';

const API = `${environment.apiUrl}/contador/empresas/41/nomina`;

describe('nomina-utils', () => {
  it('suma como el servidor (espejo de liquidacionService.totales)', () => {
    const t = totales(
      {
        dias_trabajados: 30,
        sueldo_trabajado: 1423500,
        auxilio_transporte: 200000,
        incapacidades: [{ cantidad: 2, tipo: '1', pago: 63266.67 }],
      },
      { salud: { porcentaje: 4, deduccion: 56940 }, pension: { porcentaje: 4, deduccion: 56940 } },
    );
    expect(t).toEqual({ devengados: 1686766.67, deducciones: 113880, comprobante: 1572886.67 });
  });

  it('una liquidación nueva trae 30 días y el sueldo del contrato; los descuentos los pone quien liquida', () => {
    const l = liquidacionInicial(1500000);
    expect(l.devengados).toMatchObject({ dias_trabajados: 30, sueldo_trabajado: 1500000 });
    expect(l.deducciones.salud).toEqual({ porcentaje: 4, deduccion: 0 });
  });

  it('mes y fecha de pago sugerida', () => {
    expect(etiquetaMes('2026-11')).toBe('noviembre de 2026');
    expect(finDeMes('2026-02')).toBe('2026-02-28');
    expect(finDeMes('2028-02')).toBe('2028-02-29');
  });

  it('estado de cada fila según su documento', () => {
    expect(estadoFila(null, null).texto).toBe('Sin liquidar');
    expect(estadoFila('BORRADOR', null).clase).toBe('info');
    expect(estadoFila('TRANSMITIDA', 'ACEPTADO').clase).toBe('ok');
    expect(estadoFila('TRANSMITIDA', 'RECHAZADO')).toEqual({
      texto: 'Rechazada: corrígela',
      clase: 'error',
    });
    expect(estadoFila('TRANSMITIDA', 'EN_COLA').clase).toBe('aviso');
    expect(estadoFila('ELIMINADA', 'ACEPTADO').clase).toBe('anulado');
  });
});

describe('NominaContadorService', () => {
  let servicio: NominaContadorService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(NominaContadorService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('toda escritura lleva la Idempotency-Key que le da el diálogo', () => {
    servicio.crearEmpleado(41, { numero_documento: '1' }, 'portal-llave-1').subscribe();
    const r1 = http.expectOne(`${API}/empleados`);
    expect(r1.request.method).toBe('POST');
    expect(r1.request.headers.get('Idempotency-Key')).toBe('portal-llave-1');
    r1.flush({ success: true, data: {} });

    servicio.transmitir(41, 7, 'portal-llave-2').subscribe();
    const r2 = http.expectOne(`${API}/periodos/7/transmitir`);
    expect(r2.request.headers.get('Idempotency-Key')).toBe('portal-llave-2');
    r2.flush({ success: true, data: { documentos: [], transmitidas: 0 } });

    servicio
      .guardarLiquidacion(
        41,
        7,
        3,
        {
          devengados: { dias_trabajados: 30, sueldo_trabajado: 1 },
          deducciones: {
            salud: { porcentaje: 4, deduccion: 0 },
            pension: { porcentaje: 4, deduccion: 0 },
          },
        },
        'k3',
      )
      .subscribe();
    const r3 = http.expectOne(`${API}/periodos/7/liquidaciones/3`);
    expect(r3.request.method).toBe('PUT');
    expect(r3.request.headers.get('Idempotency-Key')).toBe('k3');
    r3.flush({ success: true, data: {} });

    servicio
      .ajustar(41, 9, { tipo: 'ELIMINAR', motivo: 'Se transmitió por error' }, 'k4')
      .subscribe();
    const r4 = http.expectOne(`${API}/liquidaciones/9/ajuste`);
    expect(r4.request.body).toEqual({ tipo: 'ELIMINAR', motivo: 'Se transmitió por error' });
    expect(r4.request.headers.get('Idempotency-Key')).toBe('k4');
    r4.flush({ success: true, data: {} });
  });

  it('las lecturas no llevan llave y desempacan `data`', () => {
    let empleados: Empleado[] | undefined;
    servicio.empleados(41, 'TODOS').subscribe((e) => (empleados = e));
    const r = http.expectOne(`${API}/empleados?estado=TODOS`);
    expect(r.request.headers.has('Idempotency-Key')).toBe(false);
    r.flush({ success: true, data: { habilitada: true, empleados: [{ id_empleado: 1 }] } });
    expect(empleados).toHaveLength(1);
  });
});

describe('diálogos', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('liquidación: lo que viaja no lleva ceros de sobra y separa incapacidades de licencias', () => {
    const f = TestBed.createComponent(LiquidacionDialogoComponent);
    f.componentRef.setInput('idNegocio', 41);
    const c = f.componentInstance;
    c.cargar(
      {
        dias_trabajados: 28,
        sueldo_trabajado: 1300000,
        incapacidades: [{ cantidad: 2, tipo: '2', pago: 90000 }],
        licencias: { no_remuneradas: [{ cantidad: 1 }] },
        horas_extra: [{ tipo: 'HEN', cantidad: 3, pago: 30000 }],
      },
      {
        salud: { porcentaje: 4, deduccion: 52000 },
        pension: { porcentaje: 4, deduccion: 52000 },
        libranzas: [{ descripcion: 'Banco', deduccion: 10000 }],
      },
    );
    const p = c.peticion();
    expect(p.devengados.incapacidades).toEqual([
      { fecha_inicio: null, fecha_fin: null, cantidad: 2, tipo: '2', pago: 90000 },
    ]);
    expect(p.devengados.licencias?.no_remuneradas).toEqual([
      { fecha_inicio: null, fecha_fin: null, cantidad: 1 },
    ]);
    expect(p.devengados.horas_extra).toEqual([{ tipo: 'HEN', cantidad: 3, pago: 30000 }]);
    expect(p.devengados.primas).toBeNull();
    expect(p.devengados.comisiones).toEqual([]);
    expect(p.deducciones.fondo_sp).toBeNull();
    expect(p.deducciones.libranzas).toEqual([{ descripcion: 'Banco', deduccion: 10000 }]);
  });

  it('empleado: al editar, la cuenta solo viaja si se escribe una nueva', () => {
    const f = TestBed.createComponent(EmpleadoDialogoComponent);
    f.componentRef.setInput('idNegocio', 41);
    f.detectChanges();
    const c = f.componentInstance;
    const emp = {
      id_empleado: 5,
      tipo_documento: '13',
      numero_documento: '1085',
      primer_nombre: 'Ana',
      otros_nombres: null,
      primer_apellido: 'Pérez',
      segundo_apellido: null,
      tipo_contrato: '2',
      sueldo: 1500000,
      salario_integral: false,
      fecha_ingreso: '2025-03-01',
      municipio_dane: '52001',
      direccion: 'Cra 1',
      metodo_pago: '47',
      banco: 'Bancolombia',
      tipo_cuenta: 'AHORROS',
      cuenta_enmascarada: '****5678',
      correo: null,
      estado: 'A',
    } as unknown as Empleado;
    // showModal no existe en jsdom: se abre sin el <dialog>.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    c.abrir('editar', emp);
    const p = c.peticion();
    expect('numero_cuenta' in p).toBe(false);
    expect(p).toMatchObject({ numero_documento: '1085', sueldo: 1500000, banco: 'Bancolombia' });
    // Sin periodicidad guardada se asume mensual (tabla 5.5.1, código 5).
    expect(p.periodicidad_pago).toBe('5');
  });
});
