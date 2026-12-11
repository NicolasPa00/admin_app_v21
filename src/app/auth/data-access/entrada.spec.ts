import { describe, expect, it } from 'vitest';

import {
  NegocioEntrada,
  RUTA_PANEL,
  apiDelModulo,
  appDeVuelta,
  decidirEntrada,
  destinoCuenta,
  esRutaInterna,
  ordenarPorUltimo,
} from './entrada';

const ACTIVO = { estado: 'ACTIVO' as const, fecha_inicio: null, fecha_fin: null };
const VENCIDO = { estado: 'VENCIDO' as const, fecha_inicio: null, fecha_fin: '2026-01-01' };

function negocio(id: number, modulo: string | null, extra: Partial<NegocioEntrada> = {}) {
  return { id_negocio: id, nombre: `N${id}`, modulo, plan: ACTIVO, ...extra } as NegocioEntrada;
}

describe('apiDelModulo', () => {
  it('conoce las cuatro apps desplegadas, sin importar mayúsculas ni espacios', () => {
    expect(apiDelModulo('RESTAURANTE')).toBe('restaurante');
    expect(apiDelModulo(' celulares ')).toBe('celulares');
    expect(apiDelModulo('Reserva')).toBe('reserva');
    expect(apiDelModulo('GIMNASIO')).toBe('gym');
  });

  it('un módulo sin app propia (parqueadero, tienda, eventos) no tiene destino', () => {
    expect(apiDelModulo('PARQUEADERO')).toBeNull();
    expect(apiDelModulo('TIENDA')).toBeNull();
    expect(apiDelModulo('EVENTOS')).toBeNull();
    expect(apiDelModulo(null)).toBeNull();
  });
});

describe('decidirEntrada', () => {
  it('sin negocios, al panel', () => {
    expect(decidirEntrada([], null)).toEqual({ tipo: 'panel' });
  });

  it('un solo negocio con app: salta a esa app', () => {
    const d = decidirEntrada([negocio(12, 'RESTAURANTE')], null);
    expect(d).toMatchObject({ tipo: 'saltar', modulo: 'restaurante', negocio: { id_negocio: 12 } });
  });

  it('varios negocios del MISMO módulo: salta, al último elegido si es de ahí', () => {
    const lista = [negocio(10, 'RESTAURANTE'), negocio(12, 'RESTAURANTE')];
    expect(decidirEntrada(lista, null)).toMatchObject({ negocio: { id_negocio: 10 } });
    expect(decidirEntrada(lista, 12)).toMatchObject({
      tipo: 'saltar',
      negocio: { id_negocio: 12 },
    });
    // Un «último» que ya no es suyo no estorba.
    expect(decidirEntrada(lista, 999)).toMatchObject({ negocio: { id_negocio: 10 } });
  });

  it('salta al primero que puede entrar; si ninguno puede, al panel (donde está «Elegir plan»)', () => {
    const lista = [negocio(10, 'RESTAURANTE', { plan: VENCIDO }), negocio(12, 'RESTAURANTE')];
    expect(decidirEntrada(lista, 10)).toMatchObject({ negocio: { id_negocio: 12 } });
    expect(decidirEntrada([negocio(10, 'RESTAURANTE', { plan: null })], null)).toEqual({
      tipo: 'panel',
    });
  });

  it('sin dato del plan no se bloquea: decide la app', () => {
    const d = decidirEntrada([negocio(33, 'CELULARES', { plan: undefined })], null);
    expect(d).toMatchObject({ tipo: 'saltar', modulo: 'celulares' });
  });

  it('módulos distintos: pregunta, con el último elegido primero', () => {
    const lista = [negocio(12, 'RESTAURANTE'), negocio(33, 'CELULARES'), negocio(10, 'RESERVA')];
    const d = decidirEntrada(lista, 33);
    expect(d.tipo).toBe('elegir');
    if (d.tipo === 'elegir') expect(d.negocios.map((n) => n.id_negocio)).toEqual([33, 12, 10]);
  });

  it('un negocio sin app junto a uno con app también pregunta (son dos destinos)', () => {
    const d = decidirEntrada([negocio(12, 'RESTAURANTE'), negocio(5, 'PARQUEADERO')], null);
    expect(d.tipo).toBe('elegir');
  });

  it('solo negocios sin app: al panel', () => {
    expect(decidirEntrada([negocio(5, 'PARQUEADERO')], null)).toEqual({ tipo: 'panel' });
  });
});

describe('ordenarPorUltimo', () => {
  it('no cambia el orden si el último ya va primero o no está', () => {
    const lista = [negocio(1, 'RESTAURANTE'), negocio(2, 'CELULARES')];
    expect(ordenarPorUltimo(lista, 1).map((n) => n.id_negocio)).toEqual([1, 2]);
    expect(ordenarPorUltimo(lista, null).map((n) => n.id_negocio)).toEqual([1, 2]);
  });
});

describe('destinoCuenta (ruta neutral /cuenta/...)', () => {
  it('en la fase 1 todo resuelve a /admin', () => {
    expect(destinoCuenta('pagos')).toBe('/admin/mis-pagos');
    expect(destinoCuenta('facturacion')).toBe('/admin/facturacion');
    expect(destinoCuenta('contador')).toBe('/admin/mi-contador');
    expect(destinoCuenta('whatsapp')).toBe('/admin/whatsapp');
    expect(destinoCuenta('bandeja')).toBe('/admin/bandeja');
    expect(destinoCuenta('Configuracion')).toBe('/admin/configuracion');
  });

  it('sin sección o con una desconocida, al inicio del panel', () => {
    expect(destinoCuenta(null)).toBe(RUTA_PANEL);
    expect(destinoCuenta('')).toBe(RUTA_PANEL);
    expect(destinoCuenta('no-existe')).toBe(RUTA_PANEL);
  });
});

describe('appDeVuelta (vuelta de Wompi a la «Mis pagos» de una app)', () => {
  it('reconoce restaurante y celulares, sin importar mayúsculas ni espacios', () => {
    expect(appDeVuelta('pagos', 'restaurante')).toBe('restaurante');
    expect(appDeVuelta('Pagos', ' CELULARES ')).toBe('celulares');
  });

  it('solo en la sección pagos', () => {
    expect(appDeVuelta('facturacion', 'restaurante')).toBeNull();
    expect(appDeVuelta(null, 'restaurante')).toBeNull();
  });

  it('una app desconocida o vacía no es vuelta (manda destinoCuenta)', () => {
    expect(appDeVuelta('pagos', 'gym')).toBeNull();
    expect(appDeVuelta('pagos', '')).toBeNull();
    expect(appDeVuelta('pagos', null)).toBeNull();
    expect(appDeVuelta('pagos', '//otro.com')).toBeNull();
  });
});

describe('esRutaInterna', () => {
  it('acepta rutas del sitio y rechaza las que salen de él', () => {
    expect(esRutaInterna('/admin/mis-pagos?negocio=1')).toBe(true);
    expect(esRutaInterna('//otro.com')).toBe(false);
    expect(esRutaInterna('/\\otro.com')).toBe(false);
    expect(esRutaInterna('https://otro.com')).toBe(false);
    expect(esRutaInterna(null)).toBe(false);
  });
});
