import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { FacturacionService } from '../../../data-access/facturacion.service';
import { CertificadosNubexService } from '../../../data-access/certificados-nubex.service';
import { FeCertificadoInfo, FeVista } from '../../../models/facturacion.models';
import { FeOperacionComponent, SeccionEmision } from './fe-operacion.component';

const vista = (extra: Partial<FeVista> = {}): FeVista => ({
  config: {
    id_negocio: 17,
    proveedor: 'DIAN_DIRECTO',
    ambiente: 'PRUEBAS',
    estado: 'EN_PRUEBAS',
    impuesto_defecto_codigo: 'ZZ',
    impuesto_defecto_tarifa: '0.00',
    impuesto_domicilio_codigo: 'ZZ',
    impuesto_domicilio_tarifa: '0.00',
    enviar_correo: true,
    facturar_todo: false,
    activado_en: null,
    tiene_credenciales: true,
  },
  rangos: [
    {
      id_resolucion: 'r-1',
      id_rango_proveedor: null,
      tipo_documento: 'FV',
      prefijo: 'SETP',
      numero_resolucion: '18760000001',
      rango_desde: 990000000,
      rango_hasta: 995000000,
      consecutivo_actual: 990000010,
      vigencia_hasta: '2030-01-19',
      vencida: false,
      en_uso: false,
      clave_tecnica: 'fc8eac422eba16e22ffd8c6f94b3f40a6e38162c',
    },
  ],
  puede_emitir: { puede: true, modo: 'POS', motivo: null, faltan: [] },
  debe_facturar: { facturar: false, motivo: 'SIN_FEATURE' },
  feature: false,
  alertas: [],
  ...extra,
});

/** La pantalla que la contiene decide si se pinta: aquí se reproduce esa decisión. */
@Component({
  standalone: true,
  imports: [FeOperacionComponent],
  template: `@if (esSuper()) {
    <app-fe-operacion [idNegocio]="idNegocio()" [seccion]="seccion()" />
  }`,
})
class Anfitrion {
  readonly esSuper = signal(false);
  readonly idNegocio = signal(17);
  readonly seccion = signal<SeccionEmision>('resumen');
}

const certificado = (extra: Partial<FeCertificadoInfo> = {}): FeCertificadoInfo => ({
  tiene: true,
  legible: true,
  titular: 'RESTAURANTE DE PRUEBA S.A.S.',
  documento: '900123456',
  emisor: 'Camerfirma Colombia',
  desde: '2026-11-11',
  hasta: '2027-11-11',
  dias_restantes: 325,
  estado: 'VIGENTE',
  comparable: true,
  coincide_nit: true,
  nit_del_negocio: '900123456',
  contrasena_guardada: true,
  ...extra,
});

