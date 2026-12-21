import { computed, signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';

import { BandejaComponent } from './bandeja.component';
import {
  UMBRAL_RESPONDER_PX,
  desplazamientoVisible,
  sueltaResponde,
} from './deslizar-responder.directive';
import { atajoEscrito, respuestaDelAtajo } from './atajo';
import {
  ConversacionBandeja,
  ConversacionBandejaDetalle,
  MensajeBandeja,
} from '../../models/bandeja.models';

/**
 * Lo que la Bandeja de la consola trajo de la de catalogo_app el 2026-12-21: responder citando
 * (botón, doble clic y deslizar), búsqueda en el servidor con resaltado, «visto» del servidor,
 * «/atajo» que no existe, Escape por capas, borrador por conversación y ```mono```. Como en
 * catalogo_app, se llaman los métodos sobre un objeto con el prototipo del componente y señales
 * reales, sin montarlo.
 */
const proto = BandejaComponent.prototype;

function conv(extra: Partial<ConversacionBandeja> = {}): ConversacionBandeja {
  return {
    id_conversacion: 'c1',
    id_negocio: 30,
    estado: 'activa',
    canal: 'whatsapp',
    id_externo: '573001234567',
    creado_en: '2026-11-20T09:00:00Z',
    ultimo_mensaje_en: '2026-11-20T10:00:00Z',
    negocio: null,
    persona: null,
    telefono_e164: null,
    escalada: true,
    ultimo_texto: null,
    reportes: 0,
    ...extra,
  };
}

function msg(extra: Partial<MensajeBandeja> = {}): MensajeBandeja {
  return {
    id_mensaje: 'm1',
    direccion: 'entrante',
    canal: 'whatsapp',
    contenido: '¿Cuánto vale el plan con asistente?',
    estado_entrega: null,
    enviado_en: null,
    entregado_en: null,
    creado_en: '2026-11-20T10:00:00Z',
    citable: true,
    ...extra,
  };
}

function ctxResponder(extra: { abierta?: boolean; bloqueada?: boolean } = {}): BandejaComponent {
  return Object.assign(Object.create(proto), {
    ventanaViva: () => ({ abierta: extra.abierta ?? true }),
    bloqueada: () => extra.bloqueada ?? false,
  }) as BandejaComponent;
}

describe('responder a un mensaje concreto', () => {
  it('se ofrece en uno que ya salió por WhatsApp, con la ventana abierta', () => {
    expect(ctxResponder().sePuedeResponder(msg())).toBe(true);
  });

  it('no sin «citable», con la ventana cerrada, bloqueada o con la burbuja aún subiendo', () => {
    expect(ctxResponder().sePuedeResponder(msg({ citable: false }))).toBe(false);
    expect(ctxResponder().sePuedeResponder(msg({ citable: undefined }))).toBe(false);
    expect(ctxResponder({ abierta: false }).sePuedeResponder(msg())).toBe(false);
    expect(ctxResponder({ bloqueada: true }).sePuedeResponder(msg())).toBe(false);
    expect(ctxResponder().sePuedeResponder(msg({ local: { url: null, estado: 'subiendo' } }))).toBe(
      false,
    );
  });

  it('la cita lleva el texto y quién lo escribió; un botón se cita por lo que decía', () => {
    const c = ctxResponder().citaDe(msg());
    expect(c).toMatchObject({ encontrado: true, id_mensaje: 'm1', direccion: 'entrante' });
    expect(ctxResponder().quienCita(c)).toBe('Cliente');
    const boton = ctxResponder().citaDe(
      msg({ contenido: 'plan_avz', texto_boton: 'Plan Avanzado' }),
    );
    expect(ctxResponder().textoCita(boton)).toBe('Plan Avanzado');
  });

  it('el gesto: 1:1 hasta el umbral, con resistencia después; responde al pasarlo', () => {
    expect(desplazamientoVisible(-20)).toBe(0);
    expect(desplazamientoVisible(30)).toBe(30);
    expect(desplazamientoVisible(UMBRAL_RESPONDER_PX + 40)).toBeLessThan(UMBRAL_RESPONDER_PX + 40);
    expect(sueltaResponde(UMBRAL_RESPONDER_PX, 0)).toBe(true);
    expect(sueltaResponde(20, 0)).toBe(false);
  });

  it('doble clic en la burbuja responde, salvo sobre un enlace, un botón o una foto', () => {
    const elegido: MensajeBandeja[] = [];
    const c = Object.assign(ctxResponder(), { responderA: (m: MensajeBandeja) => elegido.push(m) });
    const ev = (dentroDe: string | null) =>
      ({
        target: { closest: (sel: string) => (dentroDe && sel.includes(dentroDe) ? {} : null) },
        preventDefault: () => undefined,
      }) as unknown as Event;
    c.responderConDobleClic(ev('a'), msg());
    c.responderConDobleClic(ev('img'), msg());
    expect(elegido).toHaveLength(0);
    c.responderConDobleClic(ev(null), msg());
    expect(elegido.map((m) => m.id_mensaje)).toEqual(['m1']);
  });
});

describe('búsqueda en el servidor y «visto» del servidor', () => {
  const ctx = { palabrasBuscadas: () => ['asistente'], sinMarcas: proto.sinMarcas };

  it('la fila enseña el mensaje que coincidió, resaltado; lo nuestro con «Tú:»', () => {
    const c = conv({
      ultimo_texto: 'gracias',
      coincidencia: {
        id_mensaje: 'm9',
        creado_en: '2026-11-10T10:00:00Z',
        direccion: 'saliente',
        texto: 'El plan con *asistente* cuesta $49.999',
      },
    });
    const frag = proto.fragmentoBusqueda.call(ctx, c);
    expect(frag).toMatch(/^Tú: /);
    expect(frag).toContain('<mark class="bdj__marca">asistente</mark>');
    expect(proto.fragmentoBusqueda.call({ ...ctx, palabrasBuscadas: () => [] }, c)).toBeNull();
  });

  it('el recuadro de espera sigue a sin_ver; sin él (backend viejo), a lo del navegador', () => {
    const ctxR = { soloEscaladas: () => false, vistas: () => ({}) };
    expect(proto.recuadroEspera.call(ctxR, conv({ sin_ver: false }))).toBe(false);
    expect(proto.recuadroEspera.call(ctxR, conv({ sin_ver: true }))).toBe(true);
    expect(proto.recuadroEspera.call(ctxR, conv({ escalada: false, ventana_vencida: true }))).toBe(
      false,
    );
    expect(proto.recuadroEspera.call(ctxR, conv({}))).toBe(true);
  });
});

describe('un «/atajo» suelto no se envía (C-06)', () => {
  it('atajoEscrito y respuestaDelAtajo', () => {
    expect(atajoEscrito(' /hols ')).toBe('hols');
    expect(atajoEscrito('Hola /hols')).toBeNull();
    expect(respuestaDelAtajo('HOLA', [{ atajo: '/hola' }])).toEqual({ atajo: '/hola' });
    expect(respuestaDelAtajo('hols', [{ atajo: 'hola' }])).toBeNull();
  });

  function ctx(borrador: string) {
    const responder = vi.fn();
    const usarRapida = vi.fn();
    const c = Object.assign(Object.create(proto), {
      detalle: () => ({ conversacion: { id_conversacion: 'c1', canal: 'whatsapp' } }),
      puedeEnviar: () => true,
      borrador: signal(borrador),
      adjunto: () => null,
      respuestasRapidas: () => [{ id_respuesta: 1, atajo: 'hola', texto: 'Hola {nombre}' }],
      errorEnvio: signal<string | null>(null),
      enviando: signal(false),
      cajaTexto: () => undefined,
      usarRapida,
      service: { responder },
    }) as BandejaComponent;
    return { c, responder, usarRapida };
  }

  it('«/hols» no existe: no sale y se avisa', () => {
    const { c, responder } = ctx('/hols');
    c.enviar();
    expect(responder).not.toHaveBeenCalled();
    expect(c.errorEnvio()).toBe('No existe la respuesta rápida /hols.');
  });

  it('«/hola» existe: pone su texto en la caja, sin enviar', () => {
    const { c, responder, usarRapida } = ctx('/hola');
    c.enviar();
    expect(responder).not.toHaveBeenCalled();
    expect(usarRapida).toHaveBeenCalledWith(expect.objectContaining({ atajo: 'hola' }));
  });
});

// Un objeto suelto: las señales de solo lectura del componente se ponen a mano.
type Ctx = any; // eslint-disable-line @typescript-eslint/no-explicit-any

function nuevo(): Ctx {
  const ctx = Object.create(proto) as Ctx;
  Object.assign(ctx, {
    platformId: 'server',
    visorDialogo: signal(undefined),
    visorId: signal(null),
    campoBusqueda: signal(undefined),
    gestionRapidas: signal(false),
    confirmandoBloqueo: signal(false),
    motivoBloqueo: signal(''),
    errorBloqueo: signal(null),
    menu: { abierto: signal(null) },
    emojisAbierto: signal(false),
    rapidasAbierto: signal(false),
    rapidasDescartadas: signal<string | null>(null),
    rapidaMarcada: signal(0),
    borrador: signal(''),
    borradores: signal<Record<string, string>>({}),
    busqueda: signal(''),
    abierta: signal<string | null>(null),
    enviando: signal(false),
    respondiendoA: signal<MensajeBandeja | null>(null),
    adjunto: signal(null),
    archivos: signal({}),
    locales: signal([]),
    detalle: signal<ConversacionBandejaDetalle | null>(null),
    estadoDetalle: signal('idle'),
    errorEnvio: signal(null),
    hayAnteriores: signal(false),
    conversaciones: signal<ConversacionBandeja[]>([]),
    soloEscaladas: signal(false),
    vistas: signal<Record<string, string>>({}),
    entradaHistorial: false,
    cargarHilo: vi.fn(),
  });
  ctx['mostrandoRapidas'] = computed(() => ctx['rapidasAbierto']());
  return ctx;
}

function escape(extra: Partial<KeyboardEvent> = {}): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
  for (const [k, v] of Object.entries(extra)) Object.defineProperty(ev, k, { value: v });
  return ev;
}

