import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { CONTADOR_ROUTES } from '../contador.routes';
import { EmpresaResumen } from '../../../models/contador.models';
import { environment } from '../../../../../environments/environment';

const URL = `${environment.apiUrl}/contador/empresas`;

function resumen(cambios: Partial<EmpresaResumen> = {}): EmpresaResumen {
  return {
    id_negocio: 41,
    nombre: 'Mi Pueblo Pastuso',
    modulo: 'RESTAURANTE',
    rol: 'CONTADOR',
    fiscal: {
      numero_documento: '900123456',
      dv: '7',
      razon_social: null,
      regimen: 'ORDINARIO',
      responsable_iva: false,
      responsable_inc: true,
      completo: true,
    },
    fe: { configurada: true, estado: 'ACTIVO', ambiente: 'PRODUCCION' },
    cifras: {
      ventas_cobradas: 14518700,
      propina: 0,
      pedidos: 664,
      documentado: 5736700,
      documentos: 286,
      compras: 0,
      compras_n: 0,
      soportado: true,
    },
    alertas: [
      {
        codigo: 'DOC_RECHAZADOS',
        nivel: 'ROJO',
        cantidad: 2,
        texto: '2 documentos rechazados por la DIAN',
      },
    ],
    semaforo: 'ROJO',
    desglose_fe: {
      por_tipo: { POS: { n: 286, total: 5736700 } },
      impuestos: { iva: 0, inc: 424941, otros: 0 },
    },
    caja: { cierres: 8, con_diferencia: 0, abiertas_viejas: 0 },
    compras: { total: 0, n: 0, sin_adjunto: 0 },
    ...cambios,
  };
}

describe('FichaEmpresaComponent', () => {
  let http: HttpTestingController;

  async function abrir(url: string, datos: EmpresaResumen) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'admin/contador', children: CONTADOR_ROUTES }]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    const req = http.expectOne((r) => r.url === `${URL}/41/resumen`);
    const periodo = req.request.params.get('periodo');
    req.flush({ success: true, message: 'ok', data: datos });
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    const el = harness.routeNativeElement as HTMLElement;
    const pestanas = [...el.querySelectorAll('.ui-pestanas .ui-pestana')].map((p) =>
      p.textContent?.trim(),
    );
    return { el, pestanas, periodo };
  }

  afterEach(() => http.verify());

  it('pide el resumen con el periodo de la URL y enseña las pestañas de un restaurante', async () => {
    const { el, pestanas, periodo } = await abrir(
      '/admin/contador/empresa/41?periodo=2026-11',
      resumen(),
    );
    expect(periodo).toBe('2026-11');
    expect(el.querySelector('h1')?.textContent).toContain('Mi Pueblo Pastuso');
    expect(el.textContent).toContain('NIT 900123456-7');
    expect(el.textContent).toContain('Responsable de INC');
    expect(pestanas).toEqual([
      'Resumen',
      'Ventas y caja',
      'Documentos',
      'Compras y gastos',
      'Reportes',
      'Soporte',
      'Nómina',
      'Contabilidad',
    ]);
    // El texto de la alerta llega tal cual, con su enlace a Documentos filtrado.
    expect(el.textContent).toContain('2 documentos rechazados por la DIAN');
    const ver = el.querySelector<HTMLAnchorElement>('.rs__ver');
    expect(ver?.getAttribute('href')).toContain('/admin/contador/empresa/41/documentos');
    expect(ver?.getAttribute('href')).toContain('estado=RECHAZADO');
    // Las ventas de las pestañas se piden aparte; aquí no hay ninguna otra petición.
  });

  it('el aviso «cobrado sin documento» lleva a Ventas → Sin documento con el rango de la cabecera', async () => {
    const { el } = await abrir(
      '/admin/contador/empresa/41?periodo=2026-11&desde=2026-11-01&hasta=2026-11-15',
      resumen(),
    );
    const enlace = el.querySelector<HTMLAnchorElement>('.rs__enlace');
    expect(enlace?.textContent).toContain('cobrado sin documento electrónico');
    const href = enlace?.getAttribute('href') ?? '';
    expect(href).toContain('/admin/contador/empresa/41/ventas');
    expect(href).toContain('vista=sin_documento');
    expect(href).toContain('desde=2026-11-01');
    expect(href).toContain('hasta=2026-11-15');
  });

  it('sin factura electrónica no hay pestaña Documentos', async () => {
    const { pestanas, el } = await abrir(
      '/admin/contador/empresa/41?periodo=2026-11',
      resumen({
        fe: { configurada: false, estado: null, ambiente: null },
        alertas: [],
        semaforo: 'VERDE',
      }),
    );
    expect(pestanas).toEqual(['Resumen', 'Ventas y caja', 'Compras y gastos', 'Reportes', 'Contabilidad']);
    expect(el.textContent).toContain('No emite con EscalApp');
  });

  it('otro módulo: solo Resumen y Documentos, y lo dice', async () => {
    const otro = resumen({ modulo: 'RESERVA', alertas: [], semaforo: 'VERDE' });
    otro.cifras = { ...otro.cifras!, soportado: false };
    const { pestanas, el } = await abrir('/admin/contador/empresa/41?periodo=2026-11', otro);
    expect(pestanas).toEqual(['Resumen', 'Documentos', 'Soporte', 'Nómina', 'Contabilidad']);
    expect(el.textContent).toContain('módulo reserva');
  });

  it('el negocio emisor de EscalApp (no restaurante) conserva la pestaña Compras y gastos', async () => {
    const emisor = resumen({ modulo: 'ESCALAPP', alertas: [], semaforo: 'VERDE' });
    emisor.cifras = { ...emisor.cifras!, soportado: false, gastos_soportado: true };
    const { pestanas } = await abrir('/admin/contador/empresa/41?periodo=2026-11', emisor);
    expect(pestanas).toEqual([
      'Resumen',
      'Documentos',
      'Compras y gastos',
      'Reportes',
      'Soporte',
      'Nómina',
      'Contabilidad',
    ]);
  });

  it('un 403 CONTADOR_SIN_ACCESO se explica en palabras', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'admin/contador', children: CONTADOR_ROUTES }]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/admin/contador/empresa/41');
    http
      .expectOne((r) => r.url === `${URL}/41/resumen`)
      .flush(
        { success: false, message: 'Sin acceso', code: 'CONTADOR_SIN_ACCESO' },
        { status: 403, statusText: 'Forbidden' },
      );
    harness.detectChanges();
    const el = harness.routeNativeElement as HTMLElement;
    expect(el.textContent).toContain('No tienes acceso a esta empresa');
    expect(el.querySelector('.ui-pestanas')).toBeNull();
  });
});
