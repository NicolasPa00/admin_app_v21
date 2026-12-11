import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../environments/environment';
import { SoporteContadorService } from './soporte.service';
import { SoporteEmpresaComponent } from './soporte.component';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { ListaSoporte } from './soporte.models';
import { diasEntre } from './ds-dialogo/ds-dialogo.component';

const API = `${environment.apiUrl}/contador/empresas`;

function lista(cambios: Partial<ListaSoporte> = {}): ListaSoporte {
  return {
    habilitado: true,
    estado: 'EN_PRUEBAS',
    ambiente: 'PRUEBAS',
    periodo: '2026-11',
    documentos: [
      {
        id_documento: '11111111-1111-1111-1111-111111111111',
        tipo: 'DS',
        numero: 'SEDS984000001',
        estado: 'ACEPTADO',
        total: 96000,
        ambiente: 'PRUEBAS',
        emitido_modo: 'LIGADO',
        emitido_por: 'Ana Contadora',
        creado_en: '2026-11-30T15:04:00.000Z',
        concepto_nota: null,
        origen: 'RESTAURANTE:COMPRA',
        referencia: 'R-77',
        id_documento_referencia: null,
        vendedor: 'Doña Rosa',
        vendedor_documento: '1085290123',
        error: null,
      },
      {
        id_documento: '22222222-2222-2222-2222-222222222222',
        tipo: 'NAS',
        numero: 'NAS1',
        estado: 'ACEPTADO',
        total: 32000,
        ambiente: 'PRUEBAS',
        emitido_modo: 'LIGADO',
        emitido_por: 'Ana Contadora',
        creado_en: '2026-11-30T16:00:00.000Z',
        concepto_nota: '1',
        origen: 'RESTAURANTE:COMPRA',
        referencia: 'R-77',
        id_documento_referencia: '11111111-1111-1111-1111-111111111111',
        vendedor: 'Doña Rosa',
        vendedor_documento: '1085290123',
        error: null,
      },
    ],
    ...cambios,
  };
}

describe('SoporteContadorService', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  function servicio() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(SoporteContadorService);
  }

  it('toda escritura lleva la Idempotency-Key del diálogo', () => {
    const s = servicio();
    s.emitirSuelto(
      41,
      {
        id_tercero: 3,
        fecha_operacion: '2026-11-30',
        items: [],
        forma_pago: '1',
        medio_pago: '10',
      },
      'portal-llave-1',
    ).subscribe();
    const suelto = http.expectOne(`${API}/41/soporte`);
    expect(suelto.request.method).toBe('POST');
    expect(suelto.request.headers.get('Idempotency-Key')).toBe('portal-llave-1');
    suelto.flush({ success: true, data: {} });

    s.emitirDesdeCompra(41, 'restaurante', 9, { id_tercero: 3 }, 'portal-llave-2').subscribe();
    const compra = http.expectOne(`${API}/41/compras/restaurante/9/soporte`);
    expect(compra.request.headers.get('Idempotency-Key')).toBe('portal-llave-2');
    compra.flush({ success: true, data: {} });

    s.notaAjuste(
      41,
      'abc',
      { concepto: '2', motivo: 'Anulación por vendedor equivocado' },
      'portal-llave-3',
    ).subscribe();
    const nota = http.expectOne(`${API}/41/soporte/abc/nota-ajuste`);
    expect(nota.request.headers.get('Idempotency-Key')).toBe('portal-llave-3');
    nota.flush({ success: true, data: {} });

    s.actualizarTercero(
      41,
      5,
      {
        residente: true,
        numero_documento: '1',
        tipo_persona: '2',
        nombre: 'x',
        obligado_facturar: false,
        declaracion_texto_version: 'v',
      },
      'portal-llave-4',
    ).subscribe();
    const tercero = http.expectOne(`${API}/41/terceros/5`);
    expect(tercero.request.method).toBe('PUT');
    expect(tercero.request.headers.get('Idempotency-Key')).toBe('portal-llave-4');
    tercero.flush({ success: true, data: {} });
  });

  it('pide los DS de las compras visibles y entiende una respuesta vacía', () => {
    const s = servicio();
    let r: unknown;
    s.dsDeCompras(41, 'restaurante', [1, 2, 3]).subscribe((x) => (r = x));
    const req = http.expectOne((q) => q.url === `${API}/41/compras/restaurante/soporte`);
    expect(req.request.params.get('ids')).toBe('1,2,3');
    req.flush({ success: true, data: null });
    expect(r).toEqual({ habilitado: false, documentos: {} });
  });
});