describe('Escape: una capa por vez', () => {
  it('sin nada encima, cierra el chat', () => {
    const ctx = nuevo();
    ctx.abierta.set('c1');
    ctx.alEscape(escape());
    expect(ctx.abierta()).toBeNull();
  });

  it('primero emojis, luego la cita, luego el chat', () => {
    const ctx = nuevo();
    ctx.abierta.set('c1');
    ctx.emojisAbierto.set(true);
    ctx.respondiendoA.set(msg());
    ctx.alEscape(escape());
    expect(ctx.emojisAbierto()).toBe(false);
    expect(ctx.respondiendoA()).not.toBeNull();
    ctx.alEscape(escape());
    expect(ctx.respondiendoA()).toBeNull();
    expect(ctx.abierta()).toBe('c1');
    ctx.alEscape(escape());
    expect(ctx.abierta()).toBeNull();
  });

  it('no hace nada si otro ya lo usó, componiendo con IME, con una ventana o el menú abiertos', () => {
    for (const preparar of [
      (c: Ctx) => c.gestionRapidas.set(true),
      (c: Ctx) => c.confirmandoBloqueo.set(true),
      (c: Ctx) => c.menu.abierto.set({ id: 1, top: 0, left: 0, arriba: false }),
    ]) {
      const ctx = nuevo();
      ctx.abierta.set('c1');
      preparar(ctx);
      ctx.alEscape(escape());
      expect(ctx.abierta()).toBe('c1');
    }
    const ctx = nuevo();
    ctx.abierta.set('c1');
    const usado = escape();
    usado.preventDefault();
    ctx.alEscape(usado);
    ctx.alEscape(escape({ isComposing: true }));
    expect(ctx.abierta()).toBe('c1');
  });

  it('con un adjunto o enviando, no cierra el chat', () => {
    const ctx = nuevo();
    ctx.abierta.set('c1');
    ctx.adjunto.set({});
    ctx.alEscape(escape());
    expect(ctx.abierta()).toBe('c1');
  });
});

