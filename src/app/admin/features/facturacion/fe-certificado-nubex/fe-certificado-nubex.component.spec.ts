import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';

import {
  CertificadosNubexService,
  SolicitudCertificado,
} from '../../../data-access/certificados-nubex.service';
import { FeCertificadoNubexComponent } from './fe-certificado-nubex.component';

const fila = (extra: Partial<SolicitudCertificado> = {}): SolicitudCertificado => ({
  id_solicitud: 5,
  referencia: 'ESCT-17-x',
  operacion: 'emision',
  id_solicitud_padre: null,
  tipo: 'persona_natural',
  vigencia_meses: 12,
  es_prueba: false,
  estado: 'emitida',
  titular_nombre: 'Titular',
  titular_documento: '123',
  empresa_nit: null,
  empresa_nombre: null,
  revision_camara: false,
  reemplazo_pendiente: false,
  mensaje_error: null,
  certificado_desde: '2026-12-21',
  certificado_hasta: '2027-12-21',
  instalado_en: null,
  creado_en: '2026-12-21T10:00:00',
  abierta: false,
  certificado_listo: true,
  puede_instalar: true,
  puede_renovar: true,
  ...extra,
});

const pdf = (nombre: string) => new File(['%PDF-1.4'], nombre, { type: 'application/pdf' });

function montar(
  listado = { solicitudes: [] as SolicitudCertificado[], configurado: true, solo_pruebas: true },
) {
  const api = {
    listar: vi.fn(() => of(listado)),
    solicitar: vi.fn(() => of(fila({ estado: 'recibida', abierta: true }))),
    instalar: vi.fn(() => of(fila({ instalado_en: '2026-12-21' }))),
    sincronizar: vi.fn(() => of(fila())),
    renovar: vi.fn(),
    revocar: vi.fn(),
    reemplazos: vi.fn(() => of([])),
    subirReemplazo: vi.fn(),
  };
  TestBed.configureTestingModule({
    imports: [FeCertificadoNubexComponent],
    providers: [{ provide: CertificadosNubexService, useValue: api }],
  });
  const f = TestBed.createComponent(FeCertificadoNubexComponent);
  f.componentRef.setInput('idNegocio', 17);
  f.detectChanges();
  return { f, c: f.componentInstance, api };
}

describe('FeCertificadoNubexComponent', () => {
  it('sin la autorización del titular no deja enviar', () => {
    const { c } = montar();
    c.rut.set(pdf('rut.pdf'));
    c.cedula.set(pdf('cedula.pdf'));
    expect(c.puedeEnviar()).toBe(false);
    c.autorizacion.set(true);
    expect(c.puedeEnviar()).toBe(true);
  });

  it('una empresa necesita la Cámara de Comercio', () => {
    const { c } = montar();
    c.tipo.set('persona_juridica');
    c.rut.set(pdf('rut.pdf'));
    c.cedula.set(pdf('cedula.pdf'));
    c.autorizacion.set(true);
    expect(c.puedeEnviar()).toBe(false);
    c.camara.set(pdf('camara.pdf'));
    expect(c.puedeEnviar()).toBe(true);
  });

  it('en modo de pruebas siempre manda es_prueba', () => {
    const { c, api } = montar();
    c.esPrueba.set(false);
    c.rut.set(pdf('rut.pdf'));
    c.cedula.set(pdf('cedula.pdf'));
    c.autorizacion.set(true);
    c.enviar();
    expect(api.solicitar).toHaveBeenCalledWith(
      17,
      expect.objectContaining({ es_prueba: true, camara_comercio: null }),
    );
  });

  it('el primer certificado pide Software ID y PIN antes de instalar', () => {
    const { c, api } = montar({ solicitudes: [fila()], configurado: true, solo_pruebas: false });
    c.instalar(fila());
    expect(api.instalar).not.toHaveBeenCalled();
    expect(c.error()).toMatch(/Software ID/);
    c.softwareId.set('sw');
    c.pin.set('123');
    c.instalar(fila());
    expect(api.instalar).toHaveBeenCalledWith(17, 5, { software_id: 'sw', pin: '123' });
  });

  it('si el negocio ya tiene certificado, instala sin pedir el software', () => {
    const { f, c, api } = montar({ solicitudes: [fila()], configurado: true, solo_pruebas: false });
    f.componentRef.setInput('tieneCredenciales', true);
    let avisado = false;
    c.instalado.subscribe(() => (avisado = true));
    c.instalar(fila());
    expect(api.instalar).toHaveBeenCalledWith(17, 5, undefined);
    expect(avisado).toBe(true);
  });

  it('rechaza archivos que no son PDF', () => {
    const { c } = montar();
    const entrada = {
      files: [new File(['x'], 'foto.jpg', { type: 'image/jpeg' })],
      value: 'x',
    } as unknown as HTMLInputElement;
    c.elegirArchivo('rut', { target: entrada } as unknown as Event);
    expect(c.rut()).toBeNull();
    expect(c.error()).toMatch(/Solo PDF/);
  });

  it('muestra el mensaje del servidor cuando Nubex rechaza', () => {
    const { c, api } = montar();
    api.solicitar.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 422,
            error: { message: 'La Cámara de Comercio tiene más de 30 días.' },
          }),
      ),
    );
    c.rut.set(pdf('rut.pdf'));
    c.cedula.set(pdf('cedula.pdf'));
    c.autorizacion.set(true);
    c.enviar();
    expect(c.error()).toMatch(/30 días/);
  });
});
