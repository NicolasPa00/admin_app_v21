import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, it, expect, vi } from 'vitest';

import { BandejaService } from '../../data-access/bandeja.service';
import {
  ConversacionBandeja,
  ConversacionBandejaDetalle,
  MensajeBandeja,
} from '../../models/bandeja.models';
import { BandejaComponent } from './bandeja.component';

const base = (over: Partial<ConversacionBandeja>): ConversacionBandeja => ({
  id_conversacion: 'c1',
  id_negocio: 1,
  estado: 'activa',
  canal: 'whatsapp',
  id_externo: '573001112233',
  creado_en: '2026-09-23T10:00:00',
  ultimo_mensaje_en: '2026-09-23T10:05:00',
  negocio: 'Prueba Barbería',
  persona: null,
  telefono_e164: null,
  escalada: false,
  ultimo_texto: 'Hola',
  reportes: 0,
  ...over,
});

const CON_NOMBRE = base({
  id_conversacion: 'c1',
  persona: 'Ana Prueba',
  telefono_e164: '+573001112233',
});
const SIN_NOMBRE = base({
  id_conversacion: 'c2',
  id_externo: '573104445566',
  telefono_e164: '+573104445566',
});
const SIN_NADA = base({ id_conversacion: 'c3', id_externo: '', telefono_e164: null });

interface OpcionesDetalle {
  reactivarMin?: number;
  humanoUltimoEn?: string | null;
  retomadas?: ConversacionBandejaDetalle['retomadas'];
}

const detalle = (
  c: ConversacionBandeja,
  ventanaAbierta: boolean,
  extra: OpcionesDetalle = {},
): ConversacionBandejaDetalle => ({
  disponible: true,
  conversacion: {
    ...c,
    estado: 'handoff_humano',
    reactivar_asistente_min: extra.reactivarMin ?? 0,
    humano_ultimo_en: extra.humanoUltimoEn ?? null,
  },
  retomadas: extra.retomadas ?? [],
  mensajes: [],
  // Desde 2026-11-10 la pantalla cuenta lo que le queda a la ventana con `expira_en` (barra de 24 h).
  ventana: {
    abierta: ventanaAbierta,
    ultimo_entrante_en: '2026-09-23T10:05:00',
    expira_en: new Date(Date.now() + (ventanaAbierta ? 20 : -1) * 3600 * 1000).toISOString(),
  },
  reportes: { persona: 0, conversacion: 0, del_asistente: 0, mio: null, ultimo: null },
  motivos: [],
});

