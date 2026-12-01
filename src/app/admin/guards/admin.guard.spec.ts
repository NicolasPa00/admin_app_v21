import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed }    from '@angular/core/testing';
import { Router }     from '@angular/router';
import { signal }     from '@angular/core';

import { adminGuard, esSoloContador, veContador, veWhatsapp } from './admin.guard';
import { AuthService } from '../../auth/data-access/auth.service';
import { User }       from '../../auth/models/auth.models';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildUser(overrides: Partial<User> = {}): User {
  return {
    id_usuario:      1,
    primer_nombre:   'Test',
    primer_apellido: 'User',
    email:           'test@test.com',
    negocios:        [],
    roles_globales:  [],
    ...overrides,
  };
}

function runGuard(
  authServiceMock: Partial<AuthService>,
  allowedRoles: string[] = [],
): boolean | unknown {
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthService, useValue: authServiceMock },
      { provide: Router, useValue: { navigate: vi.fn() } },
    ],
  });

  return TestBed.runInInjectionContext(() =>
    adminGuard(allowedRoles)({} as never, {} as never),
  );
}

// ---------------------------------------------------------------------------
// Specs
// ---------------------------------------------------------------------------

describe('adminGuard', () => {
  let routerSpy: { navigate: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    TestBed.configureTestingModule({});
    routerSpy = { navigate: vi.fn() };
  });

  // --- No autenticado ---

  it('should redirect to /login when not authenticated', () => {
    const mock: Partial<AuthService> = {
      isAuthenticated: signal(false) as never,
      currentUser:     signal(null)  as never,
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: mock },
        { provide: Router, useValue: routerSpy },
      ],
    });

    const result = TestBed.runInInjectionContext(() =>
      adminGuard()({} as never, {} as never),
    );

    expect(result).toBe(false);
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/login']);
  });

  // --- Super Administrador ---

  it('should allow SUPER ADMINISTRADOR unconditionally', () => {
    const user = buildUser({
      roles_globales: [{ id_rol: 1, descripcion: 'SUPER ADMINISTRADOR' }],
    });

    const mock: Partial<AuthService> = {
      isAuthenticated: signal(true) as never,
      currentUser:     signal(user) as never,
      pasoObligatorio: () => null,
      inicioDelPanel:  () => '/admin/dashboard',
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: mock },
        { provide: Router, useValue: routerSpy },
      ],
    });

    const result = TestBed.runInInjectionContext(() =>
      adminGuard()({} as never, {} as never),
    );

    expect(result).toBe(true);
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  // --- Rol permitido en negocio ---

  it('should allow user whose negocio role is in allowedRoles', () => {
    const user = buildUser({
      negocios: [
        {
          id_negocio: 1,
          nombre: 'Mi Restaurante',
          roles: [{ id_rol: 2, descripcion: 'ADMINISTRADOR RESTAURANTE' }],
        },
      ],
    });

    const mock: Partial<AuthService> = {
      isAuthenticated: signal(true) as never,
      currentUser:     signal(user) as never,
      pasoObligatorio: () => null,
      inicioDelPanel:  () => '/admin/dashboard',
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: mock },
        { provide: Router, useValue: routerSpy },
      ],
    });

    const result = TestBed.runInInjectionContext(() =>
      adminGuard(['ADMINISTRADOR RESTAURANTE'])({} as never, {} as never),
    );

    expect(result).toBe(true);
  });

  // --- Sin rol adecuado ---

  it('should block user without matching role', () => {
    const user = buildUser({
      negocios: [
        {
          id_negocio: 1,
          nombre: 'Mi Barbería',
          roles: [{ id_rol: 6, descripcion: 'ADMINISTRADOR BARBERIA' }],
        },
      ],
    });

    const mock: Partial<AuthService> = {
      isAuthenticated: signal(true) as never,
      currentUser:     signal(user) as never,
      pasoObligatorio: () => null,
      inicioDelPanel:  () => '/admin/dashboard',
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: mock },
        { provide: Router, useValue: routerSpy },
      ],
    });

    const result = TestBed.runInInjectionContext(() =>
      adminGuard(['ADMINISTRADOR RESTAURANTE'])({} as never, {} as never),
    );

    expect(result).toBe(false);
    // Con sesión pero sin permiso: al Inicio, no al login.
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/admin/dashboard']);
  });

  it('should keep a CAJERO out of the owner-only screens (WhatsApp, Facturación, Mis pagos)', () => {
    const user = buildUser({
      negocios: [{ id_negocio: 1, nombre: 'Mi Restaurante', roles: [{ id_rol: 3, descripcion: 'CAJERO' }] }],
    });
    const mock: Partial<AuthService> = {
      isAuthenticated: signal(true) as never,
      currentUser:     signal(user) as never,
      pasoObligatorio: () => null,
      inicioDelPanel:  () => '/admin/dashboard',
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: mock },
        { provide: Router, useValue: routerSpy },
      ],
    });

    const result = TestBed.runInInjectionContext(() =>
      adminGuard(['ADMINISTRADOR'])({} as never, {} as never),
    );

    expect(result).toBe(false);
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/admin/dashboard']);
  });

  it('should let an ADMINISTRADOR into the owner-only screens, ignoring case and spaces', () => {
    const user = buildUser({
      negocios: [{ id_negocio: 1, nombre: 'Mi Restaurante', roles: [{ id_rol: 2, descripcion: ' Administrador ' }] }],
    });
    const mock: Partial<AuthService> = {
      isAuthenticated: signal(true) as never,
      currentUser:     signal(user) as never,
      pasoObligatorio: () => null,
      inicioDelPanel:  () => '/admin/dashboard',
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: mock },
        { provide: Router, useValue: routerSpy },
      ],
    });

    const result = TestBed.runInInjectionContext(() =>
      adminGuard(['ADMINISTRADOR'])({} as never, {} as never),
    );

    expect(result).toBe(true);
  });
});