describe('SoporteEmpresaComponent', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  let refrescar = () => {};

  function montar(datos: ListaSoporte) {
    TestBed.configureTestingModule({
      imports: [SoporteEmpresaComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), FichaEstado],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(FichaEstado).fijar(41, '2026-11');
    const fixture = TestBed.createComponent(SoporteEmpresaComponent);
    refrescar = () => fixture.detectChanges();
    fixture.detectChanges();
    const req = http.expectOne((r) => r.url === `${API}/41/soporte`);
    expect(req.request.params.get('periodo')).toBe('2026-11');
    req.flush({ success: true, message: 'ok', data: datos });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('sin habilitación explica qué falta y no ofrece emitir', () => {
    const el = montar(lista({ habilitado: false, estado: 'APAGADO', documentos: [] }));
    expect(el.textContent).toContain('todavía no está habilitado');
    expect(el.querySelector('.ct-toolbar')).toBeNull();
  });

  it('en pruebas lo avisa, lista DS y notas, y solo el DS aceptado admite nota de ajuste', () => {
    const el = montar(lista());
    expect(el.textContent).toContain('Modo de pruebas');
    const filas = el.querySelectorAll('tbody tr');
    expect(filas.length).toBe(2);
    expect(filas[0].textContent).toContain('SEDS984000001');
    expect(filas[0].textContent).toContain('Ana Contadora');
    expect(filas[0].textContent).toContain('Contador del negocio');
    const botones = (fila: Element) =>
      [...fila.querySelectorAll('.ds__accion button')].map((b) => b.textContent?.trim());
    expect(botones(filas[0])).toContain('Nota de ajuste');
    expect(filas[1].textContent).toContain('Devolución parcial');
    expect(botones(filas[1])).not.toContain('Nota de ajuste');
    // Los dos están aceptados y con número: los dos tienen PDF. Ninguno es suelto: no se clasifican.
    expect(botones(filas[0])).toContain('PDF');
    expect(botones(filas[1])).toContain('PDF');
    expect(botones(filas[0]).some((t) => t === 'Clasificar' || t === 'Cambiar')).toBe(false);
  });

  it('un DS suelto sin clasificar lo avisa y se clasifica como gasto con su categoría', () => {
    const base = lista().documentos[0];
    const el = montar(
      lista({
        documentos: [
          { ...base, origen: 'CONTADOR:SOPORTE', referencia: null, clase: null, categoria: null },
          {
            ...base,
            id_documento: '33333333-3333-3333-3333-333333333333',
            numero: 'SEDS984000002',
            origen: 'CONTADOR:SOPORTE',
            referencia: null,
            clase: 'GASTO',
            categoria: 'ARRIENDO',
          },
        ],
      }),
    );
    expect(el.textContent).toContain('1 documento soporte no dice si es compra o gasto');
    const filas = el.querySelectorAll('tbody tr');
    expect(filas[0].textContent).toContain('Sin clasificar');
    expect(filas[1].textContent).toContain('Gasto · Arriendo');

    const clasificar = [...filas[0].querySelectorAll('.ds__accion button')].find(
      (b) => b.textContent?.trim() === 'Clasificar',
    ) as HTMLButtonElement;
    // jsdom no implementa showModal.
    HTMLDialogElement.prototype.showModal ??= function () {};
    HTMLDialogElement.prototype.close ??= function () {};
    clasificar.click();
    refrescar();
    const dialogo = el.querySelector('dialog[aria-labelledby="dsc-titulo"]') as HTMLElement;
    const selects = () => dialogo.querySelectorAll('select');
    const clase = selects()[0] as HTMLSelectElement;
    clase.value = 'GASTO';
    clase.dispatchEvent(new Event('change'));
    refrescar();
    const categoria = selects()[1] as HTMLSelectElement;
    categoria.value = 'SERVICIOS_PUBLICOS';
    categoria.dispatchEvent(new Event('change'));
    refrescar();
    const guardar = [...dialogo.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Guardar',
    ) as HTMLButtonElement;
    guardar.click();
    const req = http.expectOne(`${API}/41/soporte/${base.id_documento}/clasificacion`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ clase: 'GASTO', categoria: 'SERVICIOS_PUBLICOS' });
    req.flush({ success: true, message: 'ok', data: { id_documento: base.id_documento, clase: 'GASTO', categoria: 'SERVICIOS_PUBLICOS' } });
    // Recarga la lista.
    refrescar();
    http.expectOne((r) => r.url === `${API}/41/soporte`).flush({ success: true, message: 'ok', data: lista() });
  });
});

describe('diasEntre', () => {
  it('cuenta días de calendario sin desfase de zona horaria', () => {
    expect(diasEntre('2026-11-24', '2026-11-30')).toBe(6);
    expect(diasEntre('2026-11-30', '2026-11-30')).toBe(0);
    expect(diasEntre('2026-12-01', '2026-11-30')).toBe(-1);
  });
});