async function montar(
  opts: {
    ventanaAbierta?: boolean;
    conversaciones?: ConversacionBandeja[];
    config?: {
      reactivar_asistente_min: number;
      puede_editar: boolean;
      tiempo_estimado_min?: number | null;
      tiempo_estimado_max?: number | null;
      asistente_pausado?: boolean;
    };
    detalle?: OpcionesDetalle;
    /** El gasto en IA solo lo manda el backend al super admin. */
    informeConCosto?: boolean;
    mensajes?: MensajeBandeja[];
    archivo?: (idConversacion: string, idMensaje: string) => unknown;
  } = {},
) {
  const guardarConfiguracion = vi.fn((id: number, minutos: number) =>
    of({ id_negocio: id, reactivar_asistente_min: minutos }),
  );
  const guardarTiempoEstimado = vi.fn((id: number, min: number | null, max: number | null) =>
    of({
      id_negocio: id,
      reactivar_asistente_min: 0,
      tiempo_estimado_min: min,
      tiempo_estimado_max: max,
    }),
  );
  const pausarAsistente = vi.fn((_id: number, pausado: boolean) =>
    of({
      asistente_pausado: pausado,
      asistente_pausado_en: pausado ? '2026-10-04T20:45:00-05:00' : null,
    }),
  );
  const getDiagnostico = vi.fn(() =>
    of({
      tipo: 'RESTAURANTE',
      generado_en: '2026-10-05T00:00:00Z',
      aplica: true,
      criticos: 1,
      pendientes: 2,
      pruebas: { total: 75, fallidas: 1, hecha: true },
      hallazgos: [
        {
          clave: 'carta_precios',
          titulo: 'Precios que parecen un error',
          estado: 'falta',
          por_que: 'x',
          donde: 'Menú',
          total: 1,
          detalles: ['«Cigarra 400ml» vale $1'],
        },
        {
          clave: 'busqueda_clientes',
          titulo: 'Formas de pedir que el asistente no entiende',
          estado: 'recomendado',
          por_que: 'y',
          donde: 'Menú',
          total: 14,
          detalles: ['Si escriben «gaseosa grande», el asistente no encuentra nada'],
        },
      ],
    }),
  );
  const pedirRecomendaciones = vi.fn((_id: number, _forzar: boolean) =>
    of({
      aplica: true,
      de_cache: false,
      resumen: 'Hay nombres que no dicen qué son.',
      cambios: [
        {
          accion: 'renombrar',
          producto: 'cuatro',
          propuesta: 'Gaseosa Cuatro personal',
          motivo: 'El cliente pide «una gaseosa».',
          prioridad: 'alta',
        },
      ],
      preguntas: ['¿Cuál es el precio real de la Cigarra?'],
    }),
  );
  const cifras = (conversaciones: number, pedidos: number) => ({
    conversaciones,
    mensajes_entrantes: 900,
    turnos: 700,
    turnos_con_modelo: 400,
    pct_con_modelo: 57,
    pedidos: {
      total: pedidos,
      de_carta: 28,
      por_chat: pedidos - 28,
      pct_por_chat: 70,
      modelo_por_pedido_carta: 2.5,
      modelo_por_pedido_chat: 5.6,
    },
  });
  const getInforme = vi.fn((_id: number, dias: number) =>
    of({
      dias,
      desde: '2026-09-28T00:00:00Z',
      hasta: '2026-10-05T00:00:00Z',
      con_actividad: true,
      actual: cifras(199, 94),
      anterior: cifras(100, 47),
      a_persona: { total: 25, esperan_respuesta_ahora: 14 },
      que_hacer: [
        {
          clave: 'busquedas_sin_resultado',
          titulo: 'Tus clientes pidieron 24 veces algo que el asistente no encuentra en la carta',
          por_que: 'x',
          donde: 'Menú',
          detalles: ['«salchilimon» (8 veces)'],
        },
      ],
      ...(opts.informeConCosto
        ? {
            costo: {
              usd: 1.78,
              usd_anterior: 0,
              llamadas: 945,
              usd_por_conversacion: 0.009,
              usd_por_pedido: 0.019,
              usd_proyeccion_mes: 7.64,
            },
          }
        : {}),
    }),
  );
  const responder = vi.fn(() =>
    of({ id_mensaje: 'm1', estado_conversacion: 'handoff_humano', estado_entrega: 'pendiente' }),
  );
  const conversaciones = opts.conversaciones ?? [CON_NOMBRE, SIN_NOMBRE, SIN_NADA];
  TestBed.configureTestingModule({
    imports: [BandejaComponent],
    providers: [
      {
        provide: BandejaService,
        useValue: {
          getConversaciones: () =>
            of({
              disponible: true,
              negocios: [{ id_negocio: 1, nombre: 'Prueba Barbería' }],
              conversaciones,
            }),
          getConversacion: (id: string) =>
            of({
              ...detalle(
                conversaciones.find((c) => c.id_conversacion === id)!,
                opts.ventanaAbierta ?? true,
                opts.detalle,
              ),
              mensajes: opts.mensajes ?? [],
            }),
          archivoDeMensaje: opts.archivo ?? (() => of(new Blob(['x'], { type: 'image/jpeg' }))),
          responder,
          getPreparacion: () => of({ tipo: 'RESTAURANTE', criticos: 0, pendientes: 0, puntos: [] }),
          getConfiguracion: (idNegocio: number) =>
            of({
              id_negocio: idNegocio,
              ...(opts.config ?? { reactivar_asistente_min: 0, puede_editar: true }),
            }),
          guardarConfiguracion,
          guardarTiempoEstimado,
          pausarAsistente,
          getDiagnostico,
          pedirRecomendaciones,
          // Sin análisis guardados: la pantalla se comporta como antes del historial.
          getHistorialAnalisis: () =>
            of({ ultima_revision: null, ultimo_ia: null, historial: [], cupo_ia: null }),
          getAnalisis: () => of(null),
          getInforme,
          // Lo que la Bandeja ganó el 2026-11-10/11 (traído de restaurante_app).
          getRespuestasRapidas: () => of([]),
          guardarRespuestaRapida: () => of(null),
          eliminarRespuestaRapida: () => of(null),
          getMensajesAnteriores: () => of({ mensajes: [], hay_anteriores: false }),
          getPendientes: () => of({ total: 0 }),
          enviarArchivo: () => of(null),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(BandejaComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    el,
    responder,
    guardarConfiguracion,
    guardarTiempoEstimado,
    pausarAsistente,
    getDiagnostico,
    pedirRecomendaciones,
    getInforme,
    tick: () => fixture.detectChanges(),
  };
}

/** Desde 2026-10-02 los ajustes del asistente viven en la ventana «Configuración del asistente». */
async function montarConConfig(opts: Parameters<typeof montar>[0] = {}) {
  const v = await montar(opts);
  v.fixture.componentInstance.configAbierta.set(true);
  v.tick();
  await v.fixture.whenStable();
  v.tick();
  return v;
}

function teclear(el: HTMLElement, init: KeyboardEventInit): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(ev);
  return ev;
}

describe('Bandeja — lista de chats', () => {
  it('muestra el NOMBRE del cliente, con su inicial en el avatar', async () => {
    const v = await montar();
    const items = Array.from(v.el.querySelectorAll('.bdj__item'));
    const ana = items[0];
    expect(ana.querySelector('.bdj__item-quien')?.textContent?.trim()).toBe('Ana Prueba');
    expect(ana.querySelector('.bdj__avatar')?.textContent?.trim()).toBe('A');
    expect(ana.querySelector('.bdj__avatar svg')).toBeFalsy();
  });

  it('sin nombre muestra el número formateado y un ícono de persona', async () => {
    const v = await montar();
    const sin = Array.from(v.el.querySelectorAll('.bdj__item'))[1];
    expect(sin.querySelector('.bdj__item-quien')?.textContent?.trim()).toBe('+57 310 444 5566');
    expect(sin.querySelector('.bdj__avatar')?.textContent?.trim()).toBe('');
    expect(sin.querySelector('.bdj__avatar lucide-icon svg')).toBeTruthy();
  });

  it('sin nombre ni número: «Sin identificar»', async () => {
    const v = await montar();
    const nada = Array.from(v.el.querySelectorAll('.bdj__item'))[2];
    expect(nada.querySelector('.bdj__item-quien')?.textContent?.trim()).toBe('Sin identificar');
  });

  // Zona Burger, 2026-10-02: «CO.1084387837819952» se veía como «+1084387837819952».
  it('un usuario de WhatsApp sin número NO se muestra como teléfono', async () => {
    const v = await montar();
    const bsuid = base({ id_externo: 'CO.1084387837819952', telefono_e164: null });
    const c = v.fixture.componentInstance;
    expect(c.quien(bsuid)).toBe('Cliente sin número visible');
    expect(c.contacto(bsuid)).toBe('WhatsApp no comparte su número');
    // Un número de verdad sigue saliendo como número.
    expect(c.esIdSinNumero('573104445566')).toBe(false);
    // Sin nombre, el título ya ES el número: debajo no se repite (auditoría móvil, 2026-10-16).
    expect(c.contacto(SIN_NOMBRE)).toBe('Sin nombre en WhatsApp');
  });
});

describe('Bandeja — estado vacío', () => {
  it('sin chat abierto: «Elige una conversación» con el isotipo, sin la marca de agua vieja', async () => {
    const v = await montar();
    expect(v.el.querySelector('.bdj__hilo-head')).toBeFalsy();
    expect(v.el.querySelector('.bdj__mensajes')).toBeFalsy();
    // Rediseño 2026-12: la marca de agua «EscalApp» era decoración que competía; se quitó.
    expect(v.el.querySelector('.bdj__marca-agua')).toBeFalsy();
    expect(v.el.querySelector('.bdj__placeholder .bdj__vacio-titulo')?.textContent?.trim()).toBe(
      'Elige una conversación',
    );
    // Comentario del dueño 4.5 (2026-12-06): el isotipo de la marca, el mismo archivo de la barra.
    const img = v.el.querySelector('.bdj__vacio-sello img') as HTMLImageElement;
    expect(img.getAttribute('src')).toContain('marca/magma/isotipo-magma-blanco.svg');
    // La nota del candado nombra el negocio de la lista.
    expect(v.el.querySelector('.bdj__vacio-pie')?.textContent).toContain('Prueba Barbería');
  });

  it('sin chat abierto: cifras del día y «Ver las que esperan» activa el filtro', async () => {
    const hoy = new Date().toISOString();
    const v = await montar({
      conversaciones: [
        { ...CON_NOMBRE, escalada: true, ultimo_mensaje_en: hoy },
        { ...SIN_NOMBRE, ultimo_mensaje_en: hoy },
        { ...SIN_NADA, ultimo_mensaje_en: '2020-01-01T10:00:00' },
      ],
    });
    const cifras = v.el.querySelector('.bdj__vacio-cifras')?.textContent?.replace(/\s+/g, ' ');
    expect(cifras).toContain('1 espera respuesta');
    expect(cifras).toContain('1 atendida por el asistente hoy');
    const boton = v.el.querySelector('.bdj__vacio-accion') as HTMLButtonElement;
    expect(boton.textContent?.trim()).toBe('Ver las que esperan');
    boton.click();
    expect(v.fixture.componentInstance.soloEscaladas()).toBe(true);
  });

  it('sin nadie esperando ni conversaciones hoy: sin ceros, lo dice con palabras', async () => {
    const v = await montar();
    expect(v.el.querySelector('.bdj__vacio-cifras')?.textContent?.trim()).toBe('');
    expect(v.el.querySelector('.bdj__vacio-accion')).toBeFalsy();
    expect(v.el.querySelector('.bdj__vacio-nota')?.textContent?.trim()).toBe(
      'Hoy no ha escrito nadie y nadie espera respuesta.',
    );
  });

  it('con un chat abierto aparece el chat (la malla vive en .bdj__mensajes) y la marca de agua se va', async () => {
    const v = await montar();
    (v.el.querySelector('.bdj__item') as HTMLElement).click();
    v.tick();
    expect(v.el.querySelector('.bdj__mensajes')).toBeTruthy();
    expect(v.el.querySelector('.bdj__marca-agua')).toBeFalsy();
  });
});

describe('Bandeja — Enter envía, Shift+Enter hace salto de línea', () => {
  async function conChat(ventanaAbierta: boolean) {
    const v = await montar({ ventanaAbierta });
    (v.el.querySelector('.bdj__item') as HTMLElement).click();
    v.tick();
    return v;
  }

  it('Enter envía el mensaje y no mete un salto de línea', async () => {
    const v = await conChat(true);
    const caja = v.el.querySelector('textarea.bdj__texto') as HTMLTextAreaElement;
    caja.value = 'Hola, ya te ayudo';
    caja.dispatchEvent(new Event('input', { bubbles: true }));
    v.tick();

    const ev = teclear(caja, { key: 'Enter' });
    expect(ev.defaultPrevented).toBe(true);
    expect(v.responder).toHaveBeenCalledTimes(1);
    expect(v.responder).toHaveBeenCalledWith('c1', 'Hola, ya te ayudo', undefined);
  });

  it('Shift+Enter NO envía y deja el salto de línea', async () => {
    const v = await conChat(true);
    const caja = v.el.querySelector('textarea.bdj__texto') as HTMLTextAreaElement;
    caja.value = 'Línea uno';
    caja.dispatchEvent(new Event('input', { bubbles: true }));
    v.tick();

    const ev = teclear(caja, { key: 'Enter', shiftKey: true });
    expect(ev.defaultPrevented).toBe(false);
    expect(v.responder).not.toHaveBeenCalled();
  });

  it('con un borrador vacío Enter no envía nada', async () => {
    const v = await conChat(true);
    const caja = v.el.querySelector('textarea.bdj__texto') as HTMLTextAreaElement;
    teclear(caja, { key: 'Enter' });
    expect(v.responder).not.toHaveBeenCalled();
  });

  it('con la ventana de 24 h cerrada no hay caja de texto: no se puede enviar', async () => {
    const v = await conChat(false);
    expect(v.el.querySelector('textarea.bdj__texto')).toBeFalsy();
    expect(v.responder).not.toHaveBeenCalled();
  });

  it('no envía mientras se compone con un IME (Enter confirma la composición)', async () => {
    const v = await conChat(true);
    const caja = v.el.querySelector('textarea.bdj__texto') as HTMLTextAreaElement;
    caja.value = 'texto';
    caja.dispatchEvent(new Event('input', { bubbles: true }));
    v.tick();
    teclear(caja, { key: 'Enter', isComposing: true });
    expect(v.responder).not.toHaveBeenCalled();
  });
});

describe('Bandeja — «Esperan respuesta»', () => {
  it('con conversaciones esperando el chip se marca (alerta) y muestra el contador; con 0 es normal', async () => {
    const esperando = await montar({
      conversaciones: [{ ...CON_NOMBRE, escalada: true }, SIN_NOMBRE],
    });
    const chip = esperando.el.querySelector('.bdj__chip--espera') as HTMLElement;
    expect(chip.classList.contains('bdj__chip--alerta')).toBe(true);
    expect(chip.querySelector('.bdj__contador--alerta')?.textContent?.trim()).toBe('1');
  });

  it('sin nadie esperando el chip no lleva la marca de alerta', async () => {
    const tranquilo = await montar({ conversaciones: [CON_NOMBRE] });
    const chip = tranquilo.el.querySelector('.bdj__chip--espera') as HTMLElement;
    expect(chip.classList.contains('bdj__chip--alerta')).toBe(false);
    expect(chip.querySelector('.bdj__contador')).toBeFalsy();
  });
});

describe('Bandeja — «Reportar usuario» (reporta y bloquea)', () => {
  it('el hilo tiene UNA sola opción de moderación y abre el modal', async () => {
    const v = await montar();
    (v.el.querySelector('.bdj__item') as HTMLElement).click();
    v.tick();

    const botones = Array.from(v.el.querySelectorAll('.bdj__hilo-head button')).map((b) =>
      b.textContent?.trim(),
    );
    expect(botones.filter((t) => t === 'Reportar usuario')).toHaveLength(1);
    expect(botones.some((t) => /Bloquear|Reportar mal uso|Reportada/.test(t ?? ''))).toBe(false);

    const abrir = Array.from(v.el.querySelectorAll('.bdj__hilo-head button')).find((b) =>
      b.textContent?.includes('Reportar usuario'),
    ) as HTMLElement;
    abrir.click();
    v.tick();
    expect(v.el.querySelector('.bdj-modal')).toBeTruthy();
    expect(v.el.querySelector('#bdj-rep-title')?.textContent?.trim()).toBe('Reportar usuario');
    const acciones = Array.from(v.el.querySelectorAll('.bdj-modal__pie button')).map((b) =>
      b.textContent?.trim(),
    );
    expect(acciones).toEqual(['Cancelar', 'Reportar y bloquear']);
  });
});

describe('Bandeja — el asistente vuelve solo (ADR-023, Enmienda 2)', () => {
  const input = (el: HTMLElement, sel: string) => el.querySelector(sel) as HTMLInputElement;
  const escribir = (i: HTMLInputElement, valor: string) => {
    i.value = valor;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('de fábrica es «Nunca»: la casilla marcada y los minutos deshabilitados', async () => {
    const v = await montarConConfig();
    expect(input(v.el, '.bdj__auto-nunca input').checked).toBe(true);
    expect(input(v.el, '.bdj__auto-min').disabled).toBe(true);
    expect(v.el.querySelector('.bdj__auto-guardar')).toBeFalsy(); // nada que guardar
  });

  it('desmarcar «Nunca» propone 30 minutos y guarda con toast', async () => {
    const v = await montarConConfig();
    const nunca = input(v.el, '.bdj__auto-nunca input');
    nunca.click();
    v.tick();
    // `[disabled]` sobre un ngModel se aplica en una microtarea: se espera a que asiente.
    await v.fixture.whenStable();
    v.tick();
    expect(input(v.el, '.bdj__auto-min').disabled).toBe(false);
    expect(input(v.el, '.bdj__auto-min').value).toBe('30');

    (v.el.querySelector('.bdj__auto-guardar') as HTMLElement).click();
    expect(v.guardarConfiguracion).toHaveBeenCalledWith(1, 30);
  });

  it('cambia los minutos y guarda ese valor', async () => {
    const v = await montarConConfig({
      config: { reactivar_asistente_min: 15, puede_editar: true },
    });
    expect(input(v.el, '.bdj__auto-min').value).toBe('15');
    escribir(input(v.el, '.bdj__auto-min'), '45');
    v.tick();
    (v.el.querySelector('.bdj__auto-guardar') as HTMLElement).click();
    expect(v.guardarConfiguracion).toHaveBeenCalledWith(1, 45);
  });

  it('volver a «Nunca» guarda 0', async () => {
    const v = await montarConConfig({
      config: { reactivar_asistente_min: 30, puede_editar: true },
    });
    input(v.el, '.bdj__auto-nunca input').click();
    v.tick();
    (v.el.querySelector('.bdj__auto-guardar') as HTMLElement).click();
    expect(v.guardarConfiguracion).toHaveBeenCalledWith(1, 0);
  });

  it('quien no es administrador de ese negocio la ve pero no la puede cambiar', async () => {
    const v = await montarConConfig({
      config: { reactivar_asistente_min: 30, puede_editar: false },
    });
    expect(input(v.el, '.bdj__auto-nunca input').disabled).toBe(true);
    expect(input(v.el, '.bdj__auto-min').disabled).toBe(true);
  });

  it('un valor fuera de rango no se puede guardar', async () => {
    const v = await montarConConfig({
      config: { reactivar_asistente_min: 30, puede_editar: true },
    });
    escribir(input(v.el, '.bdj__auto-min'), '0');
    v.tick();
    expect((v.el.querySelector('.bdj__auto-guardar') as HTMLButtonElement).disabled).toBe(true);
  });

  describe('en el hilo', () => {
    async function abrir(extra: OpcionesDetalle) {
      const v = await montarConConfig({ detalle: extra });
      (v.el.querySelector('.bdj__item') as HTMLElement).click();
      v.tick();
      return v;
    }

    it('con «nunca» avisa que no volverá solo', async () => {
      const v = await abrir({ reactivarMin: 0 });
      expect(v.el.querySelector('.bdj__retomar-aviso')?.textContent).toContain('no volverá solo');
    });

    it('con plazo y una intervención reciente dice a qué hora vuelve', async () => {
      const v = await abrir({ reactivarMin: 30, humanoUltimoEn: new Date().toISOString() });
      expect(v.el.querySelector('.bdj__retomar-aviso')?.textContent).toMatch(
        /vuelve a las .* si el cliente escribe/,
      );
    });

    it('si nadie ha intervenido explica desde cuándo cuenta', async () => {
      const v = await abrir({ reactivarMin: 30, humanoUltimoEn: null });
      expect(v.el.querySelector('.bdj__retomar-aviso')?.textContent).toContain(
        'después de que respondas',
      );
    });

    it('con el plazo ya cumplido lo dice', async () => {
      const v = await abrir({
        reactivarMin: 30,
        humanoUltimoEn: new Date(Date.now() - 3 * 3600_000).toISOString(),
      });
      expect(v.el.querySelector('.bdj__retomar-aviso')?.textContent).toContain('ya se cumplió');
    });

    it('cuenta en el hilo que el asistente retomó, automático y manual', async () => {
      const v = await abrir({
        retomadas: [
          { fecha: '2026-09-23T10:30:00', origen: 'automatico', quien: null },
          { fecha: '2026-09-23T11:30:00', origen: 'manual', quien: 'Ana Admin' },
        ],
      });
      const eventos = Array.from(v.el.querySelectorAll('.bdj__evento')).map((e) =>
        e.textContent?.replace(/\s+/g, ' ').trim(),
      );
      expect(eventos).toHaveLength(2);
      expect(eventos[0]).toContain('El asistente retomó la conversación (automático');
      expect(eventos[1]).toContain('manual, por Ana Admin');
    });
  });
});

describe('Bandeja — tiempo estimado de entrega (lo que el asistente contesta a «¿cuánto se demora?»)', () => {
  const MIN = 'input[aria-label="Minutos mínimos de entrega"]';
  const MAX = 'input[aria-label="Minutos máximos de entrega (opcional)"]';
  const GUARDAR = '[aria-label="Tiempo estimado de entrega"] .bdj__auto-guardar';
  const input = (el: HTMLElement, sel: string) => el.querySelector(sel) as HTMLInputElement;
  const escribir = (i: HTMLInputElement, valor: string) => {
    i.value = valor;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('sin configurar: los campos vacíos, el máximo deshabilitado y nada que guardar', async () => {
    const v = await montarConConfig();
    expect(input(v.el, MIN).value).toBe('');
    expect(input(v.el, MAX).disabled).toBe(true);
    expect(v.el.querySelector(GUARDAR)).toBeFalsy();
  });

  it('muestra lo guardado («de 40 a 60»)', async () => {
    const v = await montarConConfig({
      config: {
        reactivar_asistente_min: 0,
        puede_editar: true,
        tiempo_estimado_min: 40,
        tiempo_estimado_max: 60,
      },
    });
    expect(input(v.el, MIN).value).toBe('40');
    expect(input(v.el, MAX).value).toBe('60');
  });

  it('escribe «de 40 a 60» y guarda ese rango', async () => {
    const v = await montarConConfig();
    escribir(input(v.el, MIN), '40');
    v.tick();
    await v.fixture.whenStable();
    v.tick();
    escribir(input(v.el, MAX), '60');
    v.tick();
    (v.el.querySelector(GUARDAR) as HTMLElement).click();
    expect(v.guardarTiempoEstimado).toHaveBeenCalledWith(1, 40, 60);
  });

  it('solo el mínimo → el máximo va vacío («unos X minutos»)', async () => {
    const v = await montarConConfig();
    escribir(input(v.el, MIN), '45');
    v.tick();
    (v.el.querySelector(GUARDAR) as HTMLElement).click();
    expect(v.guardarTiempoEstimado).toHaveBeenCalledWith(1, 45, null);
  });

  it('un máximo menor que el mínimo no se puede guardar', async () => {
    const v = await montarConConfig({
      config: {
        reactivar_asistente_min: 0,
        puede_editar: true,
        tiempo_estimado_min: 40,
        tiempo_estimado_max: 60,
      },
    });
    escribir(input(v.el, MAX), '20');
    v.tick();
    expect((v.el.querySelector(GUARDAR) as HTMLButtonElement).disabled).toBe(true);
  });

  it('vaciar el mínimo borra el tiempo (guarda null)', async () => {
    const v = await montarConConfig({
      config: {
        reactivar_asistente_min: 0,
        puede_editar: true,
        tiempo_estimado_min: 40,
        tiempo_estimado_max: 60,
      },
    });
    escribir(input(v.el, MIN), '');
    v.tick();
    await v.fixture.whenStable();
    v.tick();
    // sin mínimo no hay máximo: queda vacío también
    escribir(input(v.el, MAX), '');
    v.tick();
    (v.el.querySelector(GUARDAR) as HTMLElement).click();
    expect(v.guardarTiempoEstimado).toHaveBeenCalledWith(1, null, null);
  });

  it('quien no es administrador de ese negocio lo ve pero no lo puede cambiar', async () => {
    const v = await montarConConfig({
      config: {
        reactivar_asistente_min: 0,
        puede_editar: false,
        tiempo_estimado_min: 40,
        tiempo_estimado_max: 60,
      },
    });
    expect(input(v.el, MIN).disabled).toBe(true);
    expect(input(v.el, MAX).disabled).toBe(true);
  });
});

// Fotos, stickers y audios del cliente (2026-10-02): se traen al abrir el chat, sin guardar copia.
describe('Bandeja — archivos del cliente', () => {
  const msg = (over: Partial<MensajeBandeja>): MensajeBandeja => ({
    id_mensaje: 'm-foto',
    direccion: 'entrante',
    canal: 'whatsapp',
    contenido: '[image]',
    estado_entrega: null,
    enviado_en: null,
    entregado_en: null,
    creado_en: '2026-10-02T20:00:00',
    media: { tipo: 'image', mime: 'image/jpeg', caption: 'el comprobante', nombre: null },
    ...over,
  });
  const abrirPrimera = async (v: Awaited<ReturnType<typeof montar>>) => {
    (v.el.querySelector('.bdj__item') as HTMLElement).click();
    v.tick();
    await v.fixture.whenStable();
    v.tick();
  };

  it('una foto se ve en el hilo (en vez de «[image]»), con su pie', async () => {
    const crear = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prueba-foto');
    const archivo = vi.fn(() => of(new Blob(['x'], { type: 'image/jpeg' })));
    const v = await montar({ mensajes: [msg({})], archivo });
    await abrirPrimera(v);

    expect(archivo).toHaveBeenCalledWith('c1', 'm-foto');
    const img = v.el.querySelector('.bdj__archivo img') as HTMLImageElement;
    expect(img?.getAttribute('src')).toBe('blob:prueba-foto');
    expect(v.el.querySelector('.bdj__mensajes')?.textContent).toContain('el comprobante');
    expect(v.el.querySelector('.bdj__mensajes')?.textContent).not.toContain('[image]');
    crear.mockRestore();
  });

  it('pasados 7 días (410) lo dice, en vez de una imagen rota', async () => {
    const archivo = vi.fn(() => throwError(() => ({ status: 410 })));
    const v = await montar({ mensajes: [msg({})], archivo });
    await abrirPrimera(v);

    expect(v.el.querySelector('.bdj__archivo-aviso')?.textContent).toContain('7 días');
    expect(v.el.querySelector('.bdj__archivo img')).toBeFalsy();
  });

  it('un documento NO se descarga solo: es un botón', async () => {
    const archivo = vi.fn(() => of(new Blob(['%PDF'])));
    const v = await montar({
      mensajes: [
        msg({
          media: {
            tipo: 'document',
            mime: 'application/pdf',
            caption: null,
            nombre: 'factura.pdf',
          },
        }),
      ],
      archivo,
    });
    await abrirPrimera(v);

    expect(archivo).not.toHaveBeenCalled();
    expect(v.el.querySelector('.bdj__archivo-doc')?.textContent).toContain('factura.pdf');
  });
});

// Pedido del dueño (2026-10-02): en «Todos», las que esperan respuesta arriba y recuadradas; y los
// mensajes editados o borrados desde WhatsApp se ven como tales.
describe('Bandeja — esperan respuesta arriba, y mensajes editados/eliminados', () => {
  // El anclaje arriba se retiró el mismo día (2026-10-02): la lista va por fecha y la que espera
  // se distingue solo por el recuadro.
  it('en «Todos» la que espera NO se ancla arriba, pero lleva el recuadro', async () => {
    const espera = base({ id_conversacion: 'c9', persona: 'Zoe Espera', escalada: true });
    const v = await montar({ conversaciones: [CON_NOMBRE, SIN_NOMBRE, espera] });

    const items = Array.from(v.el.querySelectorAll('.bdj__item'));
    expect(items[2].querySelector('.bdj__item-quien')?.textContent?.trim()).toBe('Zoe Espera');
    expect(items[2].classList.contains('bdj__item--espera')).toBe(true);
    expect(items[0].classList.contains('bdj__item--espera')).toBe(false);
  });

  it('«Esperan respuesta» está sobre la lista, no en la cabecera', async () => {
    const v = await montar();
    expect(v.el.querySelector('.bdj__lista-filtros .bdj__chip--espera')).toBeTruthy();
    expect(v.el.querySelector('.bdj__top .bdj__chip--espera')).toBeFalsy();
  });

  it('un mensaje editado dice «Editado»; uno eliminado no enseña su texto', async () => {
    const m = (over: Partial<MensajeBandeja>): MensajeBandeja => ({
      id_mensaje: 'x',
      direccion: 'entrante',
      canal: 'whatsapp',
      contenido: '',
      estado_entrega: null,
      enviado_en: null,
      entregado_en: null,
      creado_en: '2026-10-02T21:43:00',
      ...over,
    });
    const v = await montar({
      mensajes: [
        m({ id_mensaje: 'e1', contenido: 'Si perfecto', editado: true }),
        m({ id_mensaje: 'e2', contenido: '', eliminado: true }),
      ],
    });
    (v.el.querySelector('.bdj__item') as HTMLElement).click();
    v.tick();
    await v.fixture.whenStable();
    v.tick();

    const hilo = v.el.querySelector('.bdj__mensajes')?.textContent ?? '';
    expect(hilo).toContain('Si perfecto');
    expect(hilo).toContain('Editado');
    expect(hilo).toContain('Mensaje eliminado');
    expect(hilo).not.toContain('[edit]');
  });
});

// Pedido del dueño (2026-10-02): el recuadro se quita al ABRIR la conversación, sin contestar; y
// vuelve si el cliente escribe algo nuevo.
describe('Bandeja — el recuadro de «espera respuesta» se quita al abrir', () => {
  afterEach(() => localStorage.removeItem('bandeja_vistas_v1'));

  it('abrirla quita el recuadro; un mensaje nuevo del cliente lo devuelve', async () => {
    localStorage.removeItem('bandeja_vistas_v1');
    const espera = base({
      id_conversacion: 'c9',
      persona: 'Zoe Espera',
      escalada: true,
      ultimo_mensaje_en: '2026-10-02T21:00:00',
    });
    const v = await montar({ conversaciones: [espera, CON_NOMBRE] });
    const primera = () => v.el.querySelector('.bdj__item') as HTMLElement;

    expect(primera().classList.contains('bdj__item--espera')).toBe(true);
    primera().click();
    v.tick();
    expect(primera().classList.contains('bdj__item--espera')).toBe(false);

    // Llega otro mensaje del cliente: cambia ultimo_mensaje_en y el recuadro vuelve.
    const c = v.fixture.componentInstance;
    expect(c.recuadroEspera({ ...espera, ultimo_mensaje_en: '2026-10-02T21:05:00' })).toBe(true);
  });
});

describe('Bandeja — Configuración del asistente', () => {
  it('los ajustes ya no están en la cabecera: se abren en su ventana', async () => {
    const v = await montar();
    expect(v.el.querySelector('.bdj__top .bdj__auto')).toBeFalsy();
    // Rediseño 2026-12: vive en «Más acciones» (···) de la barra.
    (v.el.querySelector('.bdj__top .bdj__mas') as HTMLElement).click();
    v.tick();
    const boton = Array.from(v.el.querySelectorAll('#bdj-menu .es-menu__item')).find((b) =>
      b.textContent?.includes('Configuración del asistente'),
    ) as HTMLElement;
    expect(boton).toBeTruthy();

    boton.click();
    v.tick();
    const ventana = v.el.querySelector('.bdj-cfg');
    expect(ventana?.textContent).toContain('Cuándo vuelve el asistente');
    expect(ventana?.textContent).toContain('Tiempo de entrega');
    expect(ventana?.textContent).toContain('Valor del domicilio');
    expect(ventana?.textContent).toContain('Información para el asistente');
  });
});

describe('Bandeja — pausa de emergencia del asistente', () => {
  const boton = (el: HTMLElement) =>
    // Rediseño 2026-12: «Pausar» es una acción de ícono; se encuentra por su nombre accesible.
    el.querySelector('button[aria-label^="Pausar asistente"]') as HTMLButtonElement;

  it('un clic lo pausa y aparece la franja', async () => {
    const v = await montar();
    expect(v.el.querySelector('.bdj__pausa')).toBeFalsy();
    boton(v.el).click();
    v.tick();
    expect(v.pausarAsistente).toHaveBeenCalledWith(1, true);
    expect(v.el.querySelector('.bdj__pausa')?.textContent).toContain('El asistente está en pausa');
    // En pausa, el ícono se esconde y «Reanudar» vive en la franja.
    expect(boton(v.el)).toBeNull();
    expect(v.el.querySelector('.bdj__pausa-boton')?.textContent).toContain('Reanudar');
  });

  it('en pausa, «Reanudar» de la franja lo reactiva', async () => {
    const v = await montar({
      config: { reactivar_asistente_min: 0, puede_editar: true, asistente_pausado: true },
    });
    (v.el.querySelector('.bdj__pausa-boton') as HTMLButtonElement).click();
    v.tick();
    expect(v.pausarAsistente).toHaveBeenCalledWith(1, false);
    expect(v.el.querySelector('.bdj__pausa')).toBeFalsy();
  });

  it('quien no es administrador ve el botón deshabilitado', async () => {
    const v = await montar({ config: { reactivar_asistente_min: 0, puede_editar: false } });
    expect(boton(v.el).disabled).toBe(true);
  });
});

describe('Bandeja — diagnóstico a fondo de la carta', () => {
  const abrirPanel = async (config: { reactivar_asistente_min: number; puede_editar: boolean }) => {
    const v = await montar({ config });
    v.fixture.componentInstance.prepAbierta.set(true);
    v.tick();
    return v;
  };
  const boton = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      /Revisar la carta a fondo/.test(b.textContent ?? ''),
    ) as HTMLButtonElement;

  it('el administrador lo pide con un botón y ve los hallazgos con sus productos', async () => {
    const v = await abrirPanel({ reactivar_asistente_min: 0, puede_editar: true });
    expect(v.getDiagnostico).not.toHaveBeenCalled(); // bajo demanda: no al abrir la Bandeja
    boton(v.el).click();
    v.tick();
    expect(v.getDiagnostico).toHaveBeenCalledWith(1);
    const texto = v.el.querySelector('.bdj__diag')?.textContent ?? '';
    expect(texto).toContain('2 puntos por mejorar');
    expect(texto).toContain('probamos 75 formas de pedir');
    expect(texto).toContain('«Cigarra 400ml» vale $1');
    expect(texto).toContain('y 13 más');
  });

  it('quien no puede editar el negocio no ve el botón', async () => {
    const v = await abrirPanel({ reactivar_asistente_min: 0, puede_editar: false });
    expect(boton(v.el)).toBeUndefined();
  });
});

describe('Bandeja — recomendaciones con IA sobre la carta', () => {
  const botonCon = (el: HTMLElement, texto: RegExp) =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      texto.test(b.textContent ?? ''),
    ) as HTMLButtonElement;

  it('solo se ofrece después del diagnóstico, y enseña «hoy → sugerido» con las preguntas', async () => {
    const v = await montar({ config: { reactivar_asistente_min: 0, puede_editar: true } });
    v.fixture.componentInstance.prepAbierta.set(true);
    v.tick();
    expect(botonCon(v.el, /recomendaciones con IA/)).toBeUndefined();

    botonCon(v.el, /Revisar la carta a fondo/).click();
    v.tick();
    botonCon(v.el, /recomendaciones con IA/).click();
    v.tick();

    expect(v.pedirRecomendaciones).toHaveBeenCalledWith(1, false);
    const texto = v.el.querySelector('.bdj__ia')?.textContent ?? '';
    expect(texto).toContain('Cambiar el nombre');
    expect(texto).toContain('cuatro');
    expect(texto).toContain('Gaseosa Cuatro personal');
    expect(texto).toContain('¿Cuál es el precio real de la Cigarra?');
    expect(texto).toContain('nada cambia hasta que lo edites en Menú');

    // «Analizar otra vez» fuerza un análisis nuevo.
    botonCon(v.el, /Analizar otra vez/).click();
    expect(v.pedirRecomendaciones).toHaveBeenLastCalledWith(1, true);
  });
});

describe('Bandeja — informe con las conversaciones reales', () => {
  const boton = (el: HTMLElement, texto: RegExp) =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      texto.test(b.textContent?.trim() ?? ''),
    ) as HTMLButtonElement;
  // Rediseño 2026-12: «Informe» vive en «Más acciones» (···) de la barra.
  const abrirMas = (v: { el: HTMLElement; tick: () => void }) => {
    (v.el.querySelector('.bdj__top .bdj__mas') as HTMLButtonElement).click();
    v.tick();
  };

  it('se pide al abrirlo (no antes) y enseña cifras, comparación y qué hacer', async () => {
    const v = await montar({ config: { reactivar_asistente_min: 0, puede_editar: true } });
    expect(v.getInforme).not.toHaveBeenCalled();
    abrirMas(v);
    boton(v.el, /^Informe$/).click();
    v.tick();
    expect(v.getInforme).toHaveBeenCalledWith(1, 7);
    const texto = v.el.querySelector('.bdj__informe')?.textContent ?? '';
    expect(texto).toContain('199');
    expect(texto).toContain('+99 % frente al periodo anterior');
    expect(texto).toContain('desde la carta digital');
    expect(texto).toContain('14 esperan respuesta ahora');
    expect(texto).toContain('«salchilimon» (8 veces)');
    expect(texto).not.toContain('gasto en IA'); // el negocio no ve lo que le cuesta la IA a EscalApp
  });

  it('30 días vuelve a pedirlo con ese periodo', async () => {
    const v = await montar({ config: { reactivar_asistente_min: 0, puede_editar: true } });
    abrirMas(v);
    boton(v.el, /^Informe$/).click();
    v.tick();
    boton(v.el, /^30 días$/).click();
    v.tick();
    expect(v.getInforme).toHaveBeenLastCalledWith(1, 30);
  });

  it('el super admin ve además el gasto en IA', async () => {
    const v = await montar({
      config: { reactivar_asistente_min: 0, puede_editar: true },
      informeConCosto: true,
    });
    abrirMas(v);
    boton(v.el, /^Informe$/).click();
    v.tick();
    const texto = v.el.querySelector('.bdj__informe')?.textContent ?? '';
    expect(texto).toContain('gasto en IA');
    // Dólares en es-CO, de una sola forma en el panel (rediseño 2026-12): US$1,78.
    expect(texto).toContain('US$1,78');
    expect(texto).toContain('US$7,64');
  });

  it('quien no puede editar el negocio no ve el botón', async () => {
    const v = await montar({ config: { reactivar_asistente_min: 0, puede_editar: false } });
    abrirMas(v);
    expect(boton(v.el, /^Informe$/)).toBeUndefined();
  });
});

describe('Bandeja — la revisión y el informe son ventanas, no paneles en la cabecera', () => {
  // 2026-10-05: como panel dentro de la cabecera (alto fijo) el diagnóstico crecía fuera de la
  // pantalla y no se podía hacer scroll. El cuerpo del modal es el que hace scroll.
  it('«Asistente listo» abre un modal con cuerpo desplazable, fuera de la cabecera', async () => {
    const v = await montar({ config: { reactivar_asistente_min: 0, puede_editar: true } });
    const chip = Array.from(v.el.querySelectorAll('button')).find((b) =>
      /Asistente listo/.test(b.textContent ?? ''),
    ) as HTMLButtonElement;
    chip.click();
    v.tick();

    const dialogo = v.el.querySelector(
      '[role="dialog"][aria-labelledby="bdj-rev-title"]',
    ) as HTMLElement;
    expect(dialogo).toBeTruthy();
    expect(dialogo.closest('.bdj-modal')).toBeTruthy();
    expect(dialogo.closest('.bdj__top')).toBeNull(); // ya no vive en la cabecera
    expect(dialogo.querySelector('.bdj-modal__body')).toBeTruthy();
    expect(v.el.querySelector('.bdj__top .bdj__prep')).toBeNull();
    expect(dialogo.textContent).toContain('Datos del negocio');
    expect(dialogo.textContent).toContain('¿Tu carta está lista para el asistente?');
  });

  it('se cierra con la X y al pulsar fuera', async () => {
    const v = await montar({ config: { reactivar_asistente_min: 0, puede_editar: true } });
    v.fixture.componentInstance.prepAbierta.set(true);
    v.tick();
    (v.el.querySelector('.bdj-modal') as HTMLElement).click();
    v.tick();
    expect(v.el.querySelector('[aria-labelledby="bdj-rev-title"]')).toBeNull();
  });

  it('el informe también es un modal', async () => {
    const v = await montar({ config: { reactivar_asistente_min: 0, puede_editar: true } });
    v.fixture.componentInstance.alternarInforme();
    v.tick();
    const dialogo = v.el.querySelector(
      '[role="dialog"][aria-labelledby="bdj-inf-title"]',
    ) as HTMLElement;
    expect(dialogo).toBeTruthy();
    expect(dialogo.closest('.bdj__top')).toBeNull();
  });
});
