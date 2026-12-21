import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../environments/environment';
import { CertificadosNubexService } from './certificados-nubex.service';

describe('CertificadosNubexService (revisión de solicitudes)', () => {
  let api: CertificadosNubexService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/negocios/17/facturacion-electronica/certificados`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(CertificadosNubexService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lee la cola de todos los negocios', () => {
    let leida: unknown;
    api.colaRevision().subscribe((r) => (leida = r));
    const req = http.expectOne(`${environment.apiUrl}/facturacion/certificados/revision`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, message: '', data: { solicitudes: [], solo_pruebas: false } });
    expect(leida).toEqual({ solicitudes: [], solo_pruebas: false });
  });

  it('descarga un documento como blob', () => {
    let blob: Blob | undefined;
    api.descargarDocumento(17, 5, 'camara_comercio').subscribe((b) => (blob = b));
    const req = http.expectOne(`${base}/5/documentos/camara_comercio`);
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    expect(blob).toBeInstanceOf(Blob);
  });

  it('aprueba con es_prueba y devuelve con el motivo', () => {
    api.aprobar(17, 5, false).subscribe();
    const a = http.expectOne(`${base}/5/aprobar`);
    expect(a.request.method).toBe('POST');
    expect(a.request.body).toEqual({ es_prueba: false });
    a.flush({ success: true, message: '', data: { solicitud: { id_solicitud: 5 } } });

    api.devolver(17, 5, 'La cámara está vencida').subscribe();
    const d = http.expectOne(`${base}/5/devolver`);
    expect(d.request.body).toEqual({ motivo: 'La cámara está vencida' });
    d.flush({ success: true, message: '', data: { solicitud: { id_solicitud: 5 } } });
  });
});
