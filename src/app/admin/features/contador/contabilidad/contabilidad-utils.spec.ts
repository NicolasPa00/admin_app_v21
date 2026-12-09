import { describe, it, expect } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';

import {
  LineaFormulario,
  corteSugerido,
  cuadreDeSaldos,
  problemaDeArchivo,
  textoFilas,
  aCentavos,
  aTexto,
  bytesABase64,
  errorDeContabilidad,
  esDia,
  fechaContable,
  formatoMonto,
  largoDeHija,
  leerMonto,
  lineaDesdeServidor,
  lineaNueva,
  montoOVacio,
  nivelDeCodigo,
  problemasDeLinea,
  rangoDelPeriodo,
  totalesDe,
} from './contabilidad-utils';
import { Cuenta, LineaComprobante } from './contabilidad.models';

const linea = (debito: string, credito: string, extra: Partial<LineaFormulario> = {}) => ({
  ...lineaNueva(),
  id_cuenta: 1,
  debito,
  credito,
  ...extra,
});

const cuenta = (extra: Partial<Cuenta> = {}): Cuenta => ({
  id_cuenta: 1,
  codigo: '11050501',
  nombre: 'Caja general',
  naturaleza: 'D',
  nivel: 5,
  id_padre: null,
  es_movimiento: true,
  exige_tercero: false,
  exige_centro_costo: false,
  estado: 'A',
  ...extra,
});

describe('dinero en centavos', () => {
  it('lee los montos del servidor en centavos exactos', () => {
    expect(aCentavos('1234.50')).toBe(123450n);
    expect(aCentavos('0.1')).toBe(10n);
    expect(aCentavos('-10.00')).toBe(-1000n);
    expect(aCentavos(null)).toBe(0n);
    expect(aCentavos('1,5')).toBe(0n);
  });

  it('0,10 + 0,20 da 0,30 exacto (donde Number da 0,30000000000000004)', () => {
    const t = totalesDe([linea('0,10', ''), linea('0,20', ''), linea('', '0,30')]);
    expect(t.debitos).toBe(30n);
    expect(t.creditos).toBe(30n);
    expect(t.diferencia).toBe(0n);
    expect(aTexto(t.debitos)).toBe('0.30');
  });

  it('no pierde precisión con montos grandes', () => {
    const grande = '9.999.999.999.999.999,99';
    expect(leerMonto(grande)).toBe(999999999999999999n);
    const t = totalesDe([linea(grande, ''), linea('', grande)]);
    expect(t.cuadra).toBe(true);
    expect(aTexto(t.debitos)).toBe('9999999999999999.99');
  });

  it('entiende lo que escribe la contadora (miles con punto, decimales con coma)', () => {
    expect(leerMonto('1.250.000')).toBe(125000000n);
    expect(leerMonto('1.250.000,5')).toBe(125000050n);
    expect(leerMonto('$ 1.250.000,50')).toBe(125000050n);
    expect(leerMonto('1250000.50')).toBe(125000050n);
    expect(leerMonto('12.5')).toBe(1250n);
    expect(leerMonto('1.234')).toBe(123400n);
    expect(leerMonto('')).toBe(0n);
    expect(leerMonto('  ')).toBe(0n);
  });

  it('rechaza lo que no es un valor con máximo dos decimales', () => {
    expect(leerMonto('1,234')).toBeNull();
    expect(leerMonto('abc')).toBeNull();
    expect(leerMonto('1.2.3')).toBeNull();
    expect(leerMonto('1,2,3')).toBeNull();
    expect(leerMonto('-5')).toBeNull();
    expect(leerMonto('1e5')).toBeNull();
    expect(leerMonto('99999999999999999999')).toBeNull();
  });

  it('formatea con miles y dos decimales, y deja el cero vacío en débito y crédito', () => {
    expect(formatoMonto(125000050n)).toBe('1.250.000,50');
    expect(formatoMonto('-1500.00')).toBe('-1.500,00');
    expect(formatoMonto('0.00')).toBe('0,00');
    expect(montoOVacio('0.00')).toBe('');
    expect(montoOVacio('25.00')).toBe('25,00');
  });

  it('aTexto y aCentavos son inversas', () => {
    for (const c of [0n, 1n, 99n, 100n, 123456789n, -4550n]) {
      expect(aCentavos(aTexto(c))).toBe(c);
    }
  });
});

