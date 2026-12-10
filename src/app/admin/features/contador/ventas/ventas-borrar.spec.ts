import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { VentasEmpresaComponent } from './ventas.component';
import { FichaEstado } from '../ficha-empresa/ficha-estado';

/** «Borrar» una venta sin factura electrónica desde «Sin documento» (2026-12-09). */
describe('VentasEmpresaComponent — borrar una venta sin documento', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  beforeAll(() => {
    // jsdom no implementa el <dialog> modal: basta con marcarlo abierto.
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
  });

  const venta = (id: number, extra: Record<string, unknown> = {}) => ({
    id_orden: id,
    numero_orden: `ORD-${id}`,
    tipo_pedido: 'MESA',
    fecha_cierre: '2026-12-02T12:00:00',
    total: 15000,
    propina: 0,
    medios: 'Efectivo',
    cajero: 'Ana',
    documento_estado: null,
    en_proceso: false,
    borrable: true,
    no_borrable: null,
    ...extra,
  });

  const lista = (puedeBorrar: boolean, items: unknown[]) => ({
    data: {
      soportado: true,
      fe_configurada: true,
      puede_borrar: puedeBorrar,
      items,
      pagina: 1,
      por_pagina: 50,
      total: items.length,
      totales: { n: items.length, total: 15000 * items.length, propina: 0 },
    },
  });

  async function montar(puedeBorrar: boolean, items: unknown[]) {
    const params = convertToParamMap({ vista: 'sin_documento' });
    TestBed.configureTestingModule({
      imports: [VentasEmpresaComponent],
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
    const f = TestBed.createComponent(VentasEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    responder(puedeBorrar, items);
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  }

  function responder(puedeBorrar: boolean, items: unknown[]) {
    for (const r of http.match((x) => x.url.endsWith('/empresas/41/ventas'))) {
      r.flush({
        data: {
          soportado: true,
          fe_configurada: true,
          dias: [],
          cierres: [],
          egresos: [],
          medios: [],
          impuesto_estimado: [],
          totales: {},
        },
      });
    }
    for (const r of http.match((x) => x.url.endsWith('/ventas/sin-documento'))) {
      r.flush(lista(puedeBorrar, items));
    }
  }

  const botonesBorrar = (el: HTMLElement) => [
    ...el.querySelectorAll<HTMLButtonElement>('.vt__borrar'),
  ];

  it('sin permiso de escritura no hay columna ni botón', async () => {
    const { el } = await montar(false, [venta(1)]);
    expect(botonesBorrar(el)).toHaveLength(0);
  });

  it('con un documento vivo o pagada con cuenta, el botón sale deshabilitado con el porqué', async () => {
    const { el } = await montar(true, [
      venta(1),
      venta(2, { borrable: false, no_borrable: 'DOCUMENTO', documento_estado: 'RECHAZADO' }),
      venta(3, { borrable: false, no_borrable: 'CUENTA' }),
    ]);
    const [b1, b2, b3] = botonesBorrar(el);
    expect(b1.disabled).toBe(false);
    expect(b2.disabled).toBe(true);
    expect(b2.title).toContain('factura electrónica');
    expect(b3.disabled).toBe(true);
    expect(b3.title).toContain('fiado o tiquetera');
  });

  it('confirma, manda la Idempotency-Key, avisa y recarga la lista', async () => {
    const { f, el } = await montar(true, [venta(7)]);
    botonesBorrar(el)[0].click();
    f.detectChanges();
    const dialogo = el.querySelector('dialog[open]') as HTMLDialogElement;
    expect(dialogo).not.toBeNull();
    expect(dialogo.textContent).toContain('ORD-7');
    expect(dialogo.textContent).toContain('No se puede deshacer');
    const confirmar = [...dialogo.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Borrar definitivamente'),
    )!;
    confirmar.click();

    const req = http.expectOne((x) => x.url.endsWith('/empresas/41/ventas/7/borrar'));
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toMatch(/^portal-/);
    req.flush({
      data: {
        id_orden: 7,
        numero_orden: 'ORD-7',
        total: 15000,
        movimientos_borrados: 1,
        monto_caja: 15000,
      },
    });
    f.detectChanges();
    await f.whenStable();
    // Recarga los totales del periodo y la lista; la venta ya no viene.
    responder(true, []);
    f.detectChanges();
    expect(el.querySelector('dialog[open]')).toBeNull();
    expect(el.textContent).toContain('Todas las ventas de');
    // El aviso se ve aunque la lista haya quedado vacía, y dice lo que salió de la caja.
    const aviso = el.querySelector('.vt__ok')!;
    expect(aviso.textContent).toContain('ORD-7');
    expect(aviso.textContent).toContain('salió de la caja');
  });

  it('sin movimientos en caja no dice que salió de la caja', async () => {
    const { f, el } = await montar(true, [venta(9), venta(10)]);
    botonesBorrar(el)[0].click();
    f.detectChanges();
    [...el.querySelectorAll<HTMLButtonElement>('dialog[open] button')]
      .find((b) => b.textContent?.includes('Borrar definitivamente'))!
      .click();
    http
      .expectOne((x) => x.url.endsWith('/ventas/9/borrar'))
      .flush({
        data: {
          id_orden: 9,
          numero_orden: 'ORD-9',
          total: 15000,
          movimientos_borrados: 0,
          monto_caja: 0,
        },
      });
    f.detectChanges();
    await f.whenStable();
    responder(true, [venta(10)]);
    f.detectChanges();
    const aviso = el.querySelector('.vt__ok')!;
    expect(aviso.textContent).toContain('No tenía movimientos en caja');
    expect(aviso.textContent).not.toContain('salió de la caja');
  });

  it('si ya lo borró otra persona (404), cierra el diálogo, lo dice y recarga', async () => {
    const { f, el } = await montar(true, [venta(11)]);
    botonesBorrar(el)[0].click();
    f.detectChanges();
    [...el.querySelectorAll<HTMLButtonElement>('dialog[open] button')]
      .find((b) => b.textContent?.includes('Borrar definitivamente'))!
      .click();
    http
      .expectOne((x) => x.url.endsWith('/ventas/11/borrar'))
      .flush(
        { success: false, message: 'Pedido no encontrado.' },
        { status: 404, statusText: 'Not Found' },
      );
    f.detectChanges();
    await f.whenStable();
    responder(true, []);
    f.detectChanges();
    expect(el.querySelector('dialog[open]')).toBeNull();
    expect(el.querySelector('.vt__ok')?.textContent).toContain('ya no existía');
  });

  it('si el servidor se niega, el diálogo muestra el mensaje y no se cierra', async () => {
    const { f, el } = await montar(true, [venta(8)]);
    botonesBorrar(el)[0].click();
    f.detectChanges();
    const dialogo = el.querySelector('dialog[open]') as HTMLDialogElement;
    [...dialogo.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Borrar definitivamente'))!
      .click();
    http
      .expectOne((x) => x.url.endsWith('/ventas/8/borrar'))
      .flush(
        { success: false, message: 'Este pedido se pagó con fiado o tiquetera.' },
        { status: 409, statusText: 'Conflict' },
      );
    f.detectChanges();
    expect(el.querySelector('dialog[open]')).not.toBeNull();
    expect(dialogo.textContent).toContain('fiado o tiquetera');
  });

  const casillas = (el: HTMLElement) => [
    ...el.querySelectorAll<HTMLInputElement>('tbody .vt__marca input[type="checkbox"]'),
  ];
  const todas = (el: HTMLElement) =>
    el.querySelector<HTMLInputElement>('thead .vt__marca input[type="checkbox"]')!;

  it('«seleccionar todos» marca solo los que se pueden borrar, y la barra suma el total', async () => {
    const { f, el } = await montar(true, [
      venta(21),
      venta(22, { borrable: false, no_borrable: 'CUENTA' }),
      venta(23),
    ]);
    expect(el.querySelector('.vt__seleccion')).toBeNull();
    todas(el).click();
    f.detectChanges();
    const [c1, c2, c3] = casillas(el);
    expect(c1.checked).toBe(true);
    expect(c2.checked).toBe(false);
    expect(c2.disabled).toBe(true);
    expect(c3.checked).toBe(true);
    expect(todas(el).checked).toBe(true);
    const barra = el.querySelector('.vt__seleccion')!;
    expect(barra.textContent).toContain('2');
    expect(barra.textContent).toContain('30.000');
    // Desmarcar uno deja la casilla de todos a medias; volver a pulsarla marca todos de nuevo.
    c1.click();
    f.detectChanges();
    expect(todas(el).indeterminate).toBe(true);
    todas(el).click();
    f.detectChanges();
    todas(el).click();
    f.detectChanges();
    expect(el.querySelector('.vt__seleccion')).toBeNull();
  });

  it('«Borrar seleccionados» manda los ids en UNA petición y dice cuáles no se pudieron', async () => {
    const { f, el } = await montar(true, [venta(31), venta(32), venta(33)]);
    todas(el).click();
    f.detectChanges();
    el.querySelector<HTMLButtonElement>('.vt__borrar-varios')!.click();
    f.detectChanges();
    const dialogo = el.querySelector('dialog[open]') as HTMLDialogElement;
    expect(dialogo.textContent).toContain('3 pedidos');
    [...dialogo.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Borrar 3 definitivamente'))!
      .click();
    const req = http.expectOne((x) => x.url.endsWith('/empresas/41/ventas/borrar'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ ids: [31, 32, 33] });
    expect(req.request.headers.get('Idempotency-Key')).toMatch(/^portal-/);
    req.flush({
      data: {
        borrados: [
          {
            id_orden: 31,
            numero_orden: 'ORD-31',
            total: 15000,
            movimientos_borrados: 1,
            monto_caja: 15000,
          },
          {
            id_orden: 32,
            numero_orden: 'ORD-32',
            total: 15000,
            movimientos_borrados: 1,
            monto_caja: 15000,
          },
        ],
        fallidos: [{ id_orden: 33, code: 'PEDIDO_ULTIMO_NUMERO', mensaje: 'Es el último número.' }],
        total: 30000,
        monto_caja: 30000,
      },
    });
    f.detectChanges();
    await f.whenStable();
    responder(true, [venta(33)]);
    f.detectChanges();
    expect(el.querySelector('dialog[open]')).toBeNull();
    const aviso = el.querySelector('.vt__ok')!;
    expect(aviso.classList).toContain('vt__ok--aviso');
    expect(aviso.textContent).toContain('Se borraron definitivamente 2 pedidos');
    expect(aviso.textContent).toContain('ORD-33: Es el último número.');
    // La recarga limpia la selección.
    expect(el.querySelector('.vt__seleccion')).toBeNull();
  });
});
