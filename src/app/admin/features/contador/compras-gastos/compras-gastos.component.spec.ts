import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ComprasGastosContador, InformeEfectivo } from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { ComprasGastosEmpresaComponent } from './compras-gastos.component';

const API = `${environment.apiUrl}/contador/empresas/41`;

function informe(cambios: Partial<InformeEfectivo> = {}): InformeEfectivo {
  return {
    anio: 2026,
    soportado: true,
    uvt: 52374,
    totales: {
      compras: 1000000,
      gastos_caja: 100000,
      pagado: 1000000,
      efectivo: 300000,
      efectivo_compras: 200000,
      efectivo_gastos: 100000,
      bancarizado: 600000,
      sin_medio: 100000,
      n_sin_medio: 2,
      porcentaje_efectivo: 30,
    },
    limites: {
      porcentaje: { tope_pct: 40, tope: 400000, usado: 300000, proporcion: 0.75 },
      uvt_100000: { tope: 5237400000, usado: 300000, proporcion: 0 },
    },
    pagos_sobre_100_uvt: { umbral: 5237400, n: 1, total: 6000000, filas: [] },
    proveedores: [],
    semaforo: 'AMARILLO',
    avisos: [],
    nota: 'Orientativo',
    ...cambios,
  };
}

const compra = (id: number, extra: Record<string, unknown> = {}) => ({
  tipo: 'COMPRA',
  id,
  origen: 'caja',
  fecha: '2026-11-10',
  proveedor: 'Doña Rosa',
  identificacion: '123',
  referencia: `R-${id}`,
  subtotal: 100,
  descuento: 0,
  impuesto_registrado: 0,
  total: 100,
  medio_pago: 'Efectivo',
  medio_tipo: 'EFECTIVO',
  adjunto: 'SIN_ADJUNTO',
  adjunto_url: null,
  estado: 'REGISTRADA',
  ...extra,
});

const gasto = (id: number, extra: Record<string, unknown> = {}) => ({
  tipo: 'GASTO',
  id,
  origen: 'caja',
  fecha: '2026-11-12',
  concepto: 'Compra de hielo',
  tercero: null,
  medio: 'Efectivo',
  medio_tipo: 'EFECTIVO',
  monto: 25000,
  referencia: null,
  ...extra,
});

function datos(cambios: Partial<ComprasGastosContador> = {}): ComprasGastosContador {
  return {
    soportado: true,
    tipo: 'todo',
    con_caja: true,
    origenes_disponibles: ['caja', 'portal'],
    items: [gasto(7), compra(1), compra(2, { medio_tipo: 'SIN_MEDIO', medio_pago: null })] as never,
    pagina: 1,
    por_pagina: 50,
    total: 3,
    totales: {
      compras: {
        subtotal: 200,
        descuento: 0,
        impuesto_registrado: 0,
        total: 200,
        n: 2,
        sin_adjunto: 2,
      },
      gastos: { n: 1, monto: 25000 },
      n: 3,
      total: 25200,
    },
    ...cambios,
  };
}

