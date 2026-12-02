import { describe, it, expect } from 'vitest';

import {
  MOTIVOS,
  agregarSinRepetir,
  estadoEnPalabras,
  filtrarAvisos,
  formatearSegundos,
  interpretarLatencia,
  montoNumero,
  motivoEnPalabras,
  validarCorreo,
  validarCuenta,
  validarTitular,
} from './pagos-verificados.logic';
import { AvisoPago } from '../../models/pagos-verificados.models';

/** La lista del contrato (`totem-pagos-api.md`, al final). Si el backend suma uno, se suma aquí. */
const MOTIVOS_DEL_CONTRATO = [
  'DKIM_INVALIDO',
  'FIRMA_NO_ACEPTADA',
  'DKIM_ERROR',
  'SIN_NEGOCIO',
  'NEGOCIO_AMBIGUO',
  'DESTINATARIO_NO_AUTORIZADO',
  'REENVIO_NO_AUTORIZADO',
  'CUENTA_NO_AUTORIZADA',
  'TITULAR_NO_AUTORIZADO',
  'SIN_DESTINO',
  'SIN_LEER',
  'AVISO_VIEJO',
  'CODIGO_REENVIO',
  'CORREO_DE_GOOGLE',
  'VARIOS_COBROS',
  'PAGO_TARDIO',
  'COBRO_CANCELADO',
  'PAQUETE_NO_AUTORIZADO',
  'NO_ES_ABONO',
  'FECHA_FUTURA',
  'SIN_FECHA',
];

describe('motivoEnPalabras', () => {
  it('traduce todos los motivos del contrato, sin dejar el código a la vista', () => {
    for (const m of MOTIVOS_DEL_CONTRATO) {
      const texto = motivoEnPalabras(m);
      expect(MOTIVOS[m], m).toBeTruthy();
      expect(texto).not.toContain(m);
    }
    expect(Object.keys(MOTIVOS).sort()).toEqual([...MOTIVOS_DEL_CONTRATO].sort());
  });

  it('null es un aviso bueno', () => {
    expect(motivoEnPalabras(null)).toMatch(/^Bien/);
    expect(motivoEnPalabras(undefined)).toMatch(/^Bien/);
  });

  it('un motivo nuevo no rompe: se enseña con su código', () => {
    expect(motivoEnPalabras('ALGO_NUEVO')).toBe('Motivo sin traducir (ALGO_NUEVO).');
  });

  it('explica a qué campo ir en los rechazos de configuración', () => {
    expect(motivoEnPalabras('CUENTA_NO_AUTORIZADA')).toMatch(/4 dígitos/);
    expect(motivoEnPalabras('TITULAR_NO_AUTORIZADO')).toMatch(/Titulares/);
  });
});

describe('estadoEnPalabras', () => {
  it('traduce los cuatro estados y deja pasar uno desconocido', () => {
    expect(estadoEnPalabras('CONCILIADO')).toBe('Concilió un cobro');
    expect(estadoEnPalabras('LIBRE')).toBe('Sin cobro');
    expect(estadoEnPalabras(null)).toBe('—');
    expect(estadoEnPalabras('OTRO')).toBe('OTRO');
  });
});

describe('interpretarLatencia', () => {
  it('sin avisos → sin datos', () => {
    expect(
      interpretarLatencia({ avisos: 0, p50_seg: null, p90_seg: null, max_seg: null }).nivel,
    ).toBe('sin-datos');
    expect(interpretarLatencia(null).nivel).toBe('sin-datos');
  });

  it('p90 por debajo de 30 s → apto', () => {
    const l = interpretarLatencia({ avisos: 40, p50_seg: 8, p90_seg: 22, max_seg: 70 });
    expect(l.nivel).toBe('apto');
    expect(l.texto).toContain('22 s');
    expect(l.texto).not.toContain('Ojo');
  });

  it('justo 30 s ya no es apto', () => {
    expect(interpretarLatencia({ avisos: 40, p50_seg: 10, p90_seg: 30, max_seg: 50 }).nivel).toBe(
      'no-apto',
    );
  });

  it('mediana rápida pero cola lenta → no apto y lo dice', () => {
    const l = interpretarLatencia({ avisos: 40, p50_seg: 12, p90_seg: 95, max_seg: 300 });
    expect(l.nivel).toBe('no-apto');
    expect(l.texto).toContain('1 min 35 s');
    expect(l.texto).toContain('1 de cada 10');
  });

  it('avisa cuando la muestra es pequeña', () => {
    const l = interpretarLatencia({ avisos: 1, p50_seg: 5, p90_seg: 5, max_seg: 5 });
    expect(l.nivel).toBe('apto');
    expect(l.texto).toContain('solo 1 aviso,');
  });
});