describe('borrador por conversación', () => {
  it('cerrar guarda lo escrito; al volver a abrirla, vuelve, y cada una tiene el suyo', () => {
    const ctx = nuevo();
    ctx.abierta.set('c1');
    ctx.borrador.set('Te escribo en un');
    ctx.cerrar();
    expect(ctx.borradorDe('c1')).toBe('Te escribo en un');
    expect(ctx.borradorDe('c2')).toBe('');
  });
});

describe('lista y archivos', () => {
  it('la hora de la fila como WhatsApp: hora hoy, «Ayer», día de la semana y fecha', () => {
    const ahora = new Date(2026, 11, 21, 15, 0).getTime();
    const ctx = { ahora: () => ahora };
    const en = (d: Date) => conv({ ultimo_mensaje_en: d.toISOString() });
    expect(proto.fechaLista.call(ctx, en(new Date(2026, 11, 21, 9, 5)))).toBe('09:05');
    expect(proto.fechaLista.call(ctx, en(new Date(2026, 11, 20, 22, 0)))).toBe('Ayer');
    expect(proto.fechaLista.call(ctx, en(new Date(2026, 11, 17, 10, 0)))).toBe('Jue');
    expect(proto.fechaLista.call(ctx, en(new Date(2026, 10, 2, 10, 0)))).toBe('02/11');
  });

  it('«Reintentar» solo si el archivo falló por la red, no si caducó en WhatsApp', () => {
    const ctx = {
      archivos: () => ({
        a: { estado: 'error', mensaje: 'x', reintentable: true },
        b: { estado: 'error', mensaje: 'x', reintentable: false },
      }),
    };
    expect(proto.puedeReintentarArchivo.call(ctx, msg({ id_mensaje: 'a' }))).toBe(true);
    expect(proto.puedeReintentarArchivo.call(ctx, msg({ id_mensaje: 'b' }))).toBe(false);
  });
});