describe('cuadre del comprobante', () => {
  it('cuadra con débitos = créditos, más de cero y al menos dos líneas con valor', () => {
    expect(totalesDe([linea('100', ''), linea('', '100')]).cuadra).toBe(true);
    expect(totalesDe([linea('100', ''), linea('', '99,99')]).cuadra).toBe(false);
    expect(totalesDe([linea('', ''), linea('', '')]).cuadra).toBe(false);
    expect(totalesDe([linea('100', '')]).cuadra).toBe(false);
  });

  it('la diferencia es débitos menos créditos', () => {
    const t = totalesDe([linea('150.000', ''), linea('', '100.000')]);
    expect(t.diferencia).toBe(5000000n);
    expect(t.lineasConValor).toBe(2);
  });

  it('un valor ilegible cuenta como cero en el total (y lo señala la línea)', () => {
    const l = linea('abc', '');
    expect(totalesDe([l]).debitos).toBe(0n);
    expect(problemasDeLinea(l, cuenta())).toContain(
      'El débito no es un valor válido (máximo dos decimales).',
    );
  });
});

describe('problemas de una línea', () => {
  it('una línea vacía no tiene problemas', () => {
    expect(problemasDeLinea(lineaNueva(), null)).toEqual([]);
  });

  it('pide la cuenta, y un valor en un solo lado', () => {
    expect(problemasDeLinea(linea('10', '', { id_cuenta: null }), null)).toContain(
      'Elige la cuenta.',
    );
    expect(problemasDeLinea(linea('10', '10'), cuenta())).toContain(
      'Escribe el valor en el débito o en el crédito, no en los dos.',
    );
    expect(problemasDeLinea(linea('', ''), cuenta())).toContain(
      'Escribe el valor en el débito o en el crédito.',
    );
  });

  it('respeta lo que exige la cuenta: tercero y centro de costo', () => {
    const exigente = cuenta({ exige_tercero: true, exige_centro_costo: true });
    const p = problemasDeLinea(linea('10', ''), exigente);
    expect(p).toContain('Esta cuenta pide el tercero.');
    expect(p).toContain('Esta cuenta pide el centro de costo.');
    expect(
      problemasDeLinea(linea('10', '', { id_tercero: 3, id_centro_costo: 4 }), exigente),
    ).toEqual([]);
  });

  it('no acepta cuentas mayores ni inactivas', () => {
    expect(problemasDeLinea(linea('10', ''), cuenta({ es_movimiento: false }))).toHaveLength(1);
    expect(problemasDeLinea(linea('10', ''), cuenta({ estado: 'I' }))).toHaveLength(1);
  });

  it('una línea del servidor vuelve al formulario con el formato de pantalla', () => {
    const l = lineaDesdeServidor({
      id_cuenta: 7,
      id_tercero: null,
      id_centro_costo: 2,
      debito: '0.00',
      credito: '1500000.00',
      detalle: null,
    } as LineaComprobante);
    expect(l).toMatchObject({ id_cuenta: 7, debito: '', credito: '1.500.000,00', detalle: '' });
    expect(leerMonto(l.credito)).toBe(150000000n);
  });
});

