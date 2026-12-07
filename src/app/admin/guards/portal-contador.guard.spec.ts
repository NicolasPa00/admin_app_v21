import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { signal } from '@angular/core';

import {
  miContadorGuard,
  portalContadorGuard,
  RUTA_PORTAL_SIN_PLAN,
} from './portal-contador.guard';
import { AuthService } from '../../auth/data-access/auth.service';
import { User } from '../../auth/models/auth.models';
import { veMiContador, vePortalContador } from '../../auth/models/roles';

const FE = 'portal_contador';

function usuario(rol: string, features: string[] | undefined, extra: Partial<User> = {}): User {
  return {
    id_usuario: 1,
    primer_nombre: 'T',
    primer_apellido: 'U',
    email: 't@t.com',
    roles_globales: [],
    negocios: [{ id_negocio: 5, nombre: 'N', roles: [{ id_rol: 1, descripcion: rol }], features }],
    ...extra,
  } as User;
}

function correr(guard: typeof portalContadorGuard, user: User | null): boolean | UrlTree {
  TestBed.configureTestingModule({
    providers: [{ provide: AuthService, useValue: { currentUser: signal(user) } }],
  });
  return TestBed.runInInjectionContext(() => guard({} as never, {} as never)) as boolean | UrlTree;
}

describe('portal del contador por plan', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('el administrador de un negocio CON la característica ve el portal y «Mi contador»', () => {
    const u = usuario('ADMINISTRADOR', ['asistente_ia', FE]);
    expect(vePortalContador(u)).toBe(true);
    expect(veMiContador(u)).toBe(true);
  });

  it('con el Plan Básico (sin la característica) no ve ninguno de los dos', () => {
    const u = usuario('ADMINISTRADOR', []);
    expect(vePortalContador(u)).toBe(false);
    expect(veMiContador(u)).toBe(false);
  });

  it('una sesión vieja sin `features` se lee como sin portal', () => {
    expect(vePortalContador(usuario('ADMINISTRADOR', undefined))).toBe(false);
  });

  it('el CONTADOR de un negocio con plan ve el portal, pero no «Mi contador»', () => {
    const u = usuario('CONTADOR', [FE]);
    expect(vePortalContador(u)).toBe(true);
    expect(veMiContador(u)).toBe(false);
  });

  it('la cuenta de contador y el super admin lo ven siempre (portada / soporte)', () => {
    const cuenta = usuario('CONTADOR', [], { cuenta_contador: { modo: 'PROPIO' } as never });
    expect(vePortalContador(cuenta)).toBe(true);
    const superAdmin = usuario('X', [], {
      roles_globales: [{ id_rol: 9, descripcion: 'SUPER ADMINISTRADOR' }],
    });
    expect(vePortalContador(superAdmin)).toBe(true);
    expect(veMiContador(superAdmin)).toBe(true);
  });

  it('el guard deja pasar con plan y redirige a la pantalla llana sin plan', () => {
    expect(correr(portalContadorGuard, usuario('ADMINISTRADOR', [FE]))).toBe(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: signal(usuario('ADMINISTRADOR', [])) } },
      ],
    });
    const r = TestBed.runInInjectionContext(() =>
      miContadorGuard({} as never, {} as never),
    ) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(r)).toBe(RUTA_PORTAL_SIN_PLAN);
  });
});
