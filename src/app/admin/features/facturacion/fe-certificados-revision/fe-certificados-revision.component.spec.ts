import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../environments/environment';
import { SolicitudEnRevision } from '../../../data-access/certificados-nubex.service';
import { FeCertificadosRevisionComponent } from './fe-certificados-revision.component';

const COLA = `${environment.apiUrl}/facturacion/certificados/revision`;
const BASE = `${environment.apiUrl}/negocios/17/facturacion-electronica/certificados/5`;

const solicitud = (extra: Partial<SolicitudEnRevision> = {}): SolicitudEnRevision =>
  ({
    id_solicitud: 5,
    id_negocio: 17,
    referencia: 'ESC-17-x',
    operacion: 'emision',
    id_solicitud_padre: null,
    tipo: 'persona_juridica',
    vigencia_meses: 12,
    es_prueba: true,
    estado: 'en_revision',
    origen: 'DUENO',
    titular_correo: 'dueno@correo.com',
    autorizacion_en: '2026-12-21T10:00:00-05:00',
    autorizacion_ip: '190.1.2.3',
    titular_nombre: null,
    titular_documento: null,
    empresa_nit: null,
    empresa_nombre: null,
    revision_camara: false,
    reemplazo_pendiente: false,
    mensaje_error: null,
    certificado_desde: null,
    certificado_hasta: null,
    instalado_en: null,
    creado_en: '2026-12-21T10:00:00-05:00',
    abierta: true,
    certificado_listo: false,
    puede_instalar: false,
    puede_renovar: false,
    negocio_nombre: 'El Faro',
    negocio_documento: '900123456',
    negocio_razon_social: 'EL FARO SAS',
    creado_por_nombre: 'Jesús',
    documentos: [
      { documento: 'rut', bytes: 120_000, paginas: 2 },
      { documento: 'cedula', bytes: 2_400_000, paginas: 1 },
      { documento: 'camara_comercio', bytes: 300_000, paginas: 4 },
    ],
    revision: {
      aprobado: true,
      bloqueos: [],
      advertencias: [],
      verificaciones: [{ documento: 'rut', codigo: 'NIT_COINCIDE', mensaje: 'El NIT coincide.' }],
    },
    ...extra,
  }) as SolicitudEnRevision;

