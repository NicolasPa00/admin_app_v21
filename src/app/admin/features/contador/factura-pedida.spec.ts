import { describe, test, expect } from 'vitest';
import {
  CATEGORIAS_FACTURA,
  categoriaValida,
  ordenarAlertas,
  selloFactura,
} from './contador-utils';

/**
 * «Ventas sin documento» por lo que se decidió de la factura al cobrar (seguro de las facturas
 * pedidas, 2026-12-09): Se pidió y no se creó · Se cobró sin factura · Sin dato.
 */
describe('seguro de las facturas pedidas en el portal', () => {
  test('la categoría de la URL solo vale si es una de las tres', () => {
    expect(CATEGORIAS_FACTURA).toEqual(['PEDIDA', 'SIN_FACTURA', 'SIN_DATO']);
    expect(categoriaValida('PEDIDA')).toBe('PEDIDA');
    expect(categoriaValida('SIN_DATO')).toBe('SIN_DATO');
    expect(categoriaValida('pedida')).toBeNull();
    expect(categoriaValida('')).toBeNull();
    expect(categoriaValida(null)).toBeNull();
  });

  test('pedida sin ningún documento = sello rojo; pedida con un documento que no vale = aviso', () => {
    expect(selloFactura({ categoria: 'PEDIDA', pedida_sin_documento: true })).toEqual({
      texto: 'Se pidió y no se creó',
      tono: 'error',
    });
    expect(selloFactura({ categoria: 'PEDIDA', pedida_sin_documento: false }).tono).toBe('aviso');
  });

  test('sin factura es neutro y sin dato va apagado (también si el backend no manda categoría)', () => {
    expect(selloFactura({ categoria: 'SIN_FACTURA' })).toEqual({
      texto: 'Se cobró sin factura',
      tono: 'neutro',
    });
    expect(selloFactura({ categoria: 'SIN_DATO' }).tono).toBe('mudo');
    expect(selloFactura({}).texto).toBe('Sin dato');
  });

  test('la alerta roja de facturas pedidas sube al principio de «Para revisar»', () => {
    const orden = ordenarAlertas([
      { codigo: 'CAJA_DIFERENCIA', nivel: 'AMBAR', texto: 'caja' },
      { codigo: 'FACTURA_PEDIDA_SIN_DOCUMENTO', nivel: 'ROJO', texto: '2 facturas pedidas' },
    ]);
    expect(orden[0].codigo).toBe('FACTURA_PEDIDA_SIN_DOCUMENTO');
  });
});