describe('fechas y códigos', () => {
  it('el rango de un periodo va del primero al último día del mes', () => {
    expect(rangoDelPeriodo('2026-02')).toEqual({ desde: '2026-02-01', hasta: '2026-02-28' });
    expect(rangoDelPeriodo('2028-02')).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' });
    expect(rangoDelPeriodo('2026-12')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
  });

  it('valida días reales del calendario', () => {
    expect(esDia('2026-12-04')).toBe(true);
    expect(esDia('2026-02-30')).toBe(false);
    expect(esDia('04/12/2026')).toBe(false);
    expect(fechaContable('2026-12-04')).toBe('04-dic-2026');
  });

  it('nivel y largo de las cuentas del PUC', () => {
    expect(nivelDeCodigo('1')).toBe(1);
    expect(nivelDeCodigo('11')).toBe(2);
    expect(nivelDeCodigo('1105')).toBe(3);
    expect(nivelDeCodigo('110505')).toBe(4);
    expect(nivelDeCodigo('11050501')).toBe(5);
    expect(nivelDeCodigo('110')).toBeNull();
    expect(nivelDeCodigo('1105050')).toBeNull();
    expect(largoDeHija('1105')).toBe(6);
    expect(largoDeHija('110505')).toBe(8);
    expect(largoDeHija('11050501')).toBe(10);
  });

  it('pasa bytes a base64 (el archivo del PUC viaja así)', () => {
    const bytes = new TextEncoder().encode('codigo;nombre\n1105;Caja');
    expect(atob(bytesABase64(bytes))).toBe('codigo;nombre\n1105;Caja');
  });
});

describe('errores del servidor', () => {
  const http = (status: number, cuerpo: unknown) =>
    new HttpErrorResponse({ status, error: cuerpo });

  it('dice el descuadre en palabras de la contadora', () => {
    const e = errorDeContabilidad(
      http(422, { success: false, message: 'Descuadrado', code: 'CONTA_DESCUADRADO' }),
      'x',
    );
    expect(e.code).toBe('CONTA_DESCUADRADO');
    expect(e.message).toMatch(/no cuadra/);
  });

  it('el soporte sin impersonar sabe por qué no puede escribir', () => {
    const e = errorDeContabilidad(
      http(403, { success: false, message: 'x', code: 'CONTADOR_EMISION_SOPORTE' }),
      'x',
    );
    expect(e.message).toMatch(/impersonando/);
  });

  it('respeta el mensaje concreto del servidor cuando ya dice qué pasó', () => {
    const e = errorDeContabilidad(
      http(409, {
        success: false,
        message: 'Ya existe la cuenta 110505.',
        code: 'CONTA_CUENTA_EXISTE',
      }),
      'x',
    );
    expect(e.message).toBe('Ya existe la cuenta 110505.');
  });

  it('un 400 de validación trae el motivo de la primera regla', () => {
    const e = errorDeContabilidad(
      http(400, {
        success: false,
        message: 'Datos inválidos',
        errors: [{ msg: 'Escribe el motivo (10 a 300 caracteres)' }],
      }),
      'x',
    );
    expect(e.message).toBe('Escribe el motivo (10 a 300 caracteres)');
  });

  it('conserva los errores por fila de la importación', () => {
    const e = errorDeContabilidad(
      http(422, {
        success: false,
        message: 'El archivo tiene 1 fila(s) con error',
        code: 'CONTA_IMPORTACION_CON_ERRORES',
        data: { errores: [{ fila: 3, codigo: '11x', mensaje: 'Código inválido' }] },
      }),
      'x',
    );
    expect((e.data as { errores: unknown[] }).errores).toHaveLength(1);
  });

  it('sin conexión lo dice así', () => {
    expect(errorDeContabilidad(http(0, null), 'x').message).toMatch(/conexión/);
  });
});

describe('C1: importadores y saldos iniciales', () => {
  it('problemaDeArchivo: tipo, vacío, .xls antiguo y tamaño', () => {
    expect(problemaDeArchivo({ name: 'saldos.xlsx', size: 1000 }, 'x')).toBeNull();
    expect(problemaDeArchivo({ name: 'SALDOS.CSV', size: 10 }, 'x')).toBeNull();
    expect(problemaDeArchivo({ name: 'saldos.xls', size: 10 }, 'x')).toMatch(/\.xls antiguo/);
    expect(problemaDeArchivo({ name: 'saldos.pdf', size: 10 }, 'x')).toMatch(
      /Excel \(\.xlsx\) o CSV/,
    );
    expect(problemaDeArchivo({ name: 'a.csv', size: 0 }, 'x')).toBe('El archivo está vacío.');
    expect(problemaDeArchivo({ name: 'a.csv', size: 1_500_001 }, 'cuenta y saldo')).toBe(
      'El archivo pasa de 1,5 MB. Quita las columnas que no son cuenta y saldo.',
    );
  });

  it('cuadreDeSaldos: al centavo, con el lado que sobra', () => {
    expect(cuadreDeSaldos({ debitos: '10070300.80', creditos: '10070300.80' })).toEqual({
      cuadra: true,
      diferencia: '0,00',
      sobra: null,
    });
    expect(cuadreDeSaldos({ debitos: '1.30', creditos: '60.05' })).toEqual({
      cuadra: false,
      diferencia: '58,75',
      sobra: 'créditos',
    });
    // 0,30 exacto, no 0,30000000000000004.
    expect(cuadreDeSaldos({ debitos: '1000000.30', creditos: '1000000.00' })).toEqual({
      cuadra: false,
      diferencia: '0,30',
      sobra: 'débitos',
    });
  });

  it('textoFilas y corteSugerido', () => {
    expect(textoFilas([4])).toBe('Fila 4');
    expect(textoFilas([2, 9])).toBe('Filas 2 y 9');
    expect(textoFilas([2, 5, 9])).toBe('Filas 2, 5 y 9');
    expect(corteSugerido('2026-12-04')).toBe('2026-11-30');
    expect(corteSugerido('2026-01-15')).toBe('2025-12-31');
    expect(corteSugerido('2028-03-01')).toBe('2028-02-29');
  });
});