describe('modo ensayo', () => {
  it('una sugerencia no se puede citar y «Usar» la pone en la caja', () => {
    expect(ctxResponder().sePuedeResponder(msg({ origen: 'ensayo', direccion: 'saliente' }))).toBe(
      false,
    );
    const ctx = { borrador: signal(''), cajaTexto: () => undefined };
    proto.usarSugerencia.call(ctx, msg({ origen: 'ensayo', contenido: 'Claro, te ayudo' }));
    expect(ctx.borrador()).toBe('Claro, te ayudo');
    proto.usarSugerencia.call(ctx, msg({ origen: 'asistente', contenido: 'otra' }));
    expect(ctx.borrador()).toBe('Claro, te ayudo');
  });

  it('cambiar la hora de regreso conserva el ensayo', () => {
    const pausarAsistente = vi.fn(() => ({ subscribe: () => undefined }));
    const c = Object.assign(Object.create(proto), {
      config: signal({ id_negocio: 30, asistente_pausado: true, asistente_ensayo: true }),
      pausado: () => true,
      puedeActivar: () => true,
      enEnsayo: () => true,
      cambiandoPausa: signal(false),
      regresoElegido: signal(''),
      service: { pausarAsistente },
    }) as BandejaComponent;
    c.ponerRegreso('1h');
    expect(pausarAsistente).toHaveBeenCalledWith(30, true, expect.any(String), true);
    c.cambiandoPausa.set(false);
    c.ponerRegreso('nunca');
    expect(pausarAsistente).toHaveBeenLastCalledWith(30, true, null, true);
  });
});

describe('formato de WhatsApp', () => {
  it('```mono``` sale en monoespaciado y sin otras marcas dentro', () => {
    const html = proto.formatoWhatsapp('Código: ```*no negrita*``` y *sí*');
    expect(html).toContain('<code class="bdj__mono">*no negrita*</code>');
    expect(html).toContain('<strong>sí</strong>');
  });
});
