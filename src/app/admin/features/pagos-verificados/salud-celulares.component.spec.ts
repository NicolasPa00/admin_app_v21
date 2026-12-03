import { describe, it, expect, afterEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { SaludCelularesComponent } from './salud-celulares.component';
import { SaludPagos } from '../../models/pagos-verificados.models';
import { environment } from '../../../../environments/environment';
import { equipo, haceCuanto, nombreBanco, ordenarCelulares } from './salud-celulares.logic';

const URL_SALUD = `${environment.apiUrl}/pagos/salud`;
const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

function salud(): SaludPagos {
  return {
    celulares: [
      {
        id_lector: 1,
        id_negocio: 30,
        negocio: 'EscalApp',
        nombre: 'Celular de Nicolás',
        banco: 'NU',
        version_app: '1.2.0',
        fabricante: 'Xiaomi',
        modelo: 'Redmi Note 12',
        ultimo_contacto: hace(12),
        ultimo_aviso: hace(90),
        permiso_ok: true,
        estado: 'BIEN',
      },
      {
        id_lector: 2,
        id_negocio: 12,
        negocio: 'Pregonchos',
        nombre: 'Caja',
        banco: 'BANCOLOMBIA',
        version_app: '1.1.0',
        fabricante: 'samsung',
        modelo: 'SM-A146M',
        ultimo_contacto: hace(55),
        ultimo_aviso: null,
        permiso_ok: true,
        estado: 'MUDO',
      },
    ],
    alarmas_abiertas: [{ tipo: 'CELULAR_MUDO', id_lector: 2, abierta_en: hace(15) }],
    sin_dueno: [
      {
        id_aviso: 77,
        id_negocio: 12,
        negocio: 'Pregonchos',
        monto: 40000,
        pagador: 'Pedro Gómez',
        recibido_en: hace(60 * 26),
      },
    ],
  };
}

describe('SaludCelularesComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<SaludCelularesComponent>;
  let el: HTMLElement;

  async function montar() {
    await TestBed.configureTestingModule({
      imports: [SaludCelularesComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SaludCelularesComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('con un backend viejo (404) no pinta nada', async () => {
    await montar();
    http.expectOne(URL_SALUD).flush({ success: false }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(fixture.componentInstance.estado()).toBe('no-disponible');
    expect(el.querySelector('section')).toBeNull();
    expect(el.textContent?.trim()).toBe('');
  });

  it('pinta cada celular con su estado, lo mudo primero, y los pagos sin dueño', async () => {
    await montar();
    http.expectOne(URL_SALUD).flush({ success: true, data: salud() });
    fixture.detectChanges();

    expect(el.querySelector('h2')?.textContent).toContain('Salud de los celulares');
    const tarjetas = [...el.querySelectorAll('li.sc-cel')];
    expect(tarjetas.length).toBe(2);
    // El mudo va arriba y en rojo.
    expect(tarjetas[0].classList).toContain('sc-cel--error');
    expect(tarjetas[0].textContent).toContain('Mudo');
    expect(tarjetas[0].textContent).toContain('Pregonchos');
    expect(tarjetas[1].classList).toContain('sc-cel--ok');
    expect(tarjetas[1].textContent).toContain('hace 12 min');
    expect(tarjetas[1].textContent).toContain('Xiaomi Redmi Note 12');
    expect(tarjetas[1].textContent).toContain('v1.2.0');
    expect(el.textContent).toContain('1 alarma abierta');

    expect(el.textContent).toContain('Pagos sin dueño');
    expect(el.textContent).toContain('Pedro Gómez');
    expect(el.textContent).toContain('hace 1 día');
  });

  it('muestra en ámbar las mensualidades pagadas sin aplicar', async () => {
    await montar();
    http.expectOne(URL_SALUD).flush({
      success: true,
      data: {
        ...salud(),
        mensualidades_sin_aplicar: [
          {
            id_cobro: 9,
            id_negocio: 6,
            negocio: 'Zona Burger',
            monto: 67987,
            error: 'FACTURA_NO_ENCONTRADA',
            pagado_en: hace(20),
          },
        ],
      },
    });
    fixture.detectChanges();
    const caja = el.querySelector('.sc__sin-aplicar');
    expect(caja?.textContent).toContain('Mensualidades pagadas sin aplicar');
    expect(caja?.textContent).toContain('Zona Burger');
    expect(caja?.textContent).toContain('67.987');
    expect(caja?.textContent).toContain('FACTURA_NO_ENCONTRADA');
    expect(caja?.textContent).toContain('hace 20 min');
  });

  it('sin el campo (backend anterior) o con la lista vacía, no hay sección', async () => {
    await montar();
    http.expectOne(URL_SALUD).flush({ success: true, data: salud() });
    fixture.detectChanges();
    expect(el.querySelector('.sc__sin-aplicar')).toBeNull();
    expect(el.textContent).not.toContain('Mensualidades pagadas sin aplicar');
  });

  it('SMS_OCULTOS va en ámbar con su ayuda y cuántos avisos ocultó Android', async () => {
    await montar();
    const d = salud();
    d.celulares[1] = {
      ...d.celulares[1],
      estado: 'SMS_OCULTOS',
      notif_ocultas_24h: 3,
      notif_ocultas_desde: hace(120),
    };
    http.expectOne(URL_SALUD).flush({ success: true, data: d });
    fixture.detectChanges();
    const tarjeta = el.querySelector('li.sc-cel--aviso');
    expect(tarjeta?.textContent).toContain('Avisos ocultos');
    expect(tarjeta?.textContent).toContain(
      'Android oculta los avisos del banco: usa la app del banco en vez del SMS',
    );
    expect(tarjeta?.textContent?.replace(/\s+/g, ' ')).toContain('3 avisos ocultos desde hace 2 h');
  });

  it('con la ventana vencida (0) no dice cuántos ocultó', async () => {
    await montar();
    const d = salud();
    d.celulares[0] = { ...d.celulares[0], notif_ocultas_24h: 0, notif_ocultas_desde: null };
    http.expectOne(URL_SALUD).flush({ success: true, data: d });
    fixture.detectChanges();
    expect(el.textContent).not.toContain('oculto');
  });

  it('un estado desconocido se pinta neutro y no rompe', async () => {
    await montar();
    const d = salud();
    d.celulares[1] = { ...d.celulares[1], estado: 'ALGO_NUEVO' };
    http.expectOne(URL_SALUD).flush({ success: true, data: d });
    fixture.detectChanges();
    const tarjeta = el.querySelector('li.sc-cel--neutro');
    expect(tarjeta?.textContent).toContain('ALGO_NUEVO');
    expect(el.querySelectorAll('li.sc-cel').length).toBe(2);
  });

  it('pulsar un pago sin dueño pide abrir los avisos de su negocio', async () => {
    await montar();
    http.expectOne(URL_SALUD).flush({ success: true, data: salud() });
    fixture.detectChanges();
    let pedido: number | null = null;
    fixture.componentInstance.abrirNegocio.subscribe((id) => (pedido = id));
    (el.querySelector('button.sc-pago') as HTMLButtonElement).click();
    expect(pedido).toBe(12);
  });

  it('avisa cuántas veces Android cerró la app en 24 h; sin el campo no dice nada', async () => {
    await montar();
    const d = salud();
    d.celulares[0] = { ...d.celulares[0], cierres_24h: 7 };
    http.expectOne(URL_SALUD).flush({ success: true, data: d });
    fixture.detectChanges();
    const textos = [...el.querySelectorAll('li.sc-cel')].map((t) =>
      t.textContent?.replace(/\s+/g, ' '),
    );
    expect(textos.filter((t) => t?.includes('Android la cerró 7 veces en 24 h')).length).toBe(1);
    expect(el.querySelectorAll('.sc-cel__cierres').length).toBe(1);
  });

  it('«Ver diario» abre el diario de ese celular a todo el ancho y lo vuelve a cerrar', async () => {
    await montar();
    http.expectOne(URL_SALUD).flush({ success: true, data: salud() });
    fixture.detectChanges();
    expect(el.querySelector('app-diario-celular')).toBeNull();

    // La primera tarjeta es la del mudo (id 2).
    const boton = el.querySelector('li.sc-cel button.sc-cel__diario') as HTMLButtonElement;
    expect(boton.textContent).toContain('Ver diario');
    boton.click();
    fixture.detectChanges();
    expect(el.querySelector('app-diario-celular')).not.toBeNull();
    expect(boton.textContent).toContain('Ocultar diario');
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    http
      .expectOne((r) => r.url === `${environment.apiUrl}/pagos/celulares/2/diario`)
      .flush({
        success: true,
        data: {
          celular: { id_lector: 2, nombre: 'Caja' },
          horas: 48,
          resumen: {
            cierres_24h: 0,
            motivo_cierre_frecuente: null,
            motivo_cierre_texto: null,
            frase: 'Android no cerró la app en las últimas 24 h.',
            desconexiones_24h: 0,
            ultimo_inicio: null,
          },
          eventos: [],
        },
      });
    fixture.detectChanges();
    expect(el.querySelector('app-diario-celular')?.textContent).toContain(
      'Android no cerró la app en las últimas 24 h.',
    );

    boton.click();
    fixture.detectChanges();
    expect(el.querySelector('app-diario-celular')).toBeNull();
  });

  it('otro error (500) se dice, no se esconde', async () => {
    await montar();
    http
      .expectOne(URL_SALUD)
      .flush({ success: false, message: 'Falló la base' }, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Falló la base');
  });
});

describe('salud-celulares.logic', () => {
  const ahora = Date.parse('2026-12-03T15:00:00Z');

  it('haceCuanto en palabras', () => {
    expect(haceCuanto(null, ahora)).toBe('nunca');
    expect(haceCuanto('2026-12-03T14:59:30Z', ahora)).toBe('ahora mismo');
    expect(haceCuanto('2026-12-03T14:48:00Z', ahora)).toBe('hace 12 min');
    expect(haceCuanto('2026-12-03T12:00:00Z', ahora)).toBe('hace 3 h');
    expect(haceCuanto('2026-12-01T12:00:00Z', ahora)).toBe('hace 2 días');
  });

  it('equipo no repite la marca y nombreBanco la escribe bien', () => {
    expect(equipo('Xiaomi', 'Xiaomi 13')).toBe('Xiaomi 13');
    expect(equipo('motorola', 'moto g54')).toBe('motorola moto g54');
    expect(equipo(null, null)).toBeNull();
    expect(nombreBanco('NU')).toBe('Nu');
    expect(nombreBanco('BANCOLOMBIA')).toBe('Bancolombia');
  });

  it('ordena rojo, avisos ocultos, viejo, desconocido y bien', () => {
    const base = salud().celulares[0];
    const lista = ordenarCelulares([
      { ...base, id_lector: 1, estado: 'BIEN' },
      { ...base, id_lector: 2, estado: 'VIEJO' },
      { ...base, id_lector: 3, estado: 'SIN_PERMISO' },
      { ...base, id_lector: 4, estado: 'ALGO_NUEVO' },
      { ...base, id_lector: 5, estado: 'SMS_OCULTOS' },
      { ...base, id_lector: 6, estado: 'MUDO' },
    ]);
    // Rojo (por negocio, ambos iguales: estable), luego SMS_OCULTOS > VIEJO > desconocido > BIEN.
    expect(lista.map((c) => c.id_lector)).toEqual([3, 6, 5, 2, 4, 1]);
  });
});
