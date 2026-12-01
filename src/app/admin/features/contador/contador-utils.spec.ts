import { nitSinDv } from './mis-empresas/invitaciones/invitaciones.component';
import { describe, test, expect } from 'vitest';
import { diaCorto, fechaHora, paredBogota } from './contador-utils';

/**
 * El desfase de 5 horas del portal (2026-11-30): el backend responde los instantes en ISO UTC y
 * `fechaHora` leía los dígitos de ese texto. Estas pruebas fijan que todo se pinta en hora de
 * Bogotá, sea cual sea la zona del navegador.
 */
describe('contador-utils: fechas en hora de Bogotá', () => {
  test('el pedido de las 23:30 del 30-nov (llega como 04:30Z del 1-dic) sale el 30-nov 23:30', () => {
    expect(fechaHora('2026-12-01T04:30:00.000Z')).toBe('30-nov 23:30');
    expect(diaCorto('2026-12-01T04:30:00.000Z')).toBe('30-nov');
    expect(paredBogota('2026-12-01T04:30:00.000Z')).toEqual({ dia: '2026-11-30', hora: '23:30' });
  });

  test('el caso real de la compartida: caja 15 abierta el 22-sep 20:13', () => {
    // fecha_apertura en la base: 2026-09-22 20:13:46.953 (pared de Bogotá).
    expect(fechaHora('2026-09-23T01:13:46.953Z')).toBe('22-sep 20:13');
  });

  test('un Date y un texto con offset explícito dan lo mismo', () => {
    expect(fechaHora(new Date('2026-12-01T04:30:00Z'))).toBe('30-nov 23:30');
    expect(fechaHora('2026-11-30T23:30:00-05:00')).toBe('30-nov 23:30');
    expect(fechaHora('2026-10-24 18:56:23.642505-05')).toBe('24-oct 18:56');
  });

  test('un día suelto o una hora sin zona ya son de pared y no se mueven', () => {
    expect(diaCorto('2026-11-01')).toBe('01-nov');
    expect(fechaHora('2026-11-01')).toBe('01-nov');
    expect(fechaHora('2026-11-30 23:30')).toBe('30-nov 23:30');
  });

  test('vacío o inválido es una raya', () => {
    expect(fechaHora(null)).toBe('—');
    expect(fechaHora('')).toBe('—');
    expect(fechaHora('no es fecha')).toBe('—');
    expect(diaCorto(undefined)).toBe('—');
  });
});

describe('nitSinDv («Pedir acceso» por NIT)', () => {
  it('quita el dígito de verificación y los separadores', () => {
    expect(nitSinDv('900123456-8')).toBe('900123456');
    expect(nitSinDv('900.123.456-8')).toBe('900123456');
    expect(nitSinDv(' 900123456 ')).toBe('900123456');
  });
});
