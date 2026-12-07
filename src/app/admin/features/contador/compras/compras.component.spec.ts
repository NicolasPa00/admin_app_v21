import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { InformeEfectivo } from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { ComprasEmpresaComponent } from './compras.component';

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
  id,
  fecha: '2026-11-10',
  proveedor: 'Doña Rosa',
  identificacion: '123',
  referencia: `R-${id}`,
  subtotal: 100,
  descuento: 0,
  impuesto_registrado: 0,
  total: 100,
  medio_pago: 'Efectivo',
  adjunto: 'SIN_ADJUNTO',
  adjunto_url: null,
  estado: 'REGISTRADA',
  ...extra,
});

describe('ComprasEmpresaComponent — efectivo (art. 771-5)', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  async function montar(query: Record<string, string>, efectivo: InformeEfectivo | null) {
    const params = convertToParamMap(query);
    TestBed.configureTestingModule({
      imports: [ComprasEmpresaComponent],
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
    TestBed.inject(FichaEstado).fijar(41, '2026-11');
    const f = TestBed.createComponent(ComprasEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    const lista = http.expectOne((r) => r.url === `${API}/compras`);
    lista.flush({
      success: true,
      data: {
        soportado: true,
        items: [
          compra(1, { medio_tipo: 'EFECTIVO' }),
          compra(2, { medio_tipo: 'SIN_MEDIO', medio_pago: null }),
          compra(3, { medio_tipo: 'BANCARIZADO', medio_pago: 'Nequi' }),
        ],
        total: 3,
        totales: {
          subtotal: 300,
          descuento: 0,
          impuesto_registrado: 0,
          total: 300,
          n: 3,
          sin_adjunto: 3,
        },
      },
    });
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
    return { f, el: f.nativeElement as HTMLElement, lista };
  }

  it('pinta el medio de cada compra con su palabra', async () => {
    const { el } = await montar({}, informe());
    const pills = [...el.querySelectorAll('tbody tr')].map((tr) =>
      tr.querySelector('td[data-label="Medio de pago"] .ct-pill')?.textContent?.trim(),
    );
    expect(pills).toEqual(['Efectivo', 'Sin medio', 'Bancarizado']);
  });

  it('ofrece los filtros Efectivo y Sin medio y marca el elegido', async () => {
    const { el } = await montar({ filtro: 'sin_medio' }, informe());
    const textos = [...el.querySelectorAll('.ui-filtro')].map((b) => b.textContent?.trim());
    expect(textos).toEqual(['Todas', 'Sin adjunto', 'Con adjunto', 'Efectivo', 'Sin medio']);
    const activo = el.querySelector('.ui-filtro--on');
    expect(activo?.textContent?.trim()).toBe('Sin medio');
    expect(activo?.getAttribute('aria-pressed')).toBe('true');
  });

  it('el filtro de la URL se manda como `filtro`', async () => {
    const { lista } = await montar({ filtro: 'efectivo' }, informe());
    expect(lista.request.params.get('filtro')).toBe('efectivo');
  });

  it('la tarjeta resume el año con su semáforo y enlaza al detalle', async () => {
    const { el } = await montar({}, informe());
    const tarjeta = el.querySelector('.cp-efectivo');
    expect(tarjeta?.textContent).toContain('Pagos en efectivo · todo 2026 (art. 771-5)');
    expect(tarjeta?.textContent).toContain('no solo el periodo de la lista');
    expect(tarjeta?.textContent).toContain('Revisar');
    expect(tarjeta?.textContent).toMatch(/Compras\s+\$\s?200\.000/);
    expect(tarjeta?.textContent).toMatch(/Gastos de caja\s+\$\s?100\.000/);
    expect(tarjeta?.querySelector('.ct-pill--aviso')).not.toBeNull();
    expect(tarjeta?.querySelector('a[href$="/gastos"]')).not.toBeNull();
    expect(tarjeta?.textContent).toContain('30 %');
    const ver = tarjeta?.querySelector<HTMLAnchorElement>('a.cp-efectivo__ver');
    expect(ver?.textContent).toContain('Ver detalle');
    expect(ver?.getAttribute('href')).toContain('/admin/contador/empresa/41/compras/efectivo');
  });

  it('muestra el motivo (primer aviso) y el pill rojo solo con semáforo ROJO', async () => {
    const { el } = await montar(
      {},
      informe({ semaforo: 'ROJO', avisos: ['Hay 1 compra pagada en efectivo por más de 100 UVT.'] }),
    );
    const tarjeta = el.querySelector('.cp-efectivo');
    expect(tarjeta?.querySelector('.ct-pill--error')?.textContent).toContain('Requiere acción');
    expect(tarjeta?.querySelector('.cp-efectivo__motivo')?.textContent).toContain('más de 100 UVT');
  });

  it('si el informe falla, la lista sigue y la tarjeta no se pinta', async () => {
    const { el } = await montar({}, null);
    expect(el.querySelector('.cp-efectivo')).toBeNull();
    expect(el.querySelectorAll('tbody tr').length).toBe(3);
  });
});