describe('formatearSegundos', () => {
  it('segundos, minutos y horas', () => {
    expect(formatearSegundos(12)).toBe('12 s');
    expect(formatearSegundos('59.6')).toBe('1 min');
    expect(formatearSegundos(95)).toBe('1 min 35 s');
    expect(formatearSegundos(3660)).toBe('1 h 1 min');
    expect(formatearSegundos(null)).toBe('—');
    expect(formatearSegundos('x')).toBe('—');
  });
});

describe('validarCuenta', () => {
  it('acepta 4 dígitos, también con adornos', () => {
    expect(validarCuenta('1234')).toEqual({ ok: true, valor: '1234', error: null });
    expect(validarCuenta('•••• 5678').valor).toBe('5678');
    expect(validarCuenta('*0042').ok).toBe(true);
  });

  it('rechaza el número completo y sugiere los últimos 4', () => {
    const v = validarCuenta('123-456789-01');
    expect(v.ok).toBe(false);
    expect(v.error).toContain('8901');
  });

  it('rechaza menos de 4 y el vacío', () => {
    expect(validarCuenta('123').ok).toBe(false);
    expect(validarCuenta('abc').ok).toBe(false);
    expect(validarCuenta('').error).toMatch(/4 dígitos/);
  });
});

describe('validarCorreo y validarTitular', () => {
  it('normaliza el correo a minúsculas y lo valida', () => {
    expect(validarCorreo('  Dueno@Gmail.COM ')).toEqual({
      ok: true,
      valor: 'dueno@gmail.com',
      error: null,
    });
    expect(validarCorreo('dueno@gmail').ok).toBe(false);
  });

  it('respeta la escritura del titular y solo quita espacios de más', () => {
    expect(validarTitular('  María   José ').valor).toBe('María José');
    expect(validarTitular('ab').ok).toBe(false);
  });
});

describe('agregarSinRepetir', () => {
  it('no repite (sin mayúsculas) ni pasa del máximo', () => {
    expect(agregarSinRepetir(['a@b.co'], 'A@B.CO', 10)).toEqual(['a@b.co']);
    expect(agregarSinRepetir(['1', '2'], '3', 2)).toEqual(['1', '2']);
    expect(agregarSinRepetir([], '1234', 10)).toEqual(['1234']);
  });
});

describe('filtrarAvisos y montoNumero', () => {
  const aviso = (id: number, autentico: boolean): AvisoPago =>
    ({ id_aviso: id, autentico, recibido_en: '2026-12-01T10:00:00' }) as AvisoPago;
  const lista = [aviso(1, true), aviso(2, false), aviso(3, true)];

  it('filtra por autenticidad', () => {
    expect(filtrarAvisos(lista, 'todos').length).toBe(3);
    expect(filtrarAvisos(lista, 'autenticos').map((a) => a.id_aviso)).toEqual([1, 3]);
    expect(filtrarAvisos(lista, 'rechazados').map((a) => a.id_aviso)).toEqual([2]);
  });

  it('el numeric de Postgres llega como texto', () => {
    expect(montoNumero('35000.00')).toBe(35000);
    expect(montoNumero(null)).toBeNull();
    expect(montoNumero('')).toBeNull();
  });
});
