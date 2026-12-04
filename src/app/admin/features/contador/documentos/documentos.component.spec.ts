import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { DocumentosEmpresaComponent } from './documentos.component';
import { FichaEstado } from '../ficha-empresa/ficha-estado';

/** Rango de fechas en Documentos (2026-12-04, pedido de MPP y su contadora). */
describe('DocumentosEmpresaComponent — rango de fechas', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  async function montar(query: Record<string, string>) {
    const params = convertToParamMap(query);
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
    const texto = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('del 01-dic-2026 al 15-dic-2026');
    expect(texto).toContain('Quitar fechas');
  });

  it('con una sola fecha (o al revés) no filtra a medias: sigue el mes y lo avisa', async () => {
    const { f, params } = await montar({ desde: '2026-12-20', hasta: '2026-12-01' });
    expect(params.has('desde')).toBe(false);
    expect(params.has('hasta')).toBe(false);
    expect((f.nativeElement as HTMLElement).textContent).toContain('Elige las dos fechas');
  });

  it('sin fechas, el mes de siempre', async () => {
    const { params } = await montar({});
    expect(params.get('periodo')).toBe('2026-12');
    expect(params.has('desde')).toBe(false);
  });
});