describe('FeOperacionComponent', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    api = {
      getEmision: vi.fn(() => of(vista())),
      guardarEmision: vi.fn(() => of(vista())),
      getCertificado: vi.fn(() => of(certificado())),
      verContrasenaCertificado: vi.fn(() =>
        of({ contrasena: 'S3creta!', ocultar_en_segundos: 30 }),
      ),
      sincronizarRangos: vi.fn(),
      registrarRango: vi.fn(() => of([])),
      usarRango: vi.fn(),
      cambiarEstadoEmision: vi.fn(() => of(vista())),
      subirLogoFactura: vi.fn(() => of(vista())),
      quitarLogoFactura: vi.fn(() => of(vista())),
    };
    TestBed.configureTestingModule({
      imports: [Anfitrion],
      providers: [
        { provide: FacturacionService, useValue: api },
        {
          provide: CertificadosNubexService,
          useValue: {
            listar: vi.fn(() => of({ solicitudes: [], configurado: true, solo_pruebas: true })),
          },
        },
      ],
    });
  });

  function montar(esSuper = true, seccion: SeccionEmision = 'resumen') {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.esSuper.set(esSuper);
    fixture.componentInstance.seccion.set(seccion);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const cmp = fixture.debugElement.children[0]?.componentInstance as FeOperacionComponent;
    return { fixture, el, cmp };
  }

  /** Abre «Cambiar o renovar» (si hay certificado) y elige una de las dos puertas. */
  function elegir(
    fixture: ReturnType<typeof montar>['fixture'],
    modo: 'subir' | 'solicitar',
  ): HTMLElement {
    const el: HTMLElement = fixture.nativeElement;
    const cambiar = el.querySelector<HTMLButtonElement>('.feo__cambiar');
    if (cambiar && cambiar.getAttribute('aria-expanded') !== 'true') {
      cambiar.click();
      fixture.detectChanges();
    }
    const radio = el.querySelector<HTMLInputElement>(
      `input[name="feo-modo-certificado"][value="${modo}"]`,
    );
    radio!.click();
    fixture.detectChanges();
    return el;
  }

  it('no existe —ni pide nada al servidor— para quien no es super admin', () => {
    const { el } = montar(false);
    expect(el.querySelector('app-fe-operacion')).toBeNull();
    expect(api['getEmision']).not.toHaveBeenCalled();
  });

  it('para el super admin carga la emisión del negocio y dice por qué no factura', () => {
    const { el } = montar();
    expect(api['getEmision']).toHaveBeenCalledWith(17);
    expect(el.textContent).toContain('Todavía no factura');
    expect(el.textContent).toContain('El plan del negocio no incluye');
  });

  it('emite solo el emisor propio: no hay que elegir proveedor', () => {
    const { fixture } = montar(true, 'certificado');
    const el = elegir(fixture, 'subir');
    expect(el.querySelector('input[name="feo-proveedor"]')).toBeNull();
    expect(el.textContent).toContain('emisor propio de EscalApp');
    expect(el.textContent).toContain('Identificador del software');
    expect(el.querySelector('input[type="file"][name="feo-p12"]')).not.toBeNull();
  });

  it('nunca pinta credenciales guardadas: los campos nacen vacíos', () => {
    const { fixture } = montar(true, 'certificado');
    const el = elegir(fixture, 'subir');
    const campos = Array.from(el.querySelectorAll<HTMLInputElement>('input[type="password"]'));
    // Clave del certificado y PIN del software (el PIN del tiquete POS va en «Qué se factura»).
    expect(campos).toHaveLength(2);
    expect(campos.every((c) => c.value === '')).toBe(true);
    expect(el.textContent).toContain('Reemplaza el actual');
    expect(el.textContent).not.toContain('S3creta!');
  });

  it('guarda el certificado y el software como emisor propio y los borra de la pantalla', () => {
    api['getEmision'].mockReturnValue(of(vista({ config: null, rangos: [] })));
    const { cmp } = montar();
    const credenciales = {
      certificado_p12: 'TUlJ',
      clave_certificado: 'c',
      software_id: 's',
      pin: '1',
    };
    cmp.credencialesPropio.set(credenciales);
    expect(cmp.credencialesCompletas()).toBe(true);
    cmp.guardarCredenciales();
    expect(api['guardarEmision']).toHaveBeenCalledWith(17, {
      proveedor: 'DIAN_DIRECTO',
      credenciales,
      ambiente: 'PRUEBAS',
    });
    expect(cmp.credencialesPropio().certificado_p12).toBe('');
  });

  it('sin credenciales guardadas solo ofrece cargarlas', () => {
    api['getEmision'].mockReturnValue(of(vista({ config: null, rangos: [] })));
    const { el, fixture } = montar(true, 'certificado');
    expect(el.textContent).toContain('Ya tengo mi certificado');
    expect(el.textContent).not.toContain('Guardar certificado');
    elegir(fixture, 'subir');
    expect(el.textContent).toContain('Guardar certificado');
    expect(api['getCertificado']).not.toHaveBeenCalled();
    // Las demás pestañas mandan primero al certificado.
    fixture.componentInstance.seccion.set('numeracion');
    fixture.detectChanges();
    expect(el.textContent).toContain('Primero, el certificado');
    fixture.componentInstance.seccion.set('habilitacion');
    fixture.detectChanges();
    expect(el.textContent).not.toContain('Empezar a emitir');
  });

  describe('selector del certificado', () => {
    beforeEach(() => api['getEmision'].mockReturnValue(of(vista({ config: null, rangos: [] }))));

    it('sin certificado no abre nada: solo las dos opciones, ninguna elegida', () => {
      const { el } = montar(true, 'certificado');
      const radios = el.querySelectorAll<HTMLInputElement>('input[name="feo-modo-certificado"]');
      expect(radios).toHaveLength(2);
      expect(Array.from(radios).some((r) => r.checked)).toBe(false);
      expect(el.querySelector('[role="radiogroup"]')).not.toBeNull();
      expect(el.querySelector('input[name="feo-p12"]')).toBeNull();
      expect(el.textContent).not.toContain('Enviar solicitud');
    });

    it('«Ya tengo mi certificado» muestra solo el formulario de subirlo', () => {
      const { fixture } = montar(true, 'certificado');
      const el = elegir(fixture, 'subir');
      expect(el.querySelector('input[name="feo-p12"]')).not.toBeNull();
      expect(el.textContent).not.toContain('Enviar solicitud');
    });

    it('«Solicitar un certificado» muestra solo el formulario de solicitud', () => {
      const { fixture } = montar(true, 'certificado');
      const el = elegir(fixture, 'solicitar');
      expect(el.querySelector('input[name="feo-p12"]')).toBeNull();
      expect(el.textContent).toContain('Enviar solicitud');
      // Y se puede volver a la otra.
      elegir(fixture, 'subir');
      expect(el.querySelector('input[name="feo-p12"]')).not.toBeNull();
      expect(el.textContent).not.toContain('Enviar solicitud');
    });

    it('con certificado guardado, el selector espera tras «Cambiar o renovar»', () => {
      api['getEmision'].mockReturnValue(of(vista()));
      const { el, fixture } = montar(true, 'certificado');
      expect(el.querySelector('input[name="feo-modo-certificado"]')).toBeNull();
      el.querySelector<HTMLButtonElement>('.feo__cambiar')!.click();
      fixture.detectChanges();
      expect(el.querySelectorAll('input[name="feo-modo-certificado"]')).toHaveLength(2);
    });

    it('no nombra a la entidad aliada en ningún texto', () => {
      const { fixture } = montar(true, 'certificado');
      const el = elegir(fixture, 'solicitar');
      expect(el.textContent).not.toMatch(/Nubex|Camerfirma/);
    });
  });

  it('activar pide confirmación antes de llamar al servidor', () => {
    const { cmp, fixture, el } = montar(true, 'habilitacion');
    cmp.porConfirmar.set('ACTIVO');
    fixture.detectChanges();
    expect(api['cambiarEstadoEmision']).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Sí, activar');
    cmp.confirmarEstado();
    expect(api['cambiarEstadoEmision']).toHaveBeenCalledWith(17, 'ACTIVO');
  });

  describe('certificado', () => {
    it('enseña titular, certificadora, vigencia y días, y confirma el NIT cuando coincide', () => {
      const { el } = montar(true, 'certificado');
      expect(api['getCertificado']).toHaveBeenCalledWith(17);
      const texto = el.textContent ?? '';
      expect(texto).toContain('RESTAURANTE DE PRUEBA S.A.S.');
      expect(texto).toContain('Camerfirma Colombia');
      expect(texto).toContain('11 nov 2027');
      expect(texto).toContain('quedan 325 días');
      expect(texto).toContain('Coincide con los datos legales del negocio: NIT');
      expect(texto).not.toContain('otro documento');
    });

    it('avisa, en palabras, solo cuando el documento de verdad no coincide', () => {
      api['getCertificado'].mockReturnValue(
        of(
          certificado({
            documento: '1193035399',
            coincide_nit: false,
            nit_del_negocio: '900123456',
          }),
        ),
      );
      const { el } = montar(true, 'certificado');
      expect(el.textContent).toContain('El certificado es de otro documento');
      expect(el.textContent).toContain('1.193.035.399');
      expect(el.textContent).toContain('900.123.456');
    });

    it('sin NIT en los datos legales no dice que «no coincide»: pide completarlos', () => {
      api['getCertificado'].mockReturnValue(
        of(certificado({ comparable: false, coincide_nit: false, nit_del_negocio: null })),
      );
      const { el } = montar(true, 'certificado');
      expect(el.textContent).not.toContain('otro documento');
      expect(el.textContent).toContain('todavía no tienen NIT');
    });

    it('la contraseña nace oculta, se pide al servidor con el ojo y se oculta sola a los 30 s', () => {
      vi.useFakeTimers();
      try {
        const { el, cmp, fixture } = montar(true, 'certificado');
        expect(el.textContent).not.toContain('S3creta!');
        expect(api['verContrasenaCertificado']).not.toHaveBeenCalled();
        cmp.verContrasena();
        fixture.detectChanges();
        expect(api['verContrasenaCertificado']).toHaveBeenCalledWith(17);
        expect(el.textContent).toContain('S3creta!');
        expect(el.textContent).toContain('Quedó registrado en la');
        vi.advanceTimersByTime(29_000);
        fixture.detectChanges();
        expect(el.textContent).toContain('S3creta!');
        vi.advanceTimersByTime(1_000);
        fixture.detectChanges();
        expect(el.textContent).not.toContain('S3creta!');
        expect(cmp.contrasena()).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('cambiar de negocio borra la contraseña que se estaba viendo', () => {
      const { cmp, fixture } = montar(true, 'certificado');
      cmp.verContrasena();
      expect(cmp.contrasena()).toBe('S3creta!');
      fixture.componentInstance.idNegocio.set(18);
      fixture.detectChanges();
      expect(cmp.contrasena()).toBeNull();
    });

    it('una persona jurídica trae dos documentos: se ven los dos y cuál coincide', () => {
      api['getCertificado'].mockReturnValue(
        of(
          certificado({
            documento: '9001234568',
            documento_formateado: '900.123.456-8',
            documentos: [
              {
                valor: '1085290123',
                campo: 'serialNumber',
                formateado: '1.085.290.123',
                coincide: false,
              },
              { valor: '9001234568', campo: 'O', formateado: '900.123.456-8', coincide: true },
            ],
          }),
        ),
      );
      const { el } = montar(true, 'certificado');
      const texto = el.textContent ?? '';
      expect(texto).toContain('Documentos que trae');
      expect(texto).toContain('1.085.290.123');
      expect(texto).toContain('900.123.456-8');
      expect(texto).toContain('Coincide');
    });

    it('un certificado que no abre se dice, con el motivo del servidor', () => {
      api['getCertificado'].mockReturnValue(
        of({
          tiene: true,
          legible: false,
          error: 'No se pudo abrir el certificado: Invalid password?',
        }),
      );
      const { el } = montar(true, 'certificado');
      expect(el.textContent).toContain('El certificado guardado no se pudo abrir');
      expect(el.textContent).toContain('Invalid password');
    });
  });

  it('enseña el motivo que da el servidor cuando algo falla', () => {
    api['cambiarEstadoEmision'].mockReturnValue(
      throwError(() => ({
        error: { message: 'No se puede activar todavía. Falta: un rango de numeración en uso.' },
      })),
    );
    const { cmp, fixture, el } = montar(true, 'habilitacion');
    cmp.porConfirmar.set('ACTIVO');
    cmp.confirmarEstado();
    fixture.detectChanges();
    expect(el.textContent).toContain('Falta: un rango de numeración en uso');
  });

  describe('numeración', () => {
    const sinRangos = () => vista({ rangos: [] });

    it('cada rango dice cuánto se ha usado, cuánto queda y cuándo vence, en palabras', () => {
      const v = vista();
      api['getEmision'].mockReturnValue(
        of({
          ...v,
          rangos: [
            { ...v.rangos[0], en_uso: true },
            {
              id_resolucion: 'r-nc',
              id_rango_proveedor: null,
              tipo_documento: 'NC' as const,
              prefijo: 'NC',
              numero_resolucion: null,
              rango_desde: 1,
              rango_hasta: 999999,
              consecutivo_actual: null,
              vigencia_hasta: null,
              vencida: false,
              en_uso: true,
            },
          ],
        }),
      );
      const { el, cmp } = montar(true, 'numeracion');
      const texto = el.textContent ?? '';
      expect(texto).toContain('11 usados');
      expect(texto).toContain('SETP990000010');
      expect(texto).toContain('19 ene 2030');
      // La nota crédito: sin «Va en —» ni «Vence —».
      expect(texto).toContain('Sin usar todavía');
      expect(texto).toContain('Rango propio');
      expect(texto).not.toContain('Va en');
      expect(texto).not.toContain('No aplica');
      const nc = cmp.enUso('NC')!;
      expect(nc.proximo).toBe('NC1');
      expect(nc.quedan).toBe(999999);
      expect(nc.conResolucion).toBe(false);
    });

    it('avisa cuando el rango vence en menos de 30 días', () => {
      const v = vista();
      const cerca = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
      api['getEmision'].mockReturnValue(
        of({ ...v, rangos: [{ ...v.rangos[0], en_uso: true, vigencia_hasta: cerca }] }),
      );
      const { cmp } = montar(true, 'numeracion');
      const r = cmp.enUso('FV')!;
      expect(r.alerta).toBe('pronto');
      expect(cmp.textoAlerta(r)).toMatch(/Vence en (9|10|11) días/);
    });

    it('no ofrece crear rangos en un proveedor: solo registrar los de la DIAN', () => {
      const { el } = montar(true, 'numeracion');
      expect(el.textContent).toContain('EscalApp lleva el consecutivo');
      expect(el.textContent).toContain('Registrar un rango');
      expect(el.textContent).not.toContain('Crear rango');
      expect(el.querySelector('select[name="feo-rango-tipo"]')).toBeNull();
    });

    it('registra el rango de la DIAN con su clave técnica; sin clave no deja', () => {
      api['getEmision'].mockReturnValue(of(sinRangos()));
      const { cmp, fixture } = montar(true, 'numeracion');
      cmp.registro.set({
        tipo: 'FV',
        prefijo: 'setp',
        desde: '990000000',
        hasta: '995000000',
        resolucion: '18760000001',
        clave: '',
        vigenciaDesde: '2019-01-19',
        vigenciaHasta: '2030-01-19',
      });
      expect(cmp.registroValido()).toBe(false);
      cmp.campoRegistro('clave', 'fc8eac422eba16e22ffd8c6f94b3f40a6e38162c');
      expect(cmp.registroValido()).toBe(true);
      cmp.registrarRango();
      fixture.detectChanges();
      expect(api['registrarRango']).toHaveBeenCalledWith(17, {
        tipo_documento: 'FV',
        prefijo: 'SETP',
        desde: 990000000,
        hasta: 995000000,
        resolucion: '18760000001',
        clave_tecnica: 'fc8eac422eba16e22ffd8c6f94b3f40a6e38162c',
        vigencia_desde: '2019-01-19',
        vigencia_hasta: '2030-01-19',
      });
    });

    it('el rango de notas crédito no pide resolución ni clave técnica', () => {
      api['getEmision'].mockReturnValue(of(sinRangos()));
      const { cmp } = montar(true, 'numeracion');
      cmp.registro.set({
        tipo: 'NC',
        prefijo: 'NC',
        desde: '1',
        hasta: '99999',
        resolucion: '',
        clave: '',
        vigenciaDesde: '',
        vigenciaHasta: '',
      });
      expect(cmp.registroValido()).toBe(true);
    });

    it('el rango del tiquete POS pide su resolución pero no clave técnica', () => {
      api['getEmision'].mockReturnValue(of(sinRangos()));
      const { cmp } = montar(true, 'numeracion');
      cmp.registro.set({
        tipo: 'POS',
        prefijo: 'epos',
        desde: '1',
        hasta: '100000',
        resolucion: '',
        clave: '',
        vigenciaDesde: '',
        vigenciaHasta: '',
      });
      expect(cmp.registroValido()).toBe(false);
      cmp.campoRegistro('resolucion', '18764000000010');
      expect(cmp.registroValido()).toBe(true);
      cmp.registrarRango();
      expect(api['registrarRango']).toHaveBeenCalledWith(
        17,
        expect.objectContaining({
          tipo_documento: 'POS',
          prefijo: 'EPOS',
          resolucion: '18764000000010',
          clave_tecnica: null,
        }),
      );
    });
  });

  describe('tiquete POS electrónico', () => {
    const conPos = (enUso: boolean, softwarePos = enUso) => {
      const v = vista();
      return {
        ...v,
        config: v.config && {
          ...v.config,
          software_pos: softwarePos
            ? { software_id: '2e4e893d-1926-40f7-b706-80b4a5ac8613', pin_propio: false }
            : null,
        },
        rangos: [
          {
            id_resolucion: 'r-pos',
            id_rango_proveedor: null,
            tipo_documento: 'POS' as const,
            prefijo: 'EPOS',
            numero_resolucion: '18764000000010',
            rango_desde: 1,
            rango_hasta: 100000,
            consecutivo_actual: null,
            vigencia_hasta: '2028-01-01',
            vencida: false,
            en_uso: enUso,
          },
        ],
      };
    };

    it('no deja encenderlo sin un rango POS en uso, sin su software ni sin los datos de la caja', async () => {
      api['getEmision'].mockReturnValue(of(conPos(false)));
      const { el, fixture } = montar(true, 'factura');
      // ngModel aplica [disabled] en el siguiente ciclo.
      await fixture.whenStable();
      fixture.detectChanges();
      const pos = el.querySelector('input[name="feo-pos"]') as HTMLInputElement;
      expect(pos.disabled).toBe(true);
      // Lo que falta, como una lista de casillas: ninguna marcada todavía.
      const casillas = Array.from(el.querySelectorAll('.feo__requisitos li'));
      expect(casillas.map((c) => c.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
        'Un rango «Tiquete POS» en uso (falta)',
        'El Software ID del tiquete POS (falta)',
        'Los datos de la caja completos (falta)',
      ]);
    });

    it('guarda el Software ID del POS aparte, sin pedir otra vez el certificado', () => {
      api['getEmision'].mockReturnValue(of(conPos(true, false)));
      const { cmp } = montar(true, 'factura');
      expect(cmp.haySoftwarePos()).toBe(false);
      cmp.softwarePosId.set('  2e4e893d-1926-40f7-b706-80b4a5ac8613 ');
      cmp.guardarSoftwarePos();
      expect(api['guardarEmision']).toHaveBeenCalledWith(17, {
        software_pos: { software_id: '2e4e893d-1926-40f7-b706-80b4a5ac8613', pin: '' },
      });
    });

    it('con el software guardado lo enseña, pero nunca el PIN', () => {
      api['getEmision'].mockReturnValue(of(conPos(true)));
      const { cmp } = montar(true, 'factura');
      expect(cmp.softwarePosId()).toBe('2e4e893d-1926-40f7-b706-80b4a5ac8613');
      expect(cmp.softwarePosPin()).toBe('');
    });

    it('con el rango y la caja, lo enciende mandando la caja escrita', async () => {
      api['getEmision'].mockReturnValue(of(conPos(true)));
      const { cmp, fixture, el } = montar(true, 'factura');
      cmp.campoCaja('placa', 'CAJA-01');
      cmp.campoCaja('ubicacion', 'Mostrador');
      cmp.campoCaja('tipo', 'Caja registradora');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect((el.querySelector('input[name="feo-pos"]') as HTMLInputElement).disabled).toBe(false);
      cmp.guardarEmitePos(true);
      expect(api['guardarEmision']).toHaveBeenCalledWith(17, {
        emite_pos: true,
        pos_caja: { placa: 'CAJA-01', ubicacion: 'Mostrador', tipo: 'Caja registradora' },
      });
    });
  });

  it('cambiar de negocio recarga y olvida lo que se estaba escribiendo', () => {
    const { cmp, fixture } = montar();
    cmp.credencialesPropio.set({
      certificado_p12: 'TUlJ',
      clave_certificado: 'c',
      software_id: 's',
      pin: '1',
    });
    fixture.componentInstance.idNegocio.set(18);
    fixture.detectChanges();
    expect(api['getEmision']).toHaveBeenLastCalledWith(18);
    expect(cmp.credencialesPropio().certificado_p12).toBe('');
  });

  describe('logo de la factura', () => {
    const elegir = (cmp: FeOperacionComponent, archivo: File) =>
      cmp.subirLogo({ target: { files: [archivo], value: 'x' } } as unknown as Event);

    it('solo acepta PNG o JPG de hasta 1 MB, sin llamar al servidor si no', () => {
      const { cmp } = montar(true, 'factura');
      elegir(cmp, new File(['x'], 'logo.webp', { type: 'image/webp' }));
      expect(cmp.error()).toContain('PNG o JPG');
      elegir(cmp, new File([new Uint8Array(1024 * 1024 + 1)], 'logo.png', { type: 'image/png' }));
      expect(cmp.error()).toContain('1 MB');
      expect(api['subirLogoFactura']).not.toHaveBeenCalled();
    });

    it('sube el PNG y enseña el logo guardado con la URL del backend', () => {
      api['subirLogoFactura'].mockReturnValue(
        of(
          vista({
            config: {
              ...vista().config!,
              logo_url: '/uploads/facturacion/logos/17/logo_factura.png?v=1',
            },
          }),
        ),
      );
      const { cmp, fixture, el } = montar(true, 'factura');
      const archivo = new File(['x'], 'logo.png', { type: 'image/png' });
      elegir(cmp, archivo);
      fixture.detectChanges();
      expect(api['subirLogoFactura']).toHaveBeenCalledWith(17, archivo);
      const img = el.querySelector<HTMLImageElement>('.feo__logo-marco img');
      expect(img?.getAttribute('src')).toMatch(
        /^https?:\/\/[^/]+\/uploads\/facturacion\/logos\/17\/logo_factura\.png\?v=1$/,
      );
      expect(el.textContent).toContain('Cambiar logo');
    });
  });

  describe('resumen y una sola carga', () => {
    it('activo sin rango de facturas en uso: ámbar «Activo, pero sin numeración» con enlace', () => {
      const v = vista();
      api['getEmision'].mockReturnValue(
        of({ ...v, config: { ...v.config!, estado: 'ACTIVO', ambiente: 'PRODUCCION' } }),
      );
      const { el } = montar(true, 'resumen');
      expect(el.textContent).toContain('Activo, pero sin numeración');
      expect(el.textContent).toContain('Ir a Numeración');
    });

    it('activo con su rango en uso no avisa', () => {
      const v = vista();
      api['getEmision'].mockReturnValue(
        of({
          ...v,
          config: { ...v.config!, estado: 'ACTIVO', ambiente: 'PRODUCCION' },
          rangos: [{ ...v.rangos[0], en_uso: true }],
        }),
      );
      const { el } = montar(true, 'resumen');
      expect(el.textContent).not.toContain('sin numeración');
    });

    it('el botón de activar dice dónde se activa', () => {
      const v = vista();
      api['getEmision'].mockReturnValue(of(v));
      const { el, cmp, fixture } = montar(true, 'habilitacion');
      expect(el.textContent).toContain('Activar en pruebas');
      cmp.ambiente.set('PRODUCCION');
      fixture.detectChanges();
      expect(el.textContent).toContain('Activar en producción');
    });

    it('el certificado guardado no dice que está vigente antes de leerlo', () => {
      api['getEmision'].mockReturnValue(of(vista({ config: null, rangos: [] })));
      const { cmp } = montar();
      cmp.credencialesPropio.set({
        certificado_p12: 'TUlJ',
        clave_certificado: 'c',
        software_id: 's',
        pin: '1',
      });
      cmp.guardarCredenciales();
      expect(cmp.aviso()).toContain('Certificado guardado');
      expect(cmp.aviso()).not.toContain('vigente');
    });
  });
});
