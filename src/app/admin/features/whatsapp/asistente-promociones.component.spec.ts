import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { AsistentePromocionesComponent } from './asistente-promociones.component';
import { PromocionesService } from '../../data-access/promociones.service';
import { ToastService } from '../../../shared/toast/toast.service';
import {
  Audiencia,
  Campana,
  Disponibilidad,
  PlantillaPromo,
  Simulacion,
} from '../../models/promociones.models';

const DISPONIBLE: Disponibilidad = {
  disponible: true,
  vertical: 'escalapp',
  motivo: null,
  envio_disponible: false,
  envio_motivos: [
    {
      code: 'PROMOS_SIN_CANAL',
      mensaje: 'Este negocio no tiene un número de WhatsApp conectado.',
      bloquea: true,
    },
  ],
  avisos: [],
};

const AUDIENCIA: Audiencia = {
  resumen: {
    personas: 14,
    con_telefono: 14,
    contactables: 12,
    de_baja: 1,
    bloqueados: 1,
    sin_telefono: 0,
  },
  vertical: 'escalapp',
  etiqueta: { uno: 'conversación', varios: 'conversaciones' },
  segmentos: [
    {
      codigo: 'en_riesgo',
      nombre: 'En riesgo',
      descripcion: 'x',
      recomendado_para: '',
      orden: 1,
      recomendado: true,
      personas: 5,
      contactables: 5,
    },
    {
      codigo: 'ocasional',
      nombre: 'Ocasionales',
      descripcion: 'y',
      recomendado_para: '',
      orden: 3,
      recomendado: false,
      personas: 7,
      contactables: 7,
    },
    {
      codigo: 'frecuente',
      nombre: 'Frecuentes',
      descripcion: 'z',
      recomendado_para: '',
      orden: 5,
      recomendado: false,
      personas: 0,
      contactables: 0,
    },
  ],
  filtros: [
    {
      codigo: 'clientes_vigentes',
      nombre: 'Clientes con plan vigente',
      descripcion: '',
      valor: 'ninguno',
    },
    {
      codigo: 'escribieron_whatsapp',
      nombre: 'Escribieron por WhatsApp',
      descripcion: '',
      valor: 'ninguno',
    },
  ],
};

const PLANTILLAS: PlantillaPromo[] = [
  {
    nombre: 'promocion_escalapp',
    idioma: 'es_CO',
    necesita_imagen: false,
    estado: 'APPROVED',
    motivo_rechazo: null,
    usable: true,
    cuerpo:
      'Hola {{1}}, te escribimos de {{2}} 👋\n\n{{3}}\n\nRecibes este mensaje porque nos escribiste o usas EscalApp.',
  },
];

const SIMULACION: Simulacion = {
  destinatarios: 5,
  enviables: 5,
  sin_entrega: 0,
  meta: { costo_usd: 0.0625, costo_estimado_local: 244, moneda: 'COP' },
  asistente: { conversaciones_esperadas: 1, mensajes_estimados: 9 },
};

function campana(parcial: Partial<Campana>): Campana {
  return {
    id_campana: 'c1',
    nombre: 'Instalación sin costo',
    estado: 'ENVIADA',
    plantilla: 'promocion_escalapp',
    destinatarios: 9,
    programada_para: null,
    enviando_desde: '2026-11-15T15:00:00Z',
    terminada_en: null,
    creado_en: '2026-11-15T14:00:00Z',
    costo_usd: '0.1125',
    encolados: 9,
    ...parcial,
  };
}

function montar(over: Partial<Record<keyof PromocionesService, unknown>> = {}) {
  const api = {
    disponible: vi.fn(() => of(DISPONIBLE)),
    audiencia: vi.fn(() => of(AUDIENCIA)),
    plantillas: vi.fn(() => of(PLANTILLAS)),
    campanas: vi.fn(() =>
      of([campana({}), campana({ id_campana: 'c2', estado: 'PAUSADA', nombre: 'FE' })]),
    ),
    simular: vi.fn(() => of(SIMULACION)),
    crearCampana: vi.fn(() =>
      of(campana({ id_campana: 'c3', estado: 'LISTA', enviando_desde: null, encolados: 0 })),
    ),
    enviar: vi.fn(),
    prueba: vi.fn(),
    pausar: vi.fn(),
    cancelar: vi.fn(),
    informe: vi.fn(),
    subirImagen: vi.fn(),
    ...over,
  };
  const toast = {
    exito: vi.fn(),
    error: vi.fn(),
    errorHttp: vi.fn(),
    aviso: vi.fn(),
    info: vi.fn(),
  };
  TestBed.configureTestingModule({
    imports: [AsistentePromocionesComponent],
    providers: [
      { provide: PromocionesService, useValue: api },
      { provide: ToastService, useValue: toast },
    ],
  });
  const f = TestBed.createComponent(AsistentePromocionesComponent);
  f.componentRef.setInput('idNegocio', 8912);
  f.detectChanges();
  return { f, c: f.componentInstance, api, toast, el: f.nativeElement as HTMLElement };
}

