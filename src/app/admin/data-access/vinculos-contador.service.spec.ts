import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { VERSION_ENCARGO, VinculosContadorService } from './vinculos-contador.service';
import { environment } from '../../../environments/environment';
import { esSoloContador, veContador } from '../../auth/models/roles';
import { User } from '../../auth/models/auth.models';
import { errorDeClave } from '../../auth/data-access/registro-contador.service';

const API = environment.apiUrl;

describe('VinculosContadorService (ADR-034 Enmienda 1)', () => {
  let servicio: VinculosContadorService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(VinculosContadorService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lista los contadores del negocio desde data.vinculos', () => {
    let n = -1;
    servicio.listarDelNegocio(41).subscribe((l) => (n = l.length));
    const req = http.expectOne(`${API}/negocios/41/contadores`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: { vinculos: [{ id_vinculo: 1 }, { id_vinculo: 2 }] } });
    expect(n).toBe(2);
  });

  it('aceptar una solicitud manda la contraseña y el encargo', () => {
    servicio.aceptarSolicitud(41, 9, 'Clave123*').subscribe();
    const req = http.expectOne(`${API}/negocios/41/contadores/9/aceptar`);
    expect(req.request.body).toEqual({
      password: 'Clave123*',
      acepta_encargo: true,
      version_encargo: VERSION_ENCARGO,
    });
    req.flush({ success: true });
  });

  it('crear un LIGADO no manda contraseña', () => {
    servicio
      .crearLigado(41, {
        nombres: 'Ana',
        apellidos: 'Paz',
        num_identificacion: '123456',
        email: 'a@b.co',
      })
      .subscribe();
    const req = http.expectOne(`${API}/negocios/41/contadores`);
    expect(req.request.body.password).toBeUndefined();
    expect(req.request.body.version_encargo).toBe(VERSION_ENCARGO);
    req.flush({ success: true });
  });

  it('revocar lleva el motivo; la contadora responde invitaciones y pide acceso por NIT', () => {
    servicio.accion(41, 9, 'revocar', 'Cambiamos de contador').subscribe();
    expect(http.expectOne(`${API}/negocios/41/contadores/9/revocar`).request.body).toEqual({
      motivo: 'Cambiamos de contador',
    });
    servicio.responderInvitacion(5, 'aceptar').subscribe();
    http.expectOne(`${API}/contador/vinculos/5/aceptar`).flush({ success: true });
    servicio.solicitar('900123456').subscribe();
    expect(http.expectOne(`${API}/contador/vinculos/solicitar`).request.body).toEqual({
      nit: '900123456',
    });
  });
});

describe('roles con cuenta de contador', () => {
  const base: User = {
    id_usuario: 1,
    primer_nombre: 'Ana',
    primer_apellido: 'Paz',
    email: 'a@b.co',
    negocios: [],
    roles_globales: [],
  };

  it('una cuenta PROPIA sin negocios es «solo contador» y ve el portal', () => {
    const u = { ...base, cuenta_contador: { modo: 'PROPIO' as const } };
    expect(esSoloContador(u)).toBe(true);
    expect(veContador(u)).toBe(true);
  });

  it('sin cuenta, la regla de siempre: sin negocios no es contador', () => {
    expect(esSoloContador(base)).toBe(false);
    expect(veContador(base)).toBe(false);
  });

  it('el super admin nunca es «solo contador»', () => {
    const u = {
      ...base,
      roles_globales: [{ id_rol: 1, descripcion: 'SUPER ADMINISTRADOR' }],
      cuenta_contador: { modo: 'PROPIO' as const },
    };
    expect(esSoloContador(u)).toBe(false);
  });
});

describe('errorDeClave (mismas reglas que el backend)', () => {
  it('exige 8 caracteres, una mayúscula y un número', () => {
    expect(errorDeClave('corta')).toBe('Mínimo 8 caracteres');
    expect(errorDeClave('sinmayuscula1')).toBe('Al menos una mayúscula');
    expect(errorDeClave('SinNumeros')).toBe('Al menos un número');
    expect(errorDeClave('Buena1234')).toBeNull();
  });
});
