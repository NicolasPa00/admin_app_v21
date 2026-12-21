import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';

import {
  AdminLayoutComponent,
  GRUPOS_MENU,
  GRUPOS_MENU_SUPER,
  RUTA_CONFIGURACION,
} from './admin-layout.component';
import { AuthService } from '../../auth/data-access/auth.service';
import { User } from '../../auth/models/auth.models';

/** `features`: lo que trae el plan de cada negocio (por defecto, con el Portal del contador). */
function usuario(
  rolesPorNegocio: string[][],
  globales: string[] = [],
  features: string[] = ['portal_contador'],
): User {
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
      features,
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
  // Solo enlaces del lateral (navegación + pie): «Cerrar sesión» es un <button> y no cuenta.
  const etiquetas = [...el.querySelectorAll('.adm__sidebar a.adm__nav-item .adm__nav-label')].map(
    (n) => n.textContent?.trim(),
  );
  return { el, fixture, etiquetas, http: TestBed.inject(HttpTestingController) };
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

  it('el dueño con un plan SIN el portal no ve «Portal del contador» ni «Mi contador»', async () => {
    const { etiquetas, http } = await montar(usuario([['ADMINISTRADOR']], [], []));
    expect(etiquetas).toContain('Inicio');
    expect(etiquetas).not.toContain('Portal del contador');
    expect(etiquetas).not.toContain('Mi contador');
    http.match(() => true);
  });

  it('el dueño con el portal en su plan ve «Mi contador»', async () => {
    const { etiquetas, http } = await montar(usuario([['ADMINISTRADOR']]));
    expect(etiquetas).toContain('Mi contador');
    http.match(() => true);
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

describe('AdminLayoutComponent — menú por grupos', () => {
  it('Configuración va en el pie, fuera de los grupos', async () => {
    const { el, http } = await montar(usuario([['ADMINISTRADOR']]));
    const enNav = [...el.querySelectorAll('.adm__nav .adm__nav-label')].map((n) =>
      n.textContent?.trim(),
    );
    expect(enNav).not.toContain('Configuración');
    expect(el.querySelector('.adm__sidebar-foot a.adm__nav-item')?.textContent).toContain(
      'Configuración',
    );
    http.match(() => true);
  });

  it('un grupo sin ítems visibles no pinta su título', async () => {
    const { el, http } = await montar(usuario([['CAJERO']]));
    expect(el.querySelectorAll('.adm__grupo-titulo').length).toBe(0);
    http.match(() => true);
  });

  it('el super admin ve los títulos de grupo y Cobranza con su propio ícono', async () => {
    const { el, fixture, http } = await montar(usuario([], ['SUPER ADMINISTRADOR']));
    const titulos = [...el.querySelectorAll('.adm__grupo-titulo')].map((n) =>
      n.textContent?.trim(),
    );
    expect(titulos).toEqual(['EscalApp', 'Clientes', 'Plataforma']);
    const items = (
      fixture.componentInstance as unknown as {
        visibleNavItems: () => { route: string; icon: string }[];
      }
    ).visibleNavItems();
    expect(items.find((i) => i.route === '/admin/cobranza')?.icon).toBe('coins');
    // Ningún ícono se repite en el menú.
    expect(new Set(items.map((i) => i.icon)).size).toBe(items.length);
    http.match(() => true);
  });

  it('al contraer, cada enlace lleva su nombre en aria-label', async () => {
    const { el, fixture, http } = await montar(usuario([['ADMINISTRADOR']]));
    (el.querySelector('.adm__collapse-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    const enlaces = [...el.querySelectorAll<HTMLAnchorElement>('.adm__sidebar a.adm__nav-item')];
    expect(enlaces.length).toBeGreaterThan(0);
    for (const a of enlaces) expect(a.getAttribute('aria-label')).toBeTruthy();
    http.match(() => true);
  });

  it('el botón de alternar es uno solo, en la cabecera, y no cambia de sitio al contraer', async () => {
    const { el, fixture, http } = await montar(usuario([['ADMINISTRADOR']]));
    const botones = el.querySelectorAll('.adm__collapse-btn');
    expect(botones.length).toBe(1);
    const btn = el.querySelector('.adm__sidebar-head .adm__collapse-btn') as HTMLButtonElement;
    const antes = btn.getAttribute('aria-label');
    btn.click();
    fixture.detectChanges();
    const despues = el.querySelector('.adm__sidebar-head .adm__collapse-btn');
    expect(despues).toBe(btn);
    expect(new Set([antes, despues?.getAttribute('aria-label')])).toEqual(
      new Set(['Contraer menú', 'Expandir menú']),
    );
    expect(el.querySelector('.adm__sidebar-foot .adm__collapse-btn')).toBeNull();
    expect(el.querySelector('.adm__brand .adm__isotipo')).toBeTruthy();
    http.match(() => true);
  });

  it('la miga dice «Grupo › Pantalla» dentro de un <nav> con nombre', async () => {
    const { el, http } = await montar(usuario([['ADMINISTRADOR']]));
    const miga = el.querySelector('.adm__breadcrumb');
    expect(miga?.tagName).toBe('NAV');
    expect(miga?.getAttribute('aria-label')).toBeTruthy();
    expect(miga?.querySelector('[aria-current="page"]')).toBeTruthy();
    http.match(() => true);
  });

  it('el dueño ve «Contabilidad» (Facturación y Portal), no «Canales»: no tiene WhatsApp', async () => {
    const { el, http } = await montar(usuario([['ADMINISTRADOR']]));
    const titulos = [...el.querySelectorAll('.adm__grupo-titulo')].map((n) =>
      n.textContent?.trim(),
    );
    expect(titulos).toContain('Contabilidad');
    expect(titulos).not.toContain('Canales y contabilidad');
    http.match(() => true);
  });

  it('toda entrada de navItems (menos Configuración) está en algún grupo: si no, desaparecería', async () => {
    const { fixture, http } = await montar(usuario([], ['SUPER ADMINISTRADOR']));
    const navItems = (fixture.componentInstance as unknown as { navItems: { route: string }[] })
      .navItems;
    const agrupadas = new Set(GRUPOS_MENU.flatMap((g) => g.rutas));
    const sueltas = navItems
      .map((i) => i.route)
      .filter((r) => r !== RUTA_CONFIGURACION && !agrupadas.has(r));
    expect(sueltas).toEqual([]);
    http.match(() => true);
  });

  it('el super admin ve el menú por dueño: «EscalApp», «Clientes» y «Plataforma»', async () => {
    const { el, etiquetas, http } = await montar(usuario([], ['SUPER ADMINISTRADOR']));
    const titulos = [...el.querySelectorAll('.adm__grupo-titulo')].map((n) =>
      n.textContent?.trim(),
    );
    expect(titulos).toEqual(['EscalApp', 'Clientes', 'Plataforma']);
    expect(etiquetas).toContain('Contabilidad');
    expect(etiquetas).not.toContain('Portal del contador');
    // La cuenta de UN negocio (su mensualidad, su contador) no es del super admin.
    expect(etiquetas).not.toContain('Mis pagos');
    expect(etiquetas).not.toContain('Mi contador');
    http.match(() => true);
  });

  it('el menú del super admin no pierde ninguna pantalla suya (menos Mis pagos y Mi contador)', () => {
    const super_ = new Set(GRUPOS_MENU_SUPER.flatMap((g) => g.rutas));
    const faltan = GRUPOS_MENU.flatMap((g) => g.rutas).filter(
      (r) => !super_.has(r) && r !== '/admin/mis-pagos' && r !== '/admin/mi-contador',
    );
    expect(faltan).toEqual([]);
  });

  it('el pie (Configuración y Cerrar sesión) es un <nav> con nombre', async () => {
    const { el, http } = await montar(usuario([['ADMINISTRADOR']]));
    const pie = el.querySelector('.adm__sidebar-foot');
    expect(pie?.tagName).toBe('NAV');
    expect(pie?.getAttribute('aria-label')).toBe('Cuenta');
    http.match(() => true);
  });

  it('el avatar abre el menú de la cuenta con nombre, rol, Configuración y Cerrar sesión', async () => {
    const { el, fixture, http } = await montar(usuario([['ADMINISTRADOR']]));
    const boton = el.querySelector('.adm__user') as HTMLButtonElement;
    expect(boton.tagName).toBe('BUTTON');
    expect(boton.getAttribute('aria-haspopup')).toBe('menu');
    boton.click();
    fixture.detectChanges();
    const menu = el.querySelector('#adm-cuenta-menu');
    expect(menu?.textContent).toContain('Ana Ruiz');
    expect(menu?.textContent).toContain('Administrador');
    const opciones = [...(menu?.querySelectorAll('[role="menuitem"]') ?? [])].map((n) =>
      n.textContent?.trim(),
    );
    expect(opciones).toEqual(['Configuración', 'Cerrar sesión']);
    http.match(() => true);
  });

  it('el super admin ve «Promociones» junto a WhatsApp, con «Nuevo» hasta que la visita', async () => {
    localStorage.removeItem('escalapp.admin.nuevosVistos');
    const { el, etiquetas, http } = await montar(usuario([], ['SUPER ADMINISTRADOR']));
    expect(etiquetas.indexOf('Promociones')).toBe(etiquetas.indexOf('WhatsApp') + 1);
    const enlace = [...el.querySelectorAll('.adm__sidebar a.adm__nav-item')].find(
      (a) => a.querySelector('.adm__nav-label')?.textContent?.trim() === 'Promociones',
    );
    expect(enlace?.querySelector('.adm__nuevo')?.textContent?.trim()).toBe('Nuevo');
    http.match(() => true);
  });

  it('ya visitada, «Promociones» no lleva la pastilla', async () => {
    localStorage.setItem('escalapp.admin.nuevosVistos', JSON.stringify(['promociones-escalapp']));
    const { el, http } = await montar(usuario([], ['SUPER ADMINISTRADOR']));
    expect(el.querySelector('.adm__sidebar .adm__nuevo')).toBeNull();
    localStorage.removeItem('escalapp.admin.nuevosVistos');
    http.match(() => true);
  });

  it('el dueño de un negocio no ve «Promociones» (son de EscalApp, solo super admin)', async () => {
    const { etiquetas, http } = await montar(usuario([['ADMINISTRADOR']]));
    expect(etiquetas).not.toContain('Promociones');
    http.match(() => true);
  });
});
