import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { FeRango } from '../../../models/facturacion.models';
import { DocumentoHabilitacion, FeHabilitacionComponent } from './fe-habilitacion.component';

const rangoNomina: FeRango = {
  id_resolucion: 'r-ni',
  id_rango_proveedor: null,
  tipo_documento: 'NI',
  prefijo: 'NOM',
  numero_resolucion: null,
  rango_desde: 10,
  rango_hasta: 900,
  consecutivo_actual: 12,
  vigencia_hasta: null,
  vencida: false,
  en_uso: true,
};

@Component({
  standalone: true,
  imports: [FeHabilitacionComponent],
  template: `<app-fe-habilitacion [idNegocio]="17" [documento]="doc()" [rangos]="rangos()" />`,
})
class Anfitrion {
  readonly doc = signal<DocumentoHabilitacion>('NOMINA');
  readonly rangos = signal<FeRango[]>([rangoNomina]);
}

describe('FeHabilitacionComponent', () => {
  let http: HttpTestingController;

  function montar(doc: DocumentoHabilitacion = 'NOMINA') {
    TestBed.configureTestingModule({
      imports: [Anfitrion],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.doc.set(doc);
    fixture.detectChanges();
    http
      .expectOne((r) => r.url.endsWith('/habilitacion'))
      .flush({
        success: true,
        data: [
          {
            documento: doc,
            estado: 'EN_PRUEBAS',
            ambiente: 'PRUEBAS',
            software_id: 'sw-1',
            tiene_pin: true,
            test_set_id: null,
            habilitado_en: null,
          },
        ],
      });
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => http.verify());

  it('un solo control de estado: no hay selector de ambiente', () => {
    const { el } = montar();
    expect(el.querySelectorAll('select')).toHaveLength(0);
    expect(el.querySelectorAll('.es-segmentado__opcion')).toHaveLength(4);
    expect(el.textContent).toContain('Id. del set de pruebas');
    expect(el.textContent).not.toContain('TestSetId');
  });

  it('los rangos de la nómina salen con la tarjeta de Numeración', () => {
    const { el } = montar();
    expect(el.querySelectorAll('app-fe-rango')).toHaveLength(1);
    expect(el.textContent).toContain('NOM13');
    expect(el.textContent).toContain('Rango propio · no vence');
  });

  it('la numeración de la nómina nace con el rango en uso, no con NE desde 1', () => {
    const { el, fixture } = montar();
    const boton = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Cambiar la numeración'),
    )!;
    boton.click();
    fixture.detectChanges();
    const campos = Array.from(el.querySelectorAll<HTMLInputElement>('.feh__campos input')).slice(
      -3,
    );
    expect(campos.map((c) => c.value)).toEqual(['NOM', '10', '900']);
  });

  it('activar deja el ambiente en producción y después cambia el estado', () => {
    const { el, fixture } = montar('DS');
    const activo = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.es-segmentado__opcion'),
    ).find((b) => b.textContent?.includes('Activo'))!;
    activo.click();
    fixture.detectChanges();
    const confirmar = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Sí, pasar a producción'),
    )!;
    confirmar.click();
    const put = http.expectOne((r) => r.method === 'PUT' && r.url.endsWith('/habilitacion/DS'));
    expect(put.request.body).toEqual(
      expect.objectContaining({ software_id: 'sw-1', ambiente: 'PRODUCCION' }),
    );
    put.flush({ success: true, data: {} });
    const patch = http.expectOne((r) => r.method === 'PATCH' && r.url.endsWith('/DS/estado'));
    expect(patch.request.body).toEqual({ estado: 'ACTIVO' });
    patch.flush({ success: true, data: {} });
    http.expectOne((r) => r.url.endsWith('/habilitacion')).flush({ success: true, data: [] });
  });
});
