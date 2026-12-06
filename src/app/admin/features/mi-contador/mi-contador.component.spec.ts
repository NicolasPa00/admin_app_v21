import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';

import { MiContadorComponent, TEXTO_ACEPTAR } from './mi-contador.component';
import { AuthService } from '../../../auth/data-access/auth.service';
import { User } from '../../../auth/models/auth.models';
import { environment } from '../../../../environments/environment';
import { RegistroContadorComponent } from '../../../auth/features/registro-contador/registro-contador.component';
import { ActivarCuentaComponent } from '../../../auth/features/activar-cuenta/activar-cuenta.component';
import { InvitacionesContadorComponent } from '../contador/mis-empresas/invitaciones/invitaciones.component';

const dueno: User = {
  id_usuario: 2,
  primer_nombre: 'Dueño',
  primer_apellido: 'MPP',
  email: 'd@mpp.co',
  roles_globales: [],
  negocios: [
    {
      id_negocio: 41,
      nombre: 'Mi Pueblo Pastuso',
      roles: [{ id_rol: 2, descripcion: 'ADMINISTRADOR' }],
    },
  ] as User['negocios'],
};

function conUsuario(u: User | null) {
  return { provide: AuthService, useValue: { currentUser: signal(u).asReadonly() } };
}

describe('MiContadorComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        conUsuario(dueno),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('carga los contadores del negocio que administra y separa las solicitudes', () => {
    const f = TestBed.createComponent(MiContadorComponent);
    f.detectChanges();
    http.expectOne(`${environment.apiUrl}/negocios/41/contadores`).flush({
      success: true,
      data: {
        vinculos: [
          {
            id_vinculo: 1,
            modo: 'LIGADO',
            origen: 'MIGRADO',
            estado: 'ACTIVO',
            nombre: 'Contadora 123',
            correo: 'c@x.co',
            num_identificacion: '1',
            tarjeta_profesional: null,
            tp_verificada: false,
            desde: '2026-11-30T10:00:00',
            invitacion_vence_en: null,
            motivo: null,
            emitidos_mes: 3,
          },
          {
            id_vinculo: 2,
            modo: 'PROPIO',
            origen: 'SOLICITUD',
            estado: 'PENDIENTE',
            nombre: 'Otra',
            correo: 'o@x.co',
            num_identificacion: '2',
            tarjeta_profesional: '9-T',
            tp_verificada: false,
            desde: '2026-11-30T11:00:00',
            invitacion_vence_en: null,
            motivo: null,
            emitidos_mes: 0,
          },
        ],
      },
    });
    f.detectChanges();
    const texto = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Mi contador');
    expect(texto).toContain('Contadora 123');
    expect(texto).toContain('Creado por tu negocio');
    expect(texto).not.toContain('Otra'); // está en «Solicitudes»
    // Rediseño 2026-12: «Suspender» vive en «Más acciones» (···) de la tarjeta.
    (f.nativeElement.querySelector('.mc-acciones .es-accion-fila') as HTMLElement).click();
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('#mc-menu')?.textContent).toContain(
      'Suspender',
    );
  });

  it('el texto al aceptar dice lo que puede y lo que no', () => {
    expect(TEXTO_ACEPTAR).toContain('no podrá cobrar');
    expect(TEXTO_ACEPTAR).toContain('Puedes quitarle el acceso');
  });
});

describe('pantallas de la cuenta de contador', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        conUsuario({ ...dueno, negocios: [], cuenta_contador: { modo: 'PROPIO' } }),
      ],
    });
  });

  it('el registro de contador arranca en el paso de datos', () => {
    const f = TestBed.createComponent(RegistroContadorComponent);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).toContain('Crea tu cuenta de contador');
  });

  it('la activación sin token avisa que el enlace está incompleto', () => {
    const f = TestBed.createComponent(ActivarCuentaComponent);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).toContain('El enlace está incompleto');
  });

  it('una cuenta PROPIA ve sus invitaciones y el formulario para pedir acceso por NIT', () => {
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(InvitacionesContadorComponent);
    f.detectChanges();
    http.expectOne(`${environment.apiUrl}/contador/vinculos`).flush({
      success: true,
      data: [
        {
          id_vinculo: 7,
          id_negocio: 41,
          negocio: 'Mi Pueblo Pastuso',
          nit: '900123456',
          origen: 'INVITACION',
          estado: 'INVITADO',
          desde: '2026-11-30T10:00:00',
          invitacion_vence_en: '2026-12-07T10:00:00',
        },
      ],
    });
    f.detectChanges();
    const texto = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Mi Pueblo Pastuso te invita');
    expect(texto).toContain('Pedir acceso a una empresa');
    http.verify();
  });
});