describe('ComprasGastosEmpresaComponent — una sola pestaña', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  async function montar(
    query: Record<string, string>,
    lista: ComprasGastosContador,
    {
      efectivo = informe(),
      rol = 'CONTADOR',
      alertas = [],
    }: { efectivo?: InformeEfectivo | null; rol?: string; alertas?: unknown[] } = {},
  ) {
    const params = convertToParamMap(query);
    TestBed.configureTestingModule({
      imports: [ComprasGastosEmpresaComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        FichaEstado,
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(params), snapshot: { queryParamMap: params } },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const estado = TestBed.inject(FichaEstado);
    estado.fijar(41, '2026-11');
    estado.ponerResumen({ rol, alertas } as never);
    const f = TestBed.createComponent(ComprasGastosEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    const peticion = http.expectOne((r) => r.url === `${API}/compras-gastos`);
    peticion.flush({ success: true, data: lista });
    const resumen = http.expectOne((r) => r.url === `${API}/compras/efectivo`);
    expect(resumen.request.params.get('anio')).toBe('2026');
    if (efectivo) resumen.flush({ success: true, data: efectivo });
    else resumen.flush({ message: 'x' }, { status: 500, statusText: 'Error' });
    f.detectChanges();
    await f.whenStable();
    for (const r of http.match((x) => x.url.endsWith('/soporte'))) {
      r.flush({ success: true, data: { habilitado: false, documentos: {} } });
    }
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, peticion };
  }

  it('mezcla compras y gastos en una lista, cada fila con su tipo', async () => {
    const { el } = await montar({}, datos());
    const tipos = [...el.querySelectorAll('tbody tr')].map((tr) =>
      tr.querySelector('td[data-label="Tipo"]')?.textContent?.trim(),
    );
    expect(tipos).toEqual(['Gasto', 'Compra', 'Compra']);
    const nombres = [...el.querySelectorAll('tbody tr')].map((tr) =>
      tr.querySelector('td[data-label="Proveedor o concepto"] b')?.textContent?.trim(),
    );
    expect(nombres).toEqual(['Compra de hielo', 'Doña Rosa', 'Doña Rosa']);
  });

  it('un egreso de caja sin anotar dice qué falta y ofrece «Completar»; uno con consumidor final no ofrece documento soporte', async () => {
    const lista = datos({
      items: [
        gasto(7, { categoria: null, id_tercero: null, falta: ['categoria', 'proveedor'] }),
        gasto(8, {
          categoria: 'TRANSPORTE',
          tercero: 'Consumidor final / Otros',
          id_tercero: 3,
          tercero_generico: true,
          falta: [],
        }),
      ] as never,
      total: 2,
    });
    const { el } = await montar({ ver: 'gastos' }, lista);
    const filas = [...el.querySelectorAll('tbody tr')];
    expect(filas[0].textContent).toContain('Falta categoría y proveedor');
    expect(filas[0].querySelector('td[data-label="Registro"]')?.textContent).toContain('Completar');
    expect(filas[1].textContent).not.toContain('Falta');
    expect(filas[1].textContent).toContain('Transporte');
    expect(filas[1].textContent).toContain('Consumidor final / Otros');
  });

  it('lo que anotó el negocio sale marcado «Registrado por el negocio», sin documento soporte (fase 4)', async () => {
    const delNegocio = gasto(9, {
      origen: 'negocio',
      concepto: 'Recibo de luz',
      tercero: 'Cedenar',
      categoria: 'SERVICIOS_PUBLICOS',
      con_factura_electronica: true,
      registrado_por_negocio: true,
      estado: 'REGISTRADA',
    });
    const lista = datos({
      origenes_disponibles: ['negocio', 'portal'],
      items: [delNegocio, compra(1, { registrado_por_negocio: true })] as never,
      total: 2,
    });
    const { f, el } = await montar({}, lista);
    const filas = [...el.querySelectorAll('tbody tr')];
    expect(filas[0].textContent).toContain('Registrado por el negocio');
    expect(filas[0].textContent).toContain('Servicios públicos');
    expect(filas[1].textContent).toContain('Registrado por el negocio');
    expect(el.textContent).toContain('ya lo anotó el restaurante');
    const c = f.componentInstance as unknown as {
      puedeSoportar(x: unknown): boolean;
      conFacturaElectronica(x: unknown): boolean;
    };
    expect(c.puedeSoportar(delNegocio)).toBe(false);
    expect(c.conFacturaElectronica(delNegocio)).toBe(true);
  });

  it('pinta el medio de cada fila con su palabra', async () => {
    const { el } = await montar({}, datos());
    const pills = [...el.querySelectorAll('tbody tr')].map((tr) =>
      tr.querySelector('td[data-label="Medio de pago"] .ct-pill')?.textContent?.trim(),
    );
    expect(pills).toEqual(['Efectivo', 'Efectivo', 'Sin medio']);
  });

  it('ofrece «Todo · Compras · Gastos» y marca la vista elegida', async () => {
    const { el } = await montar({ ver: 'gastos' }, datos({ tipo: 'gastos' }));
    const grupo = el.querySelector('[aria-label="Qué mostrar"]');
    const textos = [...(grupo?.querySelectorAll('.ui-filtro') ?? [])].map((b) =>
      b.textContent?.trim(),
    );
    expect(textos).toEqual(['Todo', 'Compras', 'Gastos']);
    const activo = grupo?.querySelector('.ui-filtro--on');
    expect(activo?.textContent?.trim()).toBe('Gastos');
    expect(activo?.getAttribute('aria-pressed')).toBe('true');
  });

  it('viendo compras salen los filtros de adjunto y medio; viendo gastos, el origen', async () => {
    const compras = await montar({ ver: 'compras' }, datos({ tipo: 'compras' }));
    const filtros = [
      ...compras.el.querySelectorAll('[aria-label="Filtrar compras"] .ui-filtro'),
    ].map((b) => b.textContent?.trim());
    expect(filtros).toEqual(['Todas', 'Sin adjunto', 'Con adjunto', 'Efectivo', 'Sin medio']);
    expect(compras.el.querySelector('[aria-label="Origen de los gastos"]')).toBeNull();
  });

  it('viendo gastos con más de un origen ofrece Todos · Caja · Portal', async () => {
    const { el } = await montar({ ver: 'gastos' }, datos({ tipo: 'gastos' }));
    const origenes = [...el.querySelectorAll('[aria-label="Origen de los gastos"] .ui-filtro')].map(
      (b) => b.textContent?.trim(),
    );
    expect(origenes).toEqual(['Todos', 'Caja', 'Portal']);
    expect(el.querySelector('[aria-label="Filtrar compras"]')).toBeNull();
  });

  it('la vista y los filtros de la URL se mandan al servidor', async () => {
    const g = await montar({ ver: 'gastos', origen: 'caja' }, datos({ tipo: 'gastos' }));
    expect(g.peticion.request.params.get('tipo')).toBe('gastos');
    expect(g.peticion.request.params.get('origen')).toBe('caja');
    expect(g.peticion.request.params.has('filtro')).toBe(false);
  });

  it('un enlace viejo de Compras (?filtro=sin_adjunto) abre en Compras con ese filtro', async () => {
    TestBed.resetTestingModule();
    const { peticion } = await montar({ filtro: 'sin_adjunto' }, datos({ tipo: 'compras' }));
    expect(peticion.request.params.get('tipo')).toBe('compras');
    expect(peticion.request.params.get('filtro')).toBe('sin_adjunto');
  });

  it('sin parámetros muestra todo', async () => {
    const { peticion } = await montar({}, datos());
    expect(peticion.request.params.get('tipo')).toBe('todo');
    expect(peticion.request.params.has('filtro')).toBe(false);
  });

  it('los totales de «Todo» separan compras, gastos y el total pagado', async () => {
    const { el } = await montar({}, datos());
    const t = el.querySelector('.ct-totales')?.textContent ?? '';
    expect(t).toContain('Total de compras');
    expect(t).toContain('Total de gastos');
    expect(t).toContain('Total pagado');
    expect(t).toMatch(/\$\s?25\.200/);
  });

  it('la tarjeta del art. 771-5 se conserva, con el semáforo y el enlace al detalle', async () => {
    const { el } = await montar({}, datos());
    const tarjeta = el.querySelector('.cp-efectivo');
    expect(tarjeta?.textContent).toContain('Pagos en efectivo · todo 2026 (art. 771-5)');
    expect(tarjeta?.textContent).toContain('Revisar');
    expect(tarjeta?.textContent).toMatch(/Compras\s+\$\s?200\.000/);
    const gastos = tarjeta?.querySelector<HTMLAnchorElement>('a[href*="ver=gastos"]');
    expect(gastos?.getAttribute('href')).toContain('/admin/contador/empresa/41/compras');
    const ver = tarjeta?.querySelector<HTMLAnchorElement>('a.cp-efectivo__ver');
    expect(ver?.getAttribute('href')).toContain('/admin/contador/empresa/41/compras/efectivo');
  });

  it('sin egresos de caja en el backend: no hay filtro «Caja» ni textos de «gastos de caja»', async () => {
    const sinCaja = informe({
      incluye_gastos_caja: false,
      totales: { ...informe().totales, gastos_caja: 0, efectivo_gastos: 0 },
    });
    const { el } = await montar(
      { ver: 'gastos' },
      datos({ tipo: 'gastos', origenes_disponibles: ['portal'], items: [] as never }),
      { efectivo: sinCaja },
    );
    expect(el.querySelector('[aria-label="Origen de los gastos"]')).toBeNull();
    const tarjeta = el.querySelector('.cp-efectivo')?.textContent ?? '';
    expect(tarjeta).toContain('Suma las compras y gastos registrados del año');
    expect(tarjeta).not.toMatch(/gastos de caja/i);
    expect(el.textContent).not.toContain('sale en esta lista');
  });

  it('con gastos en efectivo registrados, el enlace es a «Gastos» sin forzar el origen caja', async () => {
    const { el } = await montar({}, datos({ origenes_disponibles: ['portal'] }));
    const enlace = el.querySelector<HTMLAnchorElement>('.cp-efectivo a[href*="ver=gastos"]');
    expect(enlace?.textContent).toMatch(/Gastos\s+\$/);
    expect(enlace?.getAttribute('href')).not.toContain('origen=caja');
  });

  it('si el informe falla, la lista sigue y la tarjeta no se pinta', async () => {
    const { el } = await montar({}, datos(), { efectivo: null });
    expect(el.querySelector('.cp-efectivo')).toBeNull();
    expect(el.querySelectorAll('tbody tr').length).toBe(3);
  });

  it('un gasto sin tasa de cambio lo dice y no suma un monto inventado', async () => {
    const { el } = await montar(
      { ver: 'gastos' },
      datos({
        tipo: 'gastos',
        items: [
          gasto(9, { origen: 'escalapp', sin_tasa: true, monto: null, moneda: 'USD' }),
        ] as never,
      }),
    );
    expect(el.querySelector('td[data-label="Total"]')?.textContent).toContain('Sin tasa de cambio');
  });

  it('un solo botón «Registrar compra o gasto» abre el diálogo con la pregunta «¿Qué pagó el negocio?»', async () => {
    (HTMLDialogElement.prototype as Record<string, any>)['showModal'] ||= function (
      this: HTMLDialogElement,
    ) {
      this.setAttribute('open', '');
    };
    const { f, el } = await montar({}, datos());
    const botones = [...el.querySelectorAll('.cg__barra .btn--primary')];
    expect(botones.map((b) => b.textContent?.trim())).toEqual(['Registrar compra o gasto']);
    (botones[0] as HTMLElement).click();
    http.expectOne(`${API}/terceros`).flush({ success: true, data: [] });
    f.detectChanges();
    const texto = el.textContent ?? '';
    expect(texto).toContain('¿Qué pagó el negocio?');
    expect(texto).toContain('Algo para vender o preparar');
    expect(texto).toContain('Algo para funcionar');
  });

  it('con gastos «Nómina» y nómina electrónica en el periodo, un aviso discreto (no viendo solo compras)', async () => {
    const alertas = [{ codigo: 'NOMINA_DOBLE_CONTEO', nivel: 'INFO', cantidad: 1, texto: 'x' }];
    let { el } = await montar({}, datos(), { alertas });
    expect(el.querySelector('.cg__nota-nomina')?.textContent).toContain('cuéntalo una sola vez');
    TestBed.resetTestingModule();
    ({ el } = await montar({ ver: 'compras' }, datos(), { alertas }));
    expect(el.querySelector('.cg__nota-nomina')).toBeNull();
    TestBed.resetTestingModule();
    ({ el } = await montar({}, datos()));
    expect(el.querySelector('.cg__nota-nomina')).toBeNull();
  });

  it('quien no puede registrar (solo lectura) no ve el botón', async () => {
    const { el } = await montar({}, datos(), { rol: 'LECTOR' });
    expect(el.textContent).not.toContain('Registrar compra o gasto');
  });

  it('la lista vacía explica para qué sirve cada tipo en palabras llanas', async () => {
    const { el } = await montar({}, datos({ items: [], total: 0 }));
    expect(el.textContent).toContain('Todavía no hay compras ni gastos');
    expect(el.textContent).toContain('Registrar compra o gasto');
  });
});
