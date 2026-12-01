import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';

import { AdminLayoutComponent } from './admin-layout.component';
import { AuthService } from '../../auth/data-access/auth.service';
import { User } from '../../auth/models/auth.models';

function usuario(rolesPorNegocio: string[][], globales: string[] = []): User {
  return {
    id_usuario: 9,
    primer_nombre: 'Ana',
    primer_apellido: 'Ruiz',
    email: 'ana@example.com',
    roles_globales: globales.map((descripcion, i) => ({ id_rol: 100 + i, descripcion })),
    negocios: rolesPorNegocio.map((roles, i) => ({
      id_negocio: 41 + i,
      nombre: `Negocio ${i}`,
      roles: roles.map((descripcion, j) => ({ id_rol: j + 1, descripcion })),
    })),
  };
}

async function montar(user: User) {
  const auth: Partial<AuthService> = {
    currentUser: signal(user) as never,
    isImpersonating: signal(false) as never,
    negocioEnGracia: signal(null) as never,
    diasGraciaPlan: signal(null) as never,
    getAccessToken: () => 'tok',
  };
  await TestBed.configureTestingModule({
    imports: [AdminLayoutComponent],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: AuthService, useValue: auth },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(AdminLayoutComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const etiquetas = [...el.querySelectorAll('.adm__nav .adm__nav-label')].map((n) =>
    n.textContent?.trim(),
  );
  return { el, etiquetas, http: TestBed.inject(HttpTestingController) };
}

describe('AdminLayoutComponent — menú del Portal del contador', () => {
  it('quien solo es contador ve 3 ítems: Mis empresas, Facturación y Configuración', async () => {
    const { etiquetas, el, http } = await montar(usuario([['CONTADOR'], ['CONTADOR']]));
    expect(etiquetas).toEqual(['Mis empresas', 'Facturación', 'Configuración']);
    // Sin campana: sus avisos (chats que esperan respuesta) no son para el contador y el
    // backend no le deja leerlos. Tampoco sale ninguna petición a /mis-notificaciones.
    expect(el.querySelector('app-notificaciones-bell')).toBeNull();
    http.expectNone((r) => r.url.includes('mis-notificaciones'));
  });

  it('el dueño ve la entrada «Portal del contador» además de su menú de siempre', async () => {
    const { etiquetas, http } = await montar(usuario([['ADMINISTRADOR']]));
    expect(etiquetas).toContain('Inicio');
    expect(etiquetas).toContain('Portal del contador');
    expect(etiquetas).not.toContain('Mis empresas');
    http.match(() => true); // las de la campana no importan aquí
  });

  it('un cajero no ve el portal', async () => {
    const { etiquetas, http } = await montar(usuario([['CAJERO']]));
    expect(etiquetas).toEqual(['Inicio', 'Configuración']);
    http.match(() => true);
  });

  it('CONTADOR más otro rol no es «solo contador»: ve su menú normal con «Portal del contador»', async () => {
    const { etiquetas, http } = await montar(usuario([['CONTADOR'], ['ADMINISTRADOR']]));
    expect(etiquetas[0]).toBe('Inicio');
    expect(etiquetas).toContain('Portal del contador');
    http.match(() => true);
  });
});
