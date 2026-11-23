import {
  ahorroAnual,
  cicloDesdeTexto,
  equivalenteMensual,
  precioAnual,
  precioDelCiclo,
  sufijoCiclo,
} from './ciclo';
import { TRAMOS_FE } from './facturacion';

describe('ciclo — pago anual con 2 meses gratis', () => {
  it('el año cuesta 10 veces el mensual (las cifras que publica la landing)', () => {
    expect(precioAnual(27999)).toBe(279990);
    expect(precioAnual(67999)).toBe(679990);
    expect(precioAnual(54999)).toBe(549990);
    expect(precioAnual(139999)).toBe(1399990);
  });

  it('lo que equivale al mes, redondeado al peso', () => {
    expect(equivalenteMensual(27999)).toBe(23333);
    expect(equivalenteMensual(67999)).toBe(56666);
  });

  it('el ahorro son los dos meses de regalo', () => {
    expect(ahorroAnual(27999)).toBe(55998);
    expect(ahorroAnual(67999)).toBe(135998);
  });

  it('precioDelCiclo deja el mensual tal cual y multiplica el anual', () => {
    expect(precioDelCiclo(27999, 'mensual')).toBe(27999);
    expect(precioDelCiclo(27999, 'anual')).toBe(279990);
    for (const t of TRAMOS_FE) {
      expect(precioDelCiclo(t.asistente, 'anual')).toBe(t.asistente * 10);
    }
  });

  it('sufijo del ciclo', () => {
    expect(sufijoCiclo('mensual')).toBe('al mes');
    expect(sufijoCiclo('anual')).toBe('al año');
  });

  it('la URL solo es anual si lo dice: lo demás es mensual', () => {
    expect(cicloDesdeTexto('anual')).toBe('anual');
    expect(cicloDesdeTexto(' ANUAL ')).toBe('anual');
    expect(cicloDesdeTexto('mensual')).toBe('mensual');
    expect(cicloDesdeTexto('anaul')).toBe('mensual');
    expect(cicloDesdeTexto(null)).toBe('mensual');
    expect(cicloDesdeTexto(undefined)).toBe('mensual');
  });
});