describe('AsistentePromocionesComponent', () => {
  it('apagada para EscalApp: enseña cómo encenderla con el id del negocio y no pide la audiencia', () => {
    const { el, api } = montar({
      disponible: vi.fn(() =>
        of({ ...DISPONIBLE, disponible: false, motivo: 'PROMOS_NO_HABILITADO' }),
      ),
    });
    expect(el.textContent).toContain('Las promociones de EscalApp están apagadas');
    expect(el.textContent).toContain('permite_promociones = true WHERE id_negocio =');
    expect(el.textContent).toContain('8912');
    expect(api.audiencia).not.toHaveBeenCalled();
  });

  it('marca lo recomendado, simula y dice a cuántos les llega y qué cobra Meta', () => {
    const { c, api, el } = montar();
    expect(c.segmentosSel()).toEqual(['en_riesgo']);
    expect(api.simular).toHaveBeenCalledWith({
      idNegocio: 8912,
      segmentos: ['en_riesgo'],
      filtro: null,
    });
    expect(c.destinatarios()).toBe(5);
    expect(el.textContent).toContain('lo paga EscalApp');
    // Los segmentos vacíos que no se recomiendan no se ofrecen.
    expect(c.segmentos().map((s) => s.codigo)).toEqual(['en_riesgo', 'ocasional']);
  });

  it('no ofrece el filtro común «Escribieron por WhatsApp» (todos nos escribieron)', () => {
    const { el } = montar();
    expect(el.textContent).toContain('Clientes con plan vigente');
    expect(el.textContent).not.toContain('Escribieron por WhatsApp');
  });

  it('enseña por qué no se puede enviar todavía (la compuerta del backend)', () => {
    const { el } = montar();
    expect(el.textContent).toContain('Este negocio no tiene un número de WhatsApp conectado.');
    expect(el.textContent).toContain('Todavía no se puede enviar');
  });

  it('no deja preparar sin nombre ni oferta, y prepara con la plantilla de EscalApp', () => {
    const { c, api } = montar();
    expect(c.listaParaPreparar()).toBe(false);
    c.nombre.set('Instalación sin costo');
    c.oferta.set('En diciembre la instalación va sin costo con el plan anual.');
    expect(c.listaParaPreparar()).toBe(true);
    c.preparar();
    expect(api.crearCampana).toHaveBeenCalledWith(
      expect.objectContaining({
        idNegocio: 8912,
        plantilla: 'promocion_escalapp',
        segmentos: ['en_riesgo'],
      }),
    );
    expect(c.preparada()?.id_campana).toBe('c3');
  });

  it('con imagen usa la otra plantilla y exige la imagen subida', () => {
    const { c } = montar();
    c.nombre.set('Con foto');
    c.oferta.set('Una oferta con su imagen de ejemplo.');
    c.conImagen.set(true);
    expect(c.plantillaElegida()).toBe('promocion_escalapp_imagen');
    expect(c.listaParaPreparar()).toBe(false);
    c.imagenUrl.set('https://api.escalapp.cloud/uploads/promociones/8912/x.jpg');
    expect(c.listaParaPreparar()).toBe(true);
  });

  it('la vista previa usa el cuerpo aprobado con el nombre de ejemplo y la oferta', () => {
    const { c } = montar();
    c.oferta.set('Dos meses gratis');
    const v = c.vistaPrevia();
    expect(v.antes).toContain('Hola Carolina, te escribimos de EscalApp');
    expect(v.oferta).toBe('Dos meses gratis');
    expect(v.despues).toContain('porque nos escribiste o usas EscalApp');
  });

  it('el historial dice el estado en palabras y ofrece reanudar la pausada', () => {
    const { c, f, el } = montar();
    c.verVista('historial');
    f.detectChanges();
    expect(el.textContent).toContain('Enviada');
    expect(el.textContent).toContain('En pausa');
    expect(el.textContent).toContain('Reanudar');
    expect(c.resumenHistorial().salieron).toBe(18);
  });

  it('si la compuerta niega el envío, enseña todos sus motivos', () => {
    const detalle = [
      { code: 'PROMOS_SIN_CANAL', mensaje: 'Sin número', bloquea: true },
      { code: 'PROMOS_SIN_PRUEBA', mensaje: 'Falta la prueba', bloquea: true },
    ];
    const { c, toast } = montar({
      enviar: vi.fn(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 422,
              error: { success: false, errors: { code: 'PROMOS_SIN_CANAL', detalle } },
            }),
        ),
      ),
    });
    c.enviar(campana({ id_campana: 'c9', estado: 'LISTA' }));
    expect(c.ultimoBloqueo().map((m) => m.code)).toEqual(['PROMOS_SIN_CANAL', 'PROMOS_SIN_PRUEBA']);
    expect(toast.errorHttp).toHaveBeenCalled();
  });
});
