import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';

import { gastosACompras } from './contador.routes';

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
