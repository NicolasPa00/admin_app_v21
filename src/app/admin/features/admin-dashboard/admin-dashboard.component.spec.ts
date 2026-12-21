import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import {
  AdminDashboardComponent,
  negocioDelContador,
  restauranteDelContador,
  tienePanelEnSuApp,
} from './admin-dashboard.component';
import { Router } from '@angular/router';
import { AuthService, SALTO_TRAS_LOGIN } from '../../../auth/data-access/auth.service';
import { User } from '../../../auth/models/auth.models';
import { Negocio, TipoNegocio } from '../../models/admin.models';
import { environment } from '../../../../environments/environment';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildUser(overrides: Partial<User> = {}): User {
  return {
    id_usuario: 1,
    primer_nombre: 'Nicolas',
    primer_apellido: 'Paez',
    email: 'test@test.com',
    negocios: [],
    roles_globales: [],
    ...overrides,
  };
}

const TIPOS_MOCK: TipoNegocio[] = [
  {
    id_tipo_negocio: 1,
    nombre: 'RESTAURANTE',
    descripcion: 'Restaurante',
    estado: 'A',
    fecha_creacion: '2026-02-27',
    fecha_actualizacion: '2026-02-27',
  },
  {
    id_tipo_negocio: 2,
    nombre: 'PARQUEADERO',
    descripcion: 'Parqueadero',
    estado: 'A',
    fecha_creacion: '2026-02-27',
    fecha_actualizacion: '2026-02-27',
  },
];

const NEGOCIOS_MOCK: Negocio[] = [
  {
    id_negocio: 10,
    nombre: 'La Parrilla de Juan',
    nit: '900',
    email_contacto: 'j@x.com',
    telefono: '300',
    id_tipo_negocio: 1,
    id_paleta: null,
    estado: 'A',
    fecha_registro: '2026-02-27',
  },
  {
    id_negocio: 11,
    nombre: 'Parqueadero Centro',
    nit: null,
    email_contacto: null,
    telefono: null,
    id_tipo_negocio: 2,
    id_paleta: null,
    estado: 'A',
    fecha_registro: '2026-02-27',
  },
];

// ---------------------------------------------------------------------------
// Specs
// ---------------------------------------------------------------------------

