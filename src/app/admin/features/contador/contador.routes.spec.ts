import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';

import { Observable, firstValueFrom, of } from 'rxjs';

import { AuthService } from '../../../auth/data-access/auth.service';
import { EmpresaEscalappService } from '../../data-access/empresa-escalapp.service';
import { contabilidadDeEscalapp, gastosACompras } from './contador.routes';

describe('contador.routes — la pestaña Gastos se unió a Compras y gastos', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  function redirigir(url: string): string {
    const arbol = TestBed.runInInjectionContext(() =>
      gastosACompras({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );
    return (arbol as UrlTree).toString();
  }

  it('un enlace viejo a gastos abre compras con ver=gastos y conserva el periodo', () => {
    expect(redirigir('/admin/contador/empresa/41/gastos?periodo=2026-11')).toBe(
      '/admin/contador/empresa/41/compras?periodo=2026-11&ver=gastos',
    );
  });

  it('conserva el origen elegido y funciona sin query', () => {
    expect(redirigir('/admin/contador/empresa/41/gastos?origen=caja&periodo=2026-10')).toBe(
      '/admin/contador/empresa/41/compras?origen=caja&periodo=2026-10&ver=gastos',
    );
    expect(redirigir('/admin/contador/empresa/41/gastos')).toBe(
      '/admin/contador/empresa/41/compras?ver=gastos',
    );
  });
});

describe('contador.routes — «Contabilidad» del super admin es la de EscalApp', () => {
  const SUPER = { roles_globales: [{ descripcion: 'SUPER ADMINISTRADOR' }], negocios: [] };
  const DUENO = { roles_globales: [], negocios: [{ roles: [{ descripcion: 'ADMINISTRADOR' }] }] };

  function correr(usuario: unknown, empresa: { id_negocio: number; nombre: string } | null) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: () => usuario } },
        { provide: EmpresaEscalappService, useValue: { empresa: () => of(empresa) } },
      ],
    });
    const ruta = { queryParams: { periodo: '2026-11' } } as unknown as ActivatedRouteSnapshot;
    const res = TestBed.runInInjectionContext(() =>
      contabilidadDeEscalapp(ruta, {} as RouterStateSnapshot),
    );
    return res instanceof Observable ? firstValueFrom(res) : Promise.resolve(res);
  }

  it('el super admin entra directo a la ficha de EscalApp, con el periodo', async () => {
    const res = await correr(SUPER, { id_negocio: 30, nombre: 'EscalApp' });
    expect((res as UrlTree).toString()).toBe('/admin/contador/empresa/30?periodo=2026-11');
  });

  it('sin negocio ESCALAPP, el super admin ve la lista de siempre', async () => {
    expect(await correr(SUPER, null)).toBe(true);
  });

  it('quien no es super admin sigue en «Mis empresas»', async () => {
    expect(await correr(DUENO, { id_negocio: 30, nombre: 'EscalApp' })).toBe(true);
  });
});
