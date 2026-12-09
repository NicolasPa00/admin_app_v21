import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../../../environments/environment';
import { InformeEfectivo } from '../../../../models/contador.models';
import { FichaEstado } from '../../ficha-empresa/ficha-estado';
import { ComprasEfectivoComponent } from './efectivo.component';

const API = `${environment.apiUrl}/contador/empresas/41/compras/efectivo`;

function informe(cambios: Partial<InformeEfectivo> = {}): InformeEfectivo {
  return {
    anio: 2026,
    soportado: true,
    uvt: 52374,
    fuente_uvt: 'Res. DIAN',
    totales: {
      compras: 1000000,
      gastos_caja: 0,
      pagado: 1000000,
      efectivo: 450000,
      bancarizado: 550000,
      sin_medio: 0,
      n_sin_medio: 0,
      porcentaje_efectivo: 45,
    },
    limites: {
      porcentaje: { tope_pct: 40, tope: 400000, usado: 450000, proporcion: 1.125 },
      uvt_100000: { tope: 5237400000, usado: 450000, proporcion: 0.0001 },
    },
    pagos_sobre_100_uvt: {
      umbral: 5237400,
      n: 1,
      total: 6000000,
      filas: [
        {
          id: 9,
          fecha: '2026-03-02',
          proveedor: 'Don Carlos',
          identificacion: '900',
          referencia: 'F-9',
          total: 6000000,
        },
      ],
    },
    proveedores: [
      {
        id_proveedor: 1,
        proveedor: 'Don Carlos',
        identificacion: '900',
        total: 6000000,
        efectivo: 6000000,
        n_efectivo: 1,
        mayor_efectivo: 6000000,
        sobre_100_uvt: 1,
      },
    ],
    semaforo: 'ROJO',
    avisos: ['Un pago en efectivo supera 100 UVT.'],
    nota: 'Orientativo: la decisión es de la contadora.',
    ...cambios,
  };
}

describe('ComprasEfectivoComponent', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  async function montar(query: Record<string, string>, datos: InformeEfectivo) {
    const params = convertToParamMap(query);
    TestBed.configureTestingModule({
      imports: [ComprasEfectivoComponent],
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
    const f = TestBed.createComponent(ComprasEfectivoComponent);
    f.detectChanges();
    await f.whenStable();
    const req = http.expectOne((r) => r.url === API);
    req.flush({ success: true, data: datos });
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, req };
  }

  it('pide el año del periodo de la ficha y respeta el de la URL', async () => {
    const a = await montar({}, informe());
    expect(a.req.request.params.get('anio')).toBe('2026');
    TestBed.resetTestingModule();
    const b = await montar({ anio: '2025' }, informe({ anio: 2025 }));
    expect(b.req.request.params.get('anio')).toBe('2025');
  });

  it('pinta el semáforo con palabra, los avisos y la nota', async () => {
    const { el } = await montar({}, informe());
    expect(el.querySelector('.ef__semaforo .ct-pill')?.textContent).toContain('Requiere acción');
    expect(el.querySelector('.ef__avisos')?.textContent).toContain('supera 100 UVT');
    expect(el.textContent).toContain('Orientativo: la decisión es de la contadora.');
    expect(el.querySelector('a.ef__volver')?.getAttribute('href')).toContain(
      '/admin/contador/empresa/41/compras',
    );
  });

  it('la barra no pasa del 100 % de ancho aunque el uso sí, y lo dice con texto', async () => {
    const { el } = await montar({}, informe());
    const rellenos = el.querySelectorAll<HTMLElement>('.ef-barra__relleno');
    expect(rellenos[0].style.width).toBe('100%');
    expect(rellenos[0].className).toContain('ef-barra__relleno--error');
    expect(el.textContent).toContain('112,5 %');
    expect(rellenos[1].className).toContain('ef-barra__relleno--ok');
  });

  it('lista proveedores y pagos sobre 100 UVT', async () => {
    const { el } = await montar({}, informe());
    const tablas = el.querySelectorAll('table');
    expect(tablas.length).toBe(2);
    expect(tablas[0].textContent).toContain('Don Carlos');
    expect(tablas[1].textContent).toContain('F-9');
  });

  it('sin UVT del año no pinta el límite en pesos y lo avisa', async () => {
    const { el } = await montar({}, informe({ uvt: null }));
    expect(el.textContent).toContain('Todavía no hay UVT cargada para 2026');
    expect(el.querySelectorAll('.ef-barra').length).toBe(1);
  });

  it('el botón Excel pide el archivo del año', async () => {
    const { f, el } = await montar({}, informe());
    el.querySelector<HTMLButtonElement>('.ef__acciones button')!.click();
    const req = http.expectOne((r) => r.url === `${API}.xlsx`);
    expect(req.request.params.get('anio')).toBe('2026');
    req.flush(new Blob(['x']), {
      headers: { 'Content-Disposition': 'attachment; filename="pagos-en-efectivo-2026.xlsx"' },
    });
    f.detectChanges();
  });
});
