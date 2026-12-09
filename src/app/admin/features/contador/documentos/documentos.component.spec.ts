import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { DocumentosEmpresaComponent } from './documentos.component';
import { FichaEstado } from '../ficha-empresa/ficha-estado';

/**
 * Rango de fechas en Documentos (2026-12-04, pedido de MPP y su contadora). Desde 2026-12-09 el control
 * vive en la cabecera de la ficha y llega por `FichaEstado`.
 */
describe('DocumentosEmpresaComponent — rango de fechas', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  async function montar(query: Record<string, string>) {
    const params = convertToParamMap({});
    TestBed.configureTestingModule({
      imports: [DocumentosEmpresaComponent],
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
    TestBed.inject(FichaEstado).fijar(
      41,
      '2026-12',
      query['desde'] ?? null,
      query['hasta'] ?? null,
    );
    const f = TestBed.createComponent(DocumentosEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    // Lo que no es la lista (estado de la emisión, alertas) se contesta vacío.
    for (const r of http.match((req) => !req.url.endsWith('/documentos'))) r.flush({ data: null });
    const lista = http.expectOne((req) => req.url.endsWith('/empresas/41/documentos'));
    lista.flush({
      success: true,
      data: { configurada: true, items: [], total: 0, conteo_por_estado: {} },
    });
    f.detectChanges();
    for (const r of http.match(() => true)) r.flush({ data: null });
    return { f, params: lista.request.params };
  }

  it('con las dos fechas pide ese rango al servidor y lo dice', async () => {
    const { f, params } = await montar({ desde: '2026-12-01', hasta: '2026-12-15' });
    expect(params.get('desde')).toBe('2026-12-01');
    expect(params.get('hasta')).toBe('2026-12-15');
    expect(params.get('periodo')).toBe('2026-12');
    // El título vacío nombra el rango, no el mes.
    expect((f.nativeElement as HTMLElement).textContent).toContain(
      'el rango del 01-dic-2026 al 15-dic-2026',
    );
  });

  it('con las fechas al revés no filtra a medias: sigue el mes', async () => {
    const { params } = await montar({ desde: '2026-12-20', hasta: '2026-12-01' });
    expect(params.has('desde')).toBe(false);
    expect(params.has('hasta')).toBe(false);
  });

  it('sin fechas, el mes de siempre', async () => {
    const { params } = await montar({});
    expect(params.get('periodo')).toBe('2026-12');
    expect(params.has('desde')).toBe(false);
  });
});

/** Factura anulada por nota, cobros de $0 descartables y botón «Facturar una venta» (2026-12-07). */
describe('DocumentosEmpresaComponent — notas, descartar y facturar una venta', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  const doc = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    tipo: 'FV',
    numero: `FE-${id}`,
    cufe: null,
    fecha: '2026-12-02T10:00:00',
    fecha_validacion: null,
    comprador: { nombre: 'Cliente', documento: '900' },
    subtotal: 100,
    impuestos: 0,
    total: 100,
    estado: 'ACEPTADO',
    ambiente: 'PRODUCCION',
    ultimo_error: null,
    ...extra,
  });

  async function montar(items: unknown[]) {
    const params = convertToParamMap({});
    TestBed.configureTestingModule({
      imports: [DocumentosEmpresaComponent],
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
    TestBed.inject(FichaEstado).fijar(41, '2026-12');
    const f = TestBed.createComponent(DocumentosEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    http
      .expectOne((r) => r.url.endsWith('/emision/estado'))
      .flush({
        success: true,
        data: {
          puede_emitir: true,
          activo: true,
          tipos: { FV: { habilitado: true }, NC: { habilitado: true }, ND: { habilitado: true } },
        },
      });
    http
      .expectOne((r) => r.url.endsWith('/empresas/41/documentos'))
      .flush({
        success: true,
        data: { configurada: true, items, total: items.length, conteo_por_estado: {} },
      });
    f.detectChanges();
    await f.whenStable();
    for (const r of http.match(() => true)) r.flush({ success: true, data: [] });
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  }

  it('el botón dice «Facturar una venta» y la ayuda manda a Compras y gastos', async () => {
    const { el } = await montar([]);
    expect(el.querySelector('.dc__nueva')?.textContent).toContain('Facturar una venta');
    expect(el.textContent).not.toContain('Nueva factura');
    const ayuda = el.querySelector('.dc__ayuda-venta');
    expect(ayuda?.textContent).toContain('cobrarle a un cliente');
    expect(ayuda?.querySelector('a')?.getAttribute('href')).toContain(
      '/admin/contador/empresa/41/compras',
    );
  });

  it('una factura anulada con nota crédito total dice con cuál; una parcial, por cuánto', async () => {
    const { el } = await montar([
      doc('a', { nota_anulacion: { numero: 'NC1' }, anulada_con_nota: true }),
      doc('b', { notas_parciales: { n: 1, total: 15000, ultimo_numero: 'NC2' } }),
    ]);
    const filas = [...el.querySelectorAll('tbody tr')];
    const estado = (i: number) => filas[i].querySelector('td[data-label="Estado"]')?.textContent;
    expect(estado(0)).toContain('Anulada con nota crédito NC1');
    expect(estado(0)).not.toContain('Aceptado');
    expect(estado(1)).toContain('Aceptado');
    expect(estado(1)).toMatch(/Con nota crédito NC2 \(\$\s?15\.000\)/);
  });

  it('un cobro de $0 descartable trae «Descartar» y no «Reintentar»; uno normal con error, al revés', async () => {
    const { el } = await montar([
      doc('c', { estado: 'ERROR', numero: null, total: 0, descartable: true, ultimo_error: 'x' }),
      doc('d', { estado: 'ERROR', total: 9000, descartable: false, ultimo_error: 'y' }),
    ]);
    const botones = (i: number) =>
      [
        ...el
          .querySelectorAll('tbody tr:not(.dc__motivo)')
          [i].querySelectorAll('.dc__botones button'),
      ].map((b) => b.textContent?.trim());
    expect(botones(0).join('|')).toContain('Descartar');
    expect(botones(0).join('|')).not.toContain('Reintentar');
    expect(botones(1).join('|')).toContain('Reintentar');
    expect(botones(1).join('|')).not.toContain('Descartar');
  });

  it('Descartar pide confirmación con el texto de que nunca llegó a la DIAN y llama al endpoint', async () => {
    (HTMLDialogElement.prototype as Record<string, any>)['showModal'] ||= function (
      this: HTMLDialogElement,
    ) {
      this.setAttribute('open', '');
    };
    (HTMLDialogElement.prototype as Record<string, any>)['close'] ||= function (
      this: HTMLDialogElement,
    ) {
      this.removeAttribute('open');
    };
    const { f, el } = await montar([
      doc('c', { estado: 'ERROR', numero: null, total: 0, descartable: true }),
    ]);
    const descartar = [...el.querySelectorAll('.dc__botones button')].find((b) =>
      b.textContent?.includes('Descartar'),
    ) as HTMLElement;
    descartar.click();
    f.detectChanges();
    expect(el.textContent).toContain('Este documento nunca llegó a la DIAN: era un cobro de $0.');
    expect(el.textContent).toContain('Descartarlo lo saca de Errores; no se borra.');
    const confirmar = [...el.querySelectorAll('dialog .em-pie .btn--primary')].find((b) =>
      b.textContent?.includes('Descartar'),
    ) as HTMLElement;
    confirmar.click();
    const req = http.expectOne((r) => r.url.endsWith('/documentos/c/descartar'));
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toMatch(/^portal-/);
    req.flush({ success: true, data: { id_documento: 'c', estado: 'ANULADO' } });
    f.detectChanges();
    // Tras descartar, la lista se vuelve a pedir.
    http
      .expectOne((r) => r.url.endsWith('/empresas/41/documentos'))
      .flush({
        success: true,
        data: { configurada: true, items: [], total: 0, conteo_por_estado: {} },
      });
    for (const r of http.match(() => true)) r.flush({ success: true, data: [] });
  });
});
