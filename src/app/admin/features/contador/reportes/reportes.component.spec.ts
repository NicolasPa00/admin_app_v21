import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { GrupoReporte, ReportesContador } from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { ReportesEmpresaComponent } from './reportes.component';

const API = `${environment.apiUrl}/contador/empresas/41/reportes`;

function grupo(cambios: Partial<GrupoReporte> = {}): GrupoReporte {
  return {
    tercero: 'Distribuidora Pan',
    documento: '900777666',
    sin_tercero: false,
    n: 2,
    n_compras: 1,
    n_gastos: 1,
    subtotal: 90000,
    impuesto: 10000,
    total: 100000,
    efectivo: 40000,
    n_efectivo: 1,
    con_fe: 1,
    con_ds: 0,
    sin_soporte: 1,
    ...cambios,
  };
}

function reportes(cambios: Partial<ReportesContador> = {}): ReportesContador {
  return {
    periodo: '2026-11',
    rango: null,
    soportado: true,
    por_tercero: [grupo(), grupo({ tercero: 'Sin proveedor', documento: null, sin_tercero: true })],
    por_categoria: [
      {
        categoria: 'ARRIENDO',
        n: 1,
        subtotal: 300000,
        impuesto: 0,
        total: 300000,
        efectivo: 0,
        sin_soporte: 1,
        porcentaje: 100,
      },
    ],
    compras_por_proveedor: [grupo({ n: 1, n_gastos: 0 })],
    totales: {
      n: 3,
      subtotal: 390000,
      impuesto: 10000,
      total: 400000,
      efectivo: 40000,
      sin_soporte: 2,
      compras: 100000,
      gastos: 300000,
    },
    ...cambios,
  };
}

describe('ReportesEmpresaComponent', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  async function montar(query: Record<string, string>, datos: ReportesContador) {
    const params = convertToParamMap(query);
    TestBed.configureTestingModule({
      imports: [ReportesEmpresaComponent],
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
    // La ficha escribe el rango en FichaEstado a partir de la URL (`?desde=&hasta=`).
    TestBed.inject(FichaEstado).fijar(41, '2026-11', query['desde'] ?? null, query['hasta'] ?? null);
    const f = TestBed.createComponent(ReportesEmpresaComponent);
    f.detectChanges();
    await f.whenStable();
    const req = http.expectOne((r) => r.url === API);
    req.flush({ success: true, data: datos });
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, req };
  }

  it('pide el periodo de la ficha y, si la cabecera tiene un rango, manda el rango', async () => {
    const a = await montar({}, reportes());
    expect(a.req.request.params.get('periodo')).toBe('2026-11');
    expect(a.req.request.params.get('desde')).toBeNull();
    TestBed.resetTestingModule();
    const b = await montar({ desde: '2026-11-01', hasta: '2026-11-15' }, reportes());
    expect(b.req.request.params.get('desde')).toBe('2026-11-01');
    expect(b.req.request.params.get('hasta')).toBe('2026-11-15');
  });

  it('por tercero: pinta la fila, el «Sin proveedor» y el soporte con palabras', async () => {
    const { el } = await montar({}, reportes());
    const texto = el.querySelector('table')?.textContent ?? '';
    expect(texto).toContain('Distribuidora Pan');
    expect(texto).toContain('Sin proveedor');
    expect(texto).toContain('1 con factura electrónica');
    expect(texto).toContain('1 sin soporte');
  });

  it('por categoría: usa el nombre llano y el porcentaje', async () => {
    const { el } = await montar({ ver: 'categoria' }, reportes());
    const texto = el.querySelector('table')?.textContent ?? '';
    expect(texto).toContain('Arriendo');
    expect(texto).toContain('100 %');
  });

  it('compras por proveedor: solo las compras', async () => {
    const { el } = await montar({ ver: 'proveedor' }, reportes());
    expect(el.querySelector('thead')?.textContent).toContain('Proveedor');
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
  });

  it('sin datos dice cuándo aparecen y no pinta la tabla', async () => {
    const { el } = await montar(
      {},
      reportes({ por_tercero: [], por_categoria: [], compras_por_proveedor: [] }),
    );
    expect(el.querySelector('table')).toBeNull();
    expect(el.textContent).toContain('No hay datos para este reporte');
  });
});
