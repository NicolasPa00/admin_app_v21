import { describe, expect, it } from 'vitest';

import { fragmentoResaltado, resaltarHtml, variantes } from './resaltado';

/**
 * Resaltar lo buscado (2026-11-20). El servidor manda las palabras normalizadas («play 5» → «ps5»)
 * y aquí se encuentra el trozo original que les corresponde.
 */
describe('variantes', () => {
  it('ps5 también se escribe play5 y playstation5', () => {
    expect(variantes('ps5')).toEqual(['playstation5', 'play5', 'ps5']);
    expect(variantes('garantia')).toEqual(['garantia']);
  });
});

describe('fragmentoResaltado', () => {
  it('encuentra «PlayStation 5» para ps5, con espacios y mayúsculas', () => {
    expect(fragmentoResaltado('Buenas, ¿tienen la PlayStation 5 slim?', ['ps5'])).toBe(
      'Buenas, ¿tienen la <mark class="bdj__marca">PlayStation 5</mark> slim?',
    );
    expect(fragmentoResaltado('quiero un PS-5', ['ps5'])).toBe(
      'quiero un <mark class="bdj__marca">PS-5</mark>',
    );
  });

  it('sin tildes: «garantia» marca «Garantía»', () => {
    expect(fragmentoResaltado('La Garantía es de 6 meses', ['garantia'])).toBe(
      'La <mark class="bdj__marca">Garantía</mark> es de 6 meses',
    );
  });

  it('recorta alrededor de la coincidencia y escapa el HTML', () => {
    const largo = 'a'.repeat(100) + ' <b>play 5</b> ' + 'z'.repeat(200);
    const f = fragmentoResaltado(largo, ['ps5'], 10);
    expect(f.startsWith('…')).toBe(true);
    expect(f.endsWith('…')).toBe(true);
    expect(f).toContain('&lt;b&gt;<mark class="bdj__marca">play 5</mark>&lt;/b&gt;');
    expect(f).not.toContain('<b>');
  });
});

describe('resaltarHtml', () => {
  it('marca dentro del texto y nunca dentro de una etiqueta ni de una entidad', () => {
    const html = '<strong>PS5</strong> &amp; <a href="https://ps5.co">tienda</a>';
    expect(resaltarHtml(html, ['ps5'])).toBe(
      '<strong><mark class="bdj__marca">PS5</mark></strong> &amp; <a href="https://ps5.co">tienda</a>',
    );
    expect(resaltarHtml('Tom &amp; Jerry', ['amp'])).toBe('Tom &amp; Jerry');
  });

  it('sin palabras no toca nada', () => {
    expect(resaltarHtml('<em>hola</em>', [])).toBe('<em>hola</em>');
    expect(resaltarHtml('<em>hola</em>', null)).toBe('<em>hola</em>');
  });
});