/**
 * `veWhatsapp` (reescrito el 2026-10-08).
 *
 * La Bandeja se mudó a `negocio_app`; aquí la vista queda como seguimiento interno. Lo que
 * estos casos fijan es justamente lo que cambió: el dueño y el cajero, que ANTES entraban, ya
 * no. Si alguien los vuelve a dejar pasar, el inquilino acaba con dos puertas a lo mismo y una
 * de ellas en la consola SaaS.
 */
describe('veWhatsapp (2026-10-08: solo super admin)', () => {
  const conRol = (rol: string, features?: string[]) =>
    buildUser({ negocios: [{ id_negocio: 6, nombre: 'Zona', roles: [{ id_rol: 1, descripcion: rol }], features }] });
  const superAdmin = () =>
    buildUser({ roles_globales: [{ id_rol: 99, descripcion: 'SUPER ADMINISTRADOR' }] });

  it('el super administrador, sí', () => expect(veWhatsapp(superAdmin())).toBe(true));
  it('el administrador del negocio, ya NO (lo tiene en negocio_app)', () =>
    expect(veWhatsapp(conRol('ADMINISTRADOR', ['asistente_ia']))).toBe(false));
  it('el cajero con el plan, ya NO', () =>
    expect(veWhatsapp(conRol('CAJERO', ['asistente_ia']))).toBe(false));
  it('el mesero, nunca', () => expect(veWhatsapp(conRol('MESERO', ['asistente_ia']))).toBe(false));
  it('sin sesión, no', () => expect(veWhatsapp(null)).toBe(false));
});

// ---------------------------------------------------------------------------
// Portal del contador (2026-11-30)
// ---------------------------------------------------------------------------

const conRoles = (...porNegocio: string[][]) =>
  buildUser({
    negocios: porNegocio.map((roles, i) => ({
      id_negocio: 40 + i,
      nombre: `Negocio ${i}`,
      roles: roles.map((descripcion, j) => ({ id_rol: j + 1, descripcion })),
    })),
  });
const superAdmin = () =>
  buildUser({ roles_globales: [{ id_rol: 99, descripcion: 'SUPER ADMINISTRADOR' }] });

describe('veContador', () => {
  it('el CONTADOR de un negocio, sí', () => expect(veContador(conRoles(['CONTADOR']))).toBe(true));
  it('el ADMINISTRADOR (el dueño ve lo que ve su contador), sí', () =>
    expect(veContador(conRoles([' administrador ']))).toBe(true));
  it('el super admin (soporte), sí', () => expect(veContador(superAdmin())).toBe(true));
  it('un CAJERO, no', () => expect(veContador(conRoles(['CAJERO']))).toBe(false));
  it('sin sesión, no', () => expect(veContador(null)).toBe(false));
});