function montar() {
  TestBed.configureTestingModule({
    imports: [FeCertificadosRevisionComponent],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(FeCertificadosRevisionComponent);
  f.detectChanges();
  const responder = (solicitudes: SolicitudEnRevision[], solo_pruebas = false) => {
    http.expectOne(COLA).flush({ success: true, message: '', data: { solicitudes, solo_pruebas } });
    f.detectChanges();
  };
  const el = f.nativeElement as HTMLElement;
  const boton = (texto: string) =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.trim().startsWith(texto),
    ) as HTMLButtonElement | undefined;
  const clic = (texto: string) => {
    boton(texto)!.click();
    f.detectChanges();
  };
  return { f, el, http, responder, boton, clic };
}

describe('FeCertificadosRevisionComponent (cola de certificados por revisar)', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('sin nada que revisar no pinta nada', () => {
    const { el, responder } = montar();
    responder([]);
    expect(el.querySelector('.fcq')).toBeNull();
    expect(el.textContent?.trim()).toBe('');
  });

  it('pinta el negocio, los documentos y la revisión', () => {
    const { el, responder } = montar();
    responder([solicitud()]);
    expect(el.textContent).toContain('Certificados por revisar');
    expect(el.textContent).toContain('El Faro');
    expect(el.textContent).toContain('EL FARO SAS');
    expect(el.textContent).toContain('190.1.2.3');
    expect(el.querySelectorAll('.fcr__doc').length).toBe(3);
    expect(el.textContent).toContain('2,3 MB');
    expect(el.querySelector('.fcr__hallazgo--ok')?.textContent).toContain('El NIT coincide.');
    // Nunca se pinta un PDF dentro de la página.
    expect(el.querySelector('iframe, embed, object')).toBeNull();
  });

  it('con bloqueos, «Aprobar y enviar» queda deshabilitado y dice por qué', () => {
    const { el, responder, boton } = montar();
    responder([
      solicitud({
        revision: {
          aprobado: false,
          bloqueos: [
            { documento: 'camara_comercio', codigo: 'CAMARA_VIEJA', mensaje: 'Tiene 45 días.' },
          ],
          advertencias: [{ documento: 'rut', codigo: 'X', mensaje: 'Revisa la dirección.' }],
          verificaciones: [],
        },
      }),
    ]);
    expect(boton('Aprobar y enviar')!.disabled).toBe(true);
    expect(el.querySelector('.fcr__hallazgo--bloqueo')?.textContent).toContain('Tiene 45 días.');
    expect(el.querySelector('.fcr__hallazgo--advertencia')).not.toBeNull();
    expect(el.textContent).toContain('No se puede aprobar');
  });

  it('la descarga pide un blob a la URL del documento y lo guarda con un enlace', () => {
    const crear = vi.fn(() => 'blob:x');
    const soltar = vi.fn();
    Object.assign(URL, { createObjectURL: crear, revokeObjectURL: soltar });
    const clicEnlace = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { http, responder, boton } = montar();
    responder([solicitud()]);
    boton('Descargar')!.click();
    const req = http.expectOne(`${BASE}/documentos/rut`);
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    expect(crear).toHaveBeenCalled();
    expect(clicEnlace).toHaveBeenCalled();
    clicEnlace.mockRestore();
  });

  it('aprueba de prueba sin pedir confirmación', () => {
    const { el, http, responder, clic, f } = montar();
    responder([solicitud()]);
    clic('Aprobar y enviar');
    clic('Enviar de prueba');
    const req = http.expectOne(`${BASE}/aprobar`);
    expect(req.request.body).toEqual({ es_prueba: true });
    req.flush({
      success: true,
      message: '',
      data: { solicitud: solicitud({ estado: 'recibida' }) },
    });
    // Sale de la cola y la cola se vuelve a leer.
    http
      .expectOne(COLA)
      .flush({ success: true, message: '', data: { solicitudes: [], solo_pruebas: false } });
    f.detectChanges();
    expect(el.textContent).toContain('salió para la entidad de certificación');
    expect(el.querySelector('.fcq')).toBeNull();
  });

  it('la real pide confirmación propia en la página antes de enviar', () => {
    const { el, http, responder, clic, f } = montar();
    responder([solicitud()]);
    clic('Aprobar y enviar');
    const casilla = el.querySelector('.fcr__check input') as HTMLInputElement;
    casilla.checked = false;
    casilla.dispatchEvent(new Event('change'));
    f.detectChanges();
    clic('Continuar');
    http.expectNone(`${BASE}/aprobar`);
    expect(el.textContent).toContain('se cobra');
    clic('Sí, enviar y cobrar');
    const req = http.expectOne(`${BASE}/aprobar`);
    expect(req.request.body).toEqual({ es_prueba: false });
    req.flush({ success: true, message: '', data: { solicitud: solicitud({ es_prueba: false }) } });
    http
      .expectOne(COLA)
      .flush({ success: true, message: '', data: { solicitudes: [], solo_pruebas: false } });
  });

  it('en modo de pruebas la casilla queda fija y siempre va es_prueba', () => {
    const { el, http, responder, clic } = montar();
    responder([solicitud()], true);
    clic('Aprobar y enviar');
    const casilla = el.querySelector('.fcr__check input') as HTMLInputElement;
    expect(casilla.disabled).toBe(true);
    expect(casilla.checked).toBe(true);
    expect(el.textContent).toContain('modo de pruebas');
    clic('Enviar de prueba');
    expect(http.expectOne(`${BASE}/aprobar`).request.body).toEqual({ es_prueba: true });
  });

  it('un 422 al aprobar muestra el mensaje y los documentos con problema', () => {
    const { el, http, responder, clic, f } = montar();
    responder([solicitud()]);
    clic('Aprobar y enviar');
    clic('Enviar de prueba');
    http.expectOne(`${BASE}/aprobar`).flush(
      {
        success: false,
        message: 'Los documentos ya no pasan la revisión.',
        errors: [
          { documento: 'camara_comercio', codigo: 'CAMARA_VIEJA', mensaje: 'Pasó de 30 días.' },
        ],
      },
      { status: 422, statusText: 'Unprocessable' },
    );
    f.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('ya no pasan la revisión');
    expect(el.textContent).toContain('Pasó de 30 días.');
  });

  it('si el proveedor la rechaza al aprobar, sale de la cola y se dice por qué', () => {
    const { el, http, responder, clic, f, boton } = montar();
    responder([solicitud()]);
    clic('Aprobar y enviar');
    clic('Enviar de prueba');
    http.expectOne(`${BASE}/aprobar`).flush(
      {
        success: false,
        message: 'No se pudieron leer todos los datos de los PDF.',
        code: 'NUBEX_EXTRACTION_INCOMPLETE',
      },
      { status: 422, statusText: 'Unprocessable' },
    );
    f.detectChanges();
    // Ya no está en revisión: la tarjeta sale y la cola se vuelve a leer.
    http
      .expectOne(COLA)
      .flush({ success: true, message: '', data: { solicitudes: [], solo_pruebas: false } });
    f.detectChanges();
    expect(boton('Enviar de prueba')).toBeUndefined();
    const alerta = el.querySelector('[role="alert"]')?.textContent ?? '';
    expect(alerta).toContain(
      'La solicitud de El Faro no salió: No se pudieron leer todos los datos de los PDF.',
    );
    // No es un fallo de la cola: ni «No se pudo leer la cola» ni «Reintentar».
    expect(alerta).not.toContain('No se pudo leer la cola');
    expect(boton('Reintentar')).toBeUndefined();
  });

  it('devolver exige un motivo de 10 a 500 caracteres', () => {
    const { el, http, responder, boton, clic, f } = montar();
    responder([solicitud()]);
    clic('Devolver');
    const area = el.querySelector('textarea') as HTMLTextAreaElement;
    const escribir = (t: string) => {
      area.value = t;
      area.dispatchEvent(new Event('input'));
      f.detectChanges();
    };
    escribir('corto');
    expect(boton('Devolver al negocio')!.disabled).toBe(true);
    expect(el.textContent).toContain('5/500');
    escribir('x'.repeat(501));
    expect(boton('Devolver al negocio')!.disabled).toBe(true);
    escribir('  La Cámara tiene más de 30 días.  ');
    expect(boton('Devolver al negocio')!.disabled).toBe(false);
    clic('Devolver al negocio');
    const req = http.expectOne(`${BASE}/devolver`);
    expect(req.request.body).toEqual({ motivo: 'La Cámara tiene más de 30 días.' });
    req.flush({
      success: true,
      message: '',
      data: { solicitud: solicitud({ estado: 'devuelta' }) },
    });
    http
      .expectOne(COLA)
      .flush({ success: true, message: '', data: { solicitudes: [], solo_pruebas: false } });
  });
});
