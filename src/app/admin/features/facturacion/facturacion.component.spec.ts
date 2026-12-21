import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, ParamMap } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject, of } from 'rxjs';

import { AdminService } from '../../data-access/admin.service';
import { EmpresaEscalappService } from '../../data-access/empresa-escalapp.service';
import { FacturacionService } from '../../data-access/facturacion.service';
import { AuthService } from '../../../auth/data-access/auth.service';
import { FeVista, FichaFiscal } from '../../models/facturacion.models';
import { FacturacionComponent } from './facturacion.component';

const ficha = (extra: Partial<FichaFiscal> = {}): FichaFiscal =>
  ({
    id_negocio: 30,
    estado_registro: 'REGISTRADO',
    modo_facturacion: 'COMPLETO',
    obligado_a_facturar: true,
    declarado_por: 1,
    declarado_en: '2026-11-14T10:00:00',
    tipo_persona: '2',
    tipo_documento: '31',
    numero_documento: '1193035399',
    dv: '6',
    razon_social: 'NICOLAS PANTOJA PAEZ',
    nombre_comercial: 'EscalApp',
    primer_apellido: null,
    segundo_apellido: null,
    primer_nombre: null,
    otros_nombres: null,
    responsabilidades_fiscales: ['R-99-PN'],
    tributos: ['ZZ'],
    responsable_iva: false,
    responsable_inc: false,
    regimen: 'ORDINARIO',
    tipo_contribuyente: 'DECLARANTE',
    actividad_ciiu: null,
    matricula_mercantil: null,
    direccion_fiscal: 'Calle 1 # 2-3',
    municipio_dane: '52001',
    departamento_dane: '52',
    pais: 'CO',
    codigo_postal: null,
    correo_facturacion: 'facturas@escalapp.cloud',
    telefono_facturacion: '+573000000000',
    ...extra,
  }) as FichaFiscal;

const emision = (estado: 'EN_PRUEBAS' | 'ACTIVO', ambiente: 'PRUEBAS' | 'PRODUCCION'): FeVista => ({
  config: {
    id_negocio: 30,
    proveedor: 'DIAN_DIRECTO',
    ambiente,
    estado,
    impuesto_defecto_codigo: 'ZZ',
    impuesto_defecto_tarifa: 0,
    impuesto_domicilio_codigo: 'ZZ',
    impuesto_domicilio_tarifa: 0,
    enviar_correo: true,
    facturar_todo: false,
    activado_en: null,
    tiene_credenciales: false,
  },
  rangos: [],
  puede_emitir: { puede: true, modo: 'COMPLETO', motivo: null, faltan: [] },
  debe_facturar: {
    facturar: estado === 'ACTIVO',
    motivo: estado === 'ACTIVO' ? null : 'NO_ACTIVO',
  },
  feature: true,
  alertas: [],
});