describe('esSoloContador', () => {
  it('CONTADOR en uno o varios negocios', () => {
    expect(esSoloContador(conRoles(['CONTADOR']))).toBe(true);
    expect(esSoloContador(conRoles(['CONTADOR'], ['contador']))).toBe(true);
  });
  it('un negocio sin roles no cuenta como otro rol', () =>
    expect(esSoloContador(conRoles(['CONTADOR'], []))).toBe(true));
  it('CONTADOR + otro rol en cualquier negocio, no', () => {
    expect(esSoloContador(conRoles(['CONTADOR', 'ADMINISTRADOR']))).toBe(false);
    expect(esSoloContador(conRoles(['CONTADOR'], ['CAJERO']))).toBe(false);
  });
  it('el super admin, no', () => expect(esSoloContador(superAdmin())).toBe(false));
  it('un rol global que no es super admin no cuenta (mismo criterio que el backend)', () => {
    const u = conRoles(['CONTADOR']);
    u.roles_globales = [{ id_rol: 7, descripcion: 'SOPORTE' }];
    expect(esSoloContador(u)).toBe(true);
  });
  it('super admin por rol global aunque sea CONTADOR en un negocio, no', () => {
    const u = conRoles(['CONTADOR']);
    u.roles_globales = [{ id_rol: 99, descripcion: 'SUPER ADMINISTRADOR' }];
    expect(esSoloContador(u)).toBe(false);
  });
  it('sin roles o sin sesión, no', () => {
    expect(esSoloContador(conRoles([]))).toBe(false);
    expect(esSoloContador(null)).toBe(false);
  });
});

/**
 * Sin bucle: el guard solo redirige por el PASO OBLIGATORIO (contraseña, Términos). Antes
 * comparaba `destinoTrasEntrar()` con '/admin/dashboard'; con una portada que depende del rol,
 * quien solo es contador habría rebotado a `/admin/contador` desde cualquier ruta, también desde
 * `/admin/contador` misma.
 */
describe('adminGuard con quien solo es contador (sin bucle)', () => {
  function correr(
    user: ReturnType<typeof buildUser>,
    roles: string[],
    paso: string | null = null,
  ): { result: unknown; navigate: ReturnType<typeof vi.fn> } {
    const navigate = vi.fn();
    const mock: Partial<AuthService> = {
      isAuthenticated: signal(true) as never,
      currentUser: signal(user) as never,
      pasoObligatorio: () => paso,
      inicioDelPanel: () => (esSoloContador(user) ? '/admin/contador' : '/admin/dashboard'),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: mock },
        { provide: Router, useValue: { navigate } },
      ],
    });
    const result = TestBed.runInInjectionContext(() =>
      adminGuard(roles)({} as never, {} as never),
    );
    return { result, navigate };
  }

  const contadora = () => conRoles(['CONTADOR']);

  it('entra a /admin/contador sin ninguna redirección', () => {
    const { result, navigate } = correr(contadora(), ['ADMINISTRADOR', 'CONTADOR']);
    expect(result).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('entra a /admin/facturacion sin ninguna redirección', () => {
    const { result, navigate } = correr(contadora(), ['ADMINISTRADOR', 'CONTADOR']);
    expect(result).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('una pantalla que no es suya la manda UNA vez a su portada, que sí le abre', () => {
    const negada = correr(contadora(), ['ADMINISTRADOR']);
    expect(negada.result).toBe(false);
    expect(negada.navigate).toHaveBeenCalledTimes(1);
    expect(negada.navigate).toHaveBeenCalledWith(['/admin/contador']);

    // La portada a la que la mandó la deja pasar: la cadena termina ahí.
    const portada = correr(contadora(), ['ADMINISTRADOR', 'CONTADOR']);
    expect(portada.result).toBe(true);
    expect(portada.navigate).not.toHaveBeenCalled();
  });

  it('con debe_cambiar_password va primero a cambiarla', () => {
    const { result, navigate } = correr(
      contadora(),
      ['ADMINISTRADOR', 'CONTADOR'],
      '/auth/cambiar-password',
    );
    expect(result).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/auth/cambiar-password']);
  });
});