describe('AdminDashboardComponent', () => {
  let httpMock: HttpTestingController;

  async function createComponent(user: User | null) {
    const authMock = {
      currentUser: signal(user),
      isAuthenticated: signal(user !== null),
      getAccessToken: vi.fn().mockReturnValue('tok'),
      logout: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [AdminDashboardComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authMock },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    // Antes de pintar: ngOnInit ya puede navegar (el contador).
    const ir = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.detectChanges();
    return { fixture, authMock, ir };
  }

  /** Resuelve las dos peticiones que dispara loadData(). */
  function flushData(negocios: Negocio[], tipos: TipoNegocio[]) {
    httpMock
      .expectOne(`${environment.apiUrl}/mis-negocios`)
      .flush({ success: true, data: negocios });
    httpMock.expectOne(`${environment.apiUrl}/tipos-negocio`).flush({ success: true, data: tipos });
  }

  afterEach(() => {
    httpMock?.verify();
  });

  it('should show skeleton while loading', async () => {
    const { fixture } = await createComponent(buildUser());

    const skeletons = fixture.nativeElement.querySelectorAll('.skeleton-card');
    expect(skeletons.length).toBeGreaterThan(0);

    flushData([], []);
  });

  it('should list the active businesses with their type', async () => {
    const { fixture } = await createComponent(buildUser());
    flushData(NEGOCIOS_MOCK, TIPOS_MOCK);
    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('.es-negocio');
    expect(cards.length).toBe(2);
    // La franja de cifras se quitó para todos los roles (comentario 1.1 del dueño, 2026-12-06).
    expect(fixture.nativeElement.querySelector('.cifras')).toBeNull();

    const firstName = fixture.nativeElement.querySelector('.es-negocio__nombre')?.textContent ?? '';
    expect(firstName).toContain('La Parrilla de Juan');

    // Línea gris bajo el nombre: oficio · NIT (solo los datos que existen).
    const firstSub = fixture.nativeElement.querySelector('.es-negocio__sub')?.textContent ?? '';
    expect(firstSub.toLowerCase()).toContain('restaurante');
    expect(firstSub).toContain('NIT 900');
    const subs = [...fixture.nativeElement.querySelectorAll('.es-negocio__sub')].map((e: Element) =>
      e.textContent?.trim(),
    );
    expect(subs[1]).toBe('Parqueadero');

    // Cuadro con iniciales (no llega logo) y «Entrar» con el nombre del negocio.
    expect(fixture.nativeElement.querySelector('.es-negocio__logo')?.textContent?.trim()).toBe(
      'PJ',
    );
    const entrar = fixture.nativeElement.querySelector('.es-negocio__principal');
    expect(entrar?.textContent).toContain('Entrar');
    expect(entrar?.getAttribute('aria-label')).toBe('Entrar a La Parrilla de Juan');
  });

  describe('logo del negocio', () => {
    const conLogo: Negocio[] = [{ ...NEGOCIOS_MOCK[0], logo_url: '/uploads/x/logo.png?v=1' }];

    it('con logo pinta la imagen con la URL absoluta del API', async () => {
      const { fixture } = await createComponent(buildUser());
      flushData(conLogo, TIPOS_MOCK);
      fixture.detectChanges();

      const img = fixture.nativeElement.querySelector('.es-negocio__logo img') as HTMLImageElement;
      expect(img.getAttribute('src')).toBe(
        `${environment.apiUrl.replace(/\/admin\/?$/, '')}/uploads/x/logo.png?v=1`,
      );
      expect(img.getAttribute('alt')).toBe('La Parrilla de Juan');
      expect(img.getAttribute('loading')).toBe('lazy');
    });

    it('sin logo pinta las iniciales', async () => {
      const { fixture } = await createComponent(buildUser());
      flushData(NEGOCIOS_MOCK, TIPOS_MOCK);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.es-negocio__logo img')).toBeNull();
      expect(fixture.nativeElement.querySelector('.es-negocio__logo')?.textContent?.trim()).toBe(
        'PJ',
      );
    });

    it('si la imagen falla vuelve a las iniciales', async () => {
      const { fixture } = await createComponent(buildUser());
      flushData(conLogo, TIPOS_MOCK);
      fixture.detectChanges();

      fixture.nativeElement
        .querySelector('.es-negocio__logo img')
        .dispatchEvent(new Event('error'));
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.es-negocio__logo img')).toBeNull();
      expect(fixture.nativeElement.querySelector('.es-negocio__logo')?.textContent?.trim()).toBe(
        'PJ',
      );
    });
  });

  it('pinta el plan en la capa y, sin plan, «Elegir plan» como principal', async () => {
    const plan = {
      id_plan: 2,
      nombre: 'Plan Avanzado',
      precio: 67999,
      moneda: 'COP',
      fecha_inicio: '2026-11-01',
      fecha_fin: '2099-12-07',
      vigente: true,
      dias_restantes: 30,
      estado: 'ACTIVO' as const,
      activo: true,
    };
    // El DUEÑO ve tarjetas con el plan; el super admin, una lista (prueba de abajo).
    const { fixture } = await createComponent(
      buildUser({
        negocios: [
          { id_negocio: 10, nombre: 'x', roles: [{ id_rol: 2, descripcion: 'ADMINISTRADOR' }] },
          { id_negocio: 11, nombre: 'y', roles: [{ id_rol: 2, descripcion: 'ADMINISTRADOR' }] },
        ] as unknown as User['negocios'],
      }),
    );
    flushData(
      [
        { ...NEGOCIOS_MOCK[0], plan, features: ['facturacion_electronica'] },
        { ...NEGOCIOS_MOCK[1], plan: null },
      ],
      TIPOS_MOCK,
    );
    httpMock.match(() => true).forEach((r) => r.flush({ success: true, data: null }));
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const tarjetas = [...el.querySelectorAll<HTMLElement>('.es-negocio')];
    const conPlan = tarjetas.find((t) => t.textContent?.includes('La Parrilla'))!;
    const sinPlan = tarjetas.find((t) => t.textContent?.includes('Parqueadero Centro'))!;

    const datos = conPlan.querySelector('.es-negocio__datos')?.textContent ?? '';
    expect(datos).toContain('Plan Avanzado');
    expect(datos).toContain('Con facturación electrónica');
    expect(datos).toContain('$67.999');
    expect(conPlan.querySelector('.es-sello')).toBeTruthy();
    const botones = [...conPlan.querySelectorAll('.es-negocio__pie button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(botones).toEqual(['Entrar', 'Ver plan']);

    expect(sinPlan.querySelector('.es-negocio__capa--linea')?.textContent).toContain(
      'No tiene un plan activo',
    );
    expect(sinPlan.querySelector('.es-negocio__principal')?.textContent).toContain('Elegir plan');
  });

  it('el super admin ve una lista con «Administrar», sin plan ni próximo pago', async () => {
    const { fixture } = await createComponent(
      buildUser({ roles_globales: [{ id_rol: 1, descripcion: 'SUPER ADMINISTRADOR' }] }),
    );
    flushData([NEGOCIOS_MOCK[0], NEGOCIOS_MOCK[1]], TIPOS_MOCK);
    httpMock.match(() => true).forEach((r) => r.flush({ success: true, data: null }));
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('.es-negocio').length).toBe(0);
    const filas = [...el.querySelectorAll<HTMLElement>('.dash-lista__fila')];
    expect(filas.length).toBe(2);
    expect(filas.every((f) => f.querySelector('button')?.textContent?.includes('Administrar'))).toBe(
      true,
    );
    expect(el.textContent).not.toContain('Próximo pago');
    expect(el.textContent).not.toContain('Ver plan');
  });

  it('should show empty state when there are no businesses', async () => {
    const { fixture } = await createComponent(buildUser());
    flushData([], TIPOS_MOCK);
    fixture.detectChanges();

    const empty = fixture.nativeElement.querySelector('.dashboard__state');
    expect(empty).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('.es-negocio').length).toBe(0);
  });

  it('should show error state when the request fails', async () => {
    const { fixture } = await createComponent(buildUser());

    const tipos = httpMock.expectOne(`${environment.apiUrl}/tipos-negocio`);
    httpMock.expectOne(`${environment.apiUrl}/mis-negocios`).error(new ErrorEvent('Network error'));
    // forkJoin cancela la otra petición en cuanto una falla.
    expect(tipos.cancelled).toBe(true);

    fixture.detectChanges();

    const errorState = fixture.nativeElement.querySelector('.dashboard__state--error');
    expect(errorState).toBeTruthy();
  });

  describe('quien es SOLO contador', () => {
    const contador = (): User =>
      buildUser({
        negocios: [
          {
            id_negocio: 10,
            nombre: 'La Parrilla',
            roles: [{ id_rol: 49, descripcion: 'CONTADOR' }],
          },
        ],
      });
    const raiz = environment.apiUrl.replace(/\/admin\/?$/, '');

    afterEach(() => sessionStorage.removeItem(SALTO_TRAS_LOGIN));

    const crear = (user: User) => createComponent(user);

    function flushContador(negocios: Negocio[]) {
      httpMock
        .expectOne(`${environment.apiUrl}/mis-negocios`)
        .flush({ success: true, data: negocios });
      httpMock
        .expectOne(`${environment.apiUrl}/tipos-negocio`)
        .flush({ success: true, data: TIPOS_MOCK });
    }

    it('recién iniciada la sesión y con restaurante, pide el código del restaurante con destino contable', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      const { ir } = await crear(contador());
      flushContador(NEGOCIOS_MOCK);
      const gen = httpMock.expectOne(`${raiz}/restaurante/auth/generar-codigo`);
      expect(gen.request.body).toEqual({ token: 'tok', id_negocio: 10 });
      gen.flush({ success: false }, { status: 500, statusText: 'x' });
      // El salto falló: cae en «Mis empresas», sin bucle y con la marca ya consumida.
      expect(ir).toHaveBeenCalledWith('/admin/contador', { replaceUrl: true });
      expect(sessionStorage.getItem(SALTO_TRAS_LOGIN)).toBeNull();
    });

    it('sin restaurante cae en /admin/contador', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      const { ir } = await crear(contador());
      flushContador([NEGOCIOS_MOCK[1]]);
      expect(ir).toHaveBeenCalledWith('/admin/contador', { replaceUrl: true });
    });

    it('si falla la lista de negocios cae en /admin/contador', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      const { ir } = await crear(contador());
      httpMock.expectOne(`${environment.apiUrl}/tipos-negocio`);
      httpMock.expectOne(`${environment.apiUrl}/mis-negocios`).error(new ErrorEvent('red'));
      expect(ir).toHaveBeenCalledWith('/admin/contador', { replaceUrl: true });
    });

    it('sin la marca de login no salta: va a /admin/contador sin pedir nada', async () => {
      const { ir } = await crear(contador());
      expect(ir).toHaveBeenCalledWith('/admin/contador', { replaceUrl: true });
      httpMock.expectNone(`${environment.apiUrl}/mis-negocios`);
    });

    it('un super admin no salta', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      const { ir } = await crear(
        buildUser({
          roles_globales: [{ id_rol: 1, descripcion: 'SUPER ADMINISTRADOR' }],
          negocios: contador().negocios,
        }),
      );
      flushData([], TIPOS_MOCK);
      httpMock
        .match(`${environment.apiUrl}/metricas/resumen`)
        .forEach((r) => r.flush({ data: {} }));
      expect(ir).not.toHaveBeenCalled();
      httpMock.expectNone(`${raiz}/restaurante/auth/generar-codigo`);
    });

    it('2026-12-16: sin restaurante pero con una tienda (CELULARES), entra al portal contable de catálogo', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      const { ir } = await crear(contador());
      flushContadorCon(
        [{ ...NEGOCIOS_MOCK[0], id_negocio: 39, id_tipo_negocio: 55 }],
        [...TIPOS_MOCK, { ...TIPOS_MOCK[0], id_tipo_negocio: 55, nombre: 'CELULARES' }],
      );
      const gen = httpMock.expectOne(`${raiz}/celulares/auth/generar-codigo`);
      expect(gen.request.body).toEqual({ token: 'tok', id_negocio: 39 });
      gen.flush({ success: false }, { status: 500, statusText: 'x' });
      expect(ir).toHaveBeenCalledWith('/admin/contador', { replaceUrl: true });
    });

    function flushContadorCon(negocios: Negocio[], tipos: TipoNegocio[]) {
      httpMock
        .expectOne(`${environment.apiUrl}/mis-negocios`)
        .flush({ success: true, data: negocios });
      httpMock
        .expectOne(`${environment.apiUrl}/tipos-negocio`)
        .flush({ success: true, data: tipos });
    }

    it('negocioDelContador prefiere el restaurante y, sin él, la primera app con panel', () => {
      const p = { id_negocio: 1, tipoNombre: 'PARQUEADERO' };
      const t = { id_negocio: 2, tipoNombre: 'CELULARES' };
      const r = { id_negocio: 3, tipoNombre: 'RESERVA' };
      const x = { id_negocio: 4, tipoNombre: 'RESTAURANTE' };
      expect(negocioDelContador([p, t, r, x])).toBe(x);
      // Citas no tiene portal contable: el contador va a la tienda, o a ningún lado.
      expect(negocioDelContador([p, r, t])).toBe(t);
      expect(negocioDelContador([p, r])).toBeNull();
      expect(negocioDelContador([p])).toBeNull();
      expect(tienePanelEnSuApp('reserva')).toBe(true);
      expect(tienePanelEnSuApp('GIMNASIO')).toBe(false);
    });

    it('restauranteDelContador elige el primer restaurante y devuelve null sin ninguno', () => {
      const a = { id_negocio: 1, tipoNombre: 'PARQUEADERO' };
      const b = { id_negocio: 2, tipoNombre: 'restaurante' };
      const c = { id_negocio: 3, tipoNombre: 'RESTAURANTE' };
      expect(restauranteDelContador([a, b, c])).toBe(b);
      expect(restauranteDelContador([a])).toBeNull();
    });
  });
  describe('el salto tras el login a la app del oficio (2026-12-16)', () => {
    const raiz = environment.apiUrl.replace(/\/admin\/?$/, '');
    const plan = {
      id_plan: 2,
      nombre: 'Plan Avanzado',
      precio: 67999,
      moneda: 'COP',
      fecha_inicio: '2026-11-01',
      fecha_fin: '2099-12-07',
      vigente: true,
      dias_restantes: 300,
      estado: 'ACTIVO' as const,
      activo: true,
    };
    const tipos: TipoNegocio[] = [
      ...TIPOS_MOCK,
      { ...TIPOS_MOCK[0], id_tipo_negocio: 8, nombre: 'RESERVA' },
      { ...TIPOS_MOCK[0], id_tipo_negocio: 55, nombre: 'CELULARES' },
    ];
    const admin = (id: number): User =>
      buildUser({
        negocios: [
          { id_negocio: id, nombre: 'X', roles: [{ id_rol: 2, descripcion: 'ADMINISTRADOR' }] },
        ],
      });

    afterEach(() => sessionStorage.removeItem(SALTO_TRAS_LOGIN));

    for (const [modulo, idTipo, ruta] of [
      ['RESERVA', 8, 'reserva'],
      ['CELULARES', 55, 'celulares'],
      ['RESTAURANTE', 1, 'restaurante'],
    ] as const) {
      it(`el ADMINISTRADOR de un solo negocio ${modulo} salta a su app`, async () => {
        sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
        await createComponent(admin(20));
        flushData([{ ...NEGOCIOS_MOCK[0], id_negocio: 20, id_tipo_negocio: idTipo, plan }], tipos);
        const gen = httpMock.expectOne(`${raiz}/${ruta}/auth/generar-codigo`);
        expect(gen.request.body).toEqual({ token: 'tok', id_negocio: 20 });
        gen.flush({ success: false }, { status: 500, statusText: 'x' });
      });
    }

    it('con dos negocios no salta (criterio de siempre)', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      await createComponent(admin(20));
      flushData(
        [
          { ...NEGOCIOS_MOCK[0], id_negocio: 20, id_tipo_negocio: 8, plan },
          { ...NEGOCIOS_MOCK[0], id_negocio: 21, id_tipo_negocio: 55, plan },
        ],
        tipos,
      );
      httpMock.expectNone(`${raiz}/reserva/auth/generar-codigo`);
      httpMock.expectNone(`${raiz}/celulares/auth/generar-codigo`);
    });

    for (const [modulo, idTipo, ruta] of [
      ['CELULARES', 55, 'celulares'],
      ['RESERVA', 8, 'reserva'],
    ] as const) {
      it(`un super admin con un solo negocio ${modulo} no salta`, async () => {
        sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
        await createComponent(
          buildUser({
            roles_globales: [{ id_rol: 1, descripcion: 'SUPER ADMINISTRADOR' }],
            negocios: admin(20).negocios,
          }),
        );
        flushData([{ ...NEGOCIOS_MOCK[0], id_negocio: 20, id_tipo_negocio: idTipo, plan }], tipos);
        httpMock
          .match(`${environment.apiUrl}/metricas/resumen`)
          .forEach((r) => r.flush({ data: {} }));
        httpMock.match(() => true).forEach((r) => r.flush({ success: true, data: null }));
        httpMock.expectNone(`${raiz}/${ruta}/auth/generar-codigo`);
      });
    }

    it('RESERVA sin plan no salta (el administrador ve «Elegir plan» en la consola)', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      const { fixture } = await createComponent(admin(20));
      flushData([{ ...NEGOCIOS_MOCK[0], id_negocio: 20, id_tipo_negocio: 8, plan: null }], tipos);
      httpMock.expectNone(`${raiz}/reserva/auth/generar-codigo`);
      const comp = fixture.componentInstance as unknown as { saltando: () => boolean };
      expect(comp.saltando()).toBe(false);
    });

    it('RESERVA con el plan vencido abre el aviso y no navega', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      const { fixture } = await createComponent(admin(20));
      const vencido = {
        ...plan,
        fecha_inicio: '2025-01-01',
        fecha_fin: '2025-02-01',
        vigente: false,
        dias_restantes: 0,
        estado: 'VENCIDO' as const,
        activo: false,
      };
      flushData(
        [{ ...NEGOCIOS_MOCK[0], id_negocio: 20, id_tipo_negocio: 8, plan: vencido }],
        tipos,
      );
      httpMock.expectNone(`${raiz}/reserva/auth/generar-codigo`);
      const comp = fixture.componentInstance as unknown as {
        aviso: () => { id_negocio: number } | null;
      };
      expect(comp.aviso()?.id_negocio).toBe(20);
    });

    it('el contador que solo lleva una empresa de citas NO salta (citas no tiene portal contable): /admin/contador', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      const { ir } = await createComponent(
        buildUser({
          negocios: [
            { id_negocio: 30, nombre: 'D', roles: [{ id_rol: 49, descripcion: 'CONTADOR' }] },
          ],
        }),
      );
      flushData([{ ...NEGOCIOS_MOCK[0], id_negocio: 30, id_tipo_negocio: 8 }], tipos);
      expect(ir).toHaveBeenCalledWith('/admin/contador', { replaceUrl: true });
      httpMock.expectNone(`${raiz}/reserva/auth/generar-codigo`);
    });

    it('el contador sin ninguna empresa en una app con panel cae en /admin/contador', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      const { ir } = await createComponent(
        buildUser({
          negocios: [
            { id_negocio: 11, nombre: 'P', roles: [{ id_rol: 49, descripcion: 'CONTADOR' }] },
          ],
        }),
      );
      flushData([{ ...NEGOCIOS_MOCK[1] }], tipos);
      expect(ir).toHaveBeenCalledWith('/admin/contador', { replaceUrl: true });
      httpMock.expectNone(`${raiz}/parqueadero/auth/generar-codigo`);
    });

    it('un negocio de un módulo sin panel (PARQUEADERO) no salta', async () => {
      sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
      await createComponent(admin(11));
      flushData([{ ...NEGOCIOS_MOCK[1], plan }], tipos);
      httpMock.expectNone(`${raiz}/parqueadero/auth/generar-codigo`);
    });
  });
});