describe('FacturacionComponent (pestañas y datos legales)', () => {
  let query: BehaviorSubject<ParamMap>;
  let navegar: ReturnType<typeof vi.fn>;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  const usuario = signal<unknown>(null);

  function preparar({
    superAdmin = true,
    laFicha = ficha(),
    laEmision = emision('ACTIVO', 'PRODUCCION'),
    seccion = null as string | null,
  } = {}) {
    usuario.set(
      superAdmin
        ? { roles_globales: [{ descripcion: 'SUPER ADMINISTRADOR' }], negocios: [] }
        : {
            roles_globales: [],
            negocios: [{ id_negocio: 30, roles: [{ descripcion: 'ADMINISTRADOR' }] }],
          },
    );
    query = new BehaviorSubject(convertToParamMap(seccion ? { seccion } : {}));
    navegar = vi.fn((_: unknown[], extras: { queryParams: Record<string, string> }) => {
      query.next(convertToParamMap(extras.queryParams));
      return Promise.resolve(true);
    });
    api = {
      getCatalogos: vi.fn(() =>
        of({ departamentos: [{ codigo: '52', nombre: 'Nariño' }], impuestos: [] }),
      ),
      getDatosFiscales: vi.fn(() =>
        of({ ficha: laFicha, estado: { puede: true, modo: 'COMPLETO', motivo: null, faltan: [] } }),
      ),
      getEmision: vi.fn(() => of(laEmision)),
      getCertificado: vi.fn(() => of({ tiene: false })),
    };
    TestBed.configureTestingModule({
      imports: [FacturacionComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FacturacionService, useValue: api },
        { provide: AuthService, useValue: { currentUser: usuario } },
        {
          provide: AdminService,
          useValue: { getMisNegociosUsuario: () => of([{ id_negocio: 30, nombre: 'EscalApp' }]) },
        },
        {
          provide: EmpresaEscalappService,
          useValue: { empresa: () => of({ id_negocio: 30, nombre: 'EscalApp' }) },
        },
        { provide: ActivatedRoute, useValue: { queryParamMap: query.asObservable() } },
        { provide: Router, useValue: { navigate: navegar } },
      ],
    });
    const fixture = TestBed.createComponent(FacturacionComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, cmp: fixture.componentInstance };
  }

  const nombresPestanas = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('.ui-pestana')).map((b) => b.textContent?.trim() ?? '');

  it('el super admin ve las pestañas, abre en Resumen y la elegida va a la URL', () => {
    const { el, cmp, fixture } = preparar();
    const nombres = nombresPestanas(el);
    expect(nombres[0]).toContain('Resumen');
    expect(nombres.some((n) => n.includes('Certificado'))).toBe(true);
    expect(nombres.some((n) => n.includes('Nómina'))).toBe(true);
    expect(cmp.seccion()).toBe('resumen');
    cmp.irA('numeracion');
    fixture.detectChanges();
    expect(navegar).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { seccion: 'numeracion' },
        queryParamsHandling: 'merge',
      }),
    );
    expect(cmp.seccion()).toBe('numeracion');
  });

  it('una sección que no existe en la URL cae en Resumen', () => {
    const { cmp } = preparar({ seccion: 'inventada' });
    expect(cmp.seccion()).toBe('resumen');
  });

  it('en producción las pruebas bajan al final como «Ambiente y estado»', () => {
    const { el } = preparar();
    const nombres = nombresPestanas(el);
    expect(nombres[nombres.length - 1]).toContain('Ambiente y estado');
    expect(nombres.join(' ')).not.toContain('Pruebas ante la DIAN');
  });

  it('sin producción, «Pruebas ante la DIAN» va de segunda y marcada', () => {
    const { el } = preparar({ laEmision: emision('EN_PRUEBAS', 'PRUEBAS') });
    const nombres = nombresPestanas(el);
    expect(nombres[1]).toContain('Pruebas ante la DIAN');
    expect(nombres[1]).toContain('Pendiente');
  });

  it('con el facturador encendido no pregunta «¿está constituido?»: enseña los datos legales', () => {
    const { el } = preparar({ seccion: 'datos-legales' });
    const texto = el.textContent ?? '';
    expect(texto).not.toContain('¿Tu negocio está constituido legalmente?');
    expect(texto).toContain('NICOLAS PANTOJA PAEZ');
    expect(texto).toContain('NIT 1.193.035.399-6');
    expect(texto).toContain('R-99-PN');
    expect(texto).toContain('No aplica – otros');
    expect(texto).toContain('Nariño');
    expect(texto).toContain('Editar datos legales');
    // El CIIU falta: se dice y se ofrece completarlo.
    expect(texto).toContain('Falta la actividad económica (CIIU)');
  });

  it('«Completar» el CIIU abre el asistente en el paso de impuestos, donde está el campo', () => {
    const { el, cmp, fixture } = preparar({ seccion: 'datos-legales' });
    const boton = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Completar',
    );
    boton!.click();
    fixture.detectChanges();
    expect(cmp.enAsistente()).toBe(true);
    expect(cmp.paso()).toBe(1);
    expect(el.querySelector('input[name="actividad_ciiu"]')).not.toBeNull();
  });

  it('mientras no factura, la pregunta sigue', () => {
    const { el } = preparar({
      seccion: 'datos-legales',
      laFicha: ficha({ modo_facturacion: 'NINGUNO', estado_registro: 'NO_DECLARADO' }),
      laEmision: { ...emision('EN_PRUEBAS', 'PRUEBAS'), config: null },
    });
    expect(el.textContent).toContain('¿Tu negocio está constituido legalmente?');
  });

  it('quien no es super admin no ve pestañas ni pide la emisión', () => {
    const { el, cmp } = preparar({ superAdmin: false });
    expect(el.querySelector('.ui-pestanas')).toBeNull();
    expect(cmp.seccion()).toBe('datos-legales');
    expect(api['getEmision']).not.toHaveBeenCalled();
    expect(el.querySelector('app-fe-operacion')).toBeNull();
  });
});
