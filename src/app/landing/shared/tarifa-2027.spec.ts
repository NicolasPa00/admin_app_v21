import { antesDeTarifa2027, hoyEnBogota, precioMensual2027 } from './tarifa-2027';

describe('tarifa 2027', () => {
  it('el día se cuenta en hora de Bogotá, no en UTC', () => {
    // 2027-01-01 03:00 UTC = 31 de diciembre, 10:00 p. m. en Bogotá.
    expect(hoyEnBogota(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
    expect(antesDeTarifa2027(new Date('2027-01-01T03:00:00Z'))).toBe(true);
  });

  it('el aviso se apaga solo a la medianoche de Bogotá del 1 de enero', () => {
    expect(antesDeTarifa2027(new Date('2027-01-01T04:59:59Z'))).toBe(true);
    expect(antesDeTarifa2027(new Date('2027-01-01T05:00:00Z'))).toBe(false);
    expect(antesDeTarifa2027(new Date('2027-03-10T12:00:00Z'))).toBe(false);
    expect(antesDeTarifa2027(new Date('2026-12-16T12:00:00Z'))).toBe(true);
  });

  it('da el precio de enero de cada plan de la base', () => {
    expect(precioMensual2027('BASICO')).toBe(19999);
    expect(precioMensual2027('AVANZADO')).toBe(49999);
    expect(precioMensual2027('EMPRENDEDOR_FE_2500')).toBe(44999);
    expect(precioMensual2027('EMPRESARIAL_2500')).toBe(74999);
    expect(precioMensual2027('EMPRENDEDOR_FE_5500')).toBe(59999);
    expect(precioMensual2027('EMPRESARIAL_5500')).toBe(89999);
    expect(precioMensual2027('EMPRENDEDOR_FE_ILIMITADA')).toBe(99999);
    expect(precioMensual2027('OTRO')).toBeNull();
  });
});
