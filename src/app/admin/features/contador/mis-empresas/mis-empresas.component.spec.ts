import { describe, it, expect, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { MisEmpresasComponent } from './mis-empresas.component';
import { Empresa } from '../../../models/contador.models';
import { environment } from '../../../../../environments/environment';

const URL = `${environment.apiUrl}/contador/empresas`;

function empresa(cambios: Partial<Empresa>): Empresa {
  return {
    id_negocio: 1,
    nombre: 'Empresa',
    modulo: 'RESTAURANTE',
    rol: 'CONTADOR',
    fiscal: {
      numero_documento: '900123456',
      dv: '7',
      razon_social: null,
      regimen: 'ORDINARIO',
      responsable_iva: false,
      responsable_inc: true,
      completo: true,
    },
    fe: { configurada: true, estado: 'ACTIVO', ambiente: 'PRODUCCION' },
    cifras: {
      ventas_cobradas: 1000,
      propina: 0,
      pedidos: 3,
      documentado: 800,
      documentos: 2,
      compras: 0,
      compras_n: 0,
      soportado: true,
    },
    alertas: [],
    semaforo: 'VERDE',
    ...cambios,
  };
}

const EMPRESAS: Empresa[] = [
  empresa({ id_negocio: 41, nombre: 'Mi Pueblo Pastuso' }),
  empresa({
    id_negocio: 42,
    nombre: 'La Esquina',
    semaforo: 'ROJO',
    alertas: [
      {
        codigo: 'DOC_RECHAZADOS',
        nivel: 'ROJO',
        cantidad: 3,
        texto: '3 documentos rechazados por la DIAN',
      },
    ],
  }),
  empresa({
    id_negocio: 43,
    nombre: 'Sin datos',
    modulo: null,
    fe: null,
    cifras: null,
    fiscal: null,
    semaforo: 'AMBAR',
    alertas: [
      {
        codigo: 'SIN_DATOS',
        nivel: 'AMBAR',
        cantidad: 1,
        texto: 'No se pudieron leer las cifras de esta empresa',
      },
    ],
  }),
];

describe('MisEmpresasComponent', () => {
  let http: HttpTestingController;

  async function montar(empresas: Empresa[] = EMPRESAS) {
    await TestBed.configureTestingModule({
      imports: [MisEmpresasComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MisEmpresasComponent);
    fixture.detectChanges();
    http
      .expectOne((r) => r.url === URL)
      .flush({ success: true, message: 'ok', data: { periodo: '2026-11', empresas } });
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => http.verify());

  it('el semáforo lleva texto, no solo color, y lo urgente va primero', async () => {
    const { el } = await montar();
    const semaforos = [...el.querySelectorAll('.ct-semaforo')].map((s) => s.textContent?.trim());
    expect(semaforos).toEqual(['Requiere acción', 'Para revisar', 'Al día']);
    // Cada semáforo trae su ícono.
    expect(el.querySelectorAll('.ct-semaforo lucide-icon').length).toBe(3);
    expect(el.textContent).toContain('3 documentos rechazados por la DIAN');
  });

  it('la tarjeta muestra el logo del negocio y, si la imagen falla, vuelve a las iniciales', async () => {
    const { fixture, el } = await montar([
      { ...EMPRESAS[0], logo_url: '/uploads/celulares/logos/41/logo.png?v=1' },
    ]);
    const img = el.querySelector<HTMLImageElement>('.es-negocio--empresa img');
    expect(img?.getAttribute('src')).toContain('/uploads/celulares/logos/41/logo.png?v=1');
    img!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('.es-negocio--empresa img')).toBeNull();
    expect(el.querySelector('.es-negocio__logo')?.textContent?.trim()).toBe('MP');
  });

  it('la tarjeta: iniciales, NIT · módulo, cifras en la capa y «Abrir» + «Documentos»', async () => {
    const { el } = await montar([EMPRESAS[0]]);
    const tarjeta = el.querySelector<HTMLElement>('.es-negocio--empresa')!;
    expect(tarjeta.querySelector('.es-negocio__logo')?.textContent?.trim()).toBe('MP');
    expect(tarjeta.querySelector('.es-negocio__sub')?.textContent).toContain('NIT 900123456-7');
    const capa = tarjeta.querySelector('.es-capa.es-negocio__datos')?.textContent ?? '';
    expect(capa).toContain('Ventas cobradas');
    expect(capa).toContain('Compras');
    const pie = [...tarjeta.querySelectorAll('.es-negocio__pie a')].map((a) => [
      a.textContent?.trim(),
      a.getAttribute('aria-label'),
    ]);
    expect(pie).toEqual([
      ['Abrir', 'Abrir la ficha de Mi Pueblo Pastuso'],
      ['Documentos', 'Documentos electrónicos de Mi Pueblo Pastuso'],
    ]);
  });

  it('sin cifras que leer: una sola línea del módulo, sin capa de cifras', async () => {
    const { el } = await montar([
      empresa({
        id_negocio: 44,
        nombre: 'Barbería',
        modulo: 'RESERVA',
        fe: { configurada: false, estado: null, ambiente: null },
        cifras: { ...empresa({}).cifras!, soportado: false },
      }),
    ]);
    const linea = el.querySelector('.es-negocio__capa--linea')?.textContent ?? '';
    expect(linea).toContain('Módulo Reserva');
    expect(linea).toContain('Sin cifras en el portal todavía');
    expect(el.querySelector('.es-negocio__datos')).toBeNull();
    expect(el.querySelectorAll('.es-negocio__pie a').length).toBe(1);
  });

  it('la tarjeta suma gastos, documentos soporte y «cobrado − compras − gastos» (indicativo)', async () => {
    const base = empresa({}).cifras!;
    const { el } = await montar([
      empresa({
        cifras: {
          ...base,
          gastos: 300000,
          gastos_n: 2,
          soporte_n: 1,
          soporte_total: 100000,
          resultado_indicativo: 1234567,
        },
      }),
    ]);
    const capa = el.querySelector('.es-capa.es-negocio__datos')?.textContent ?? '';
    expect(capa).toContain('Gastos');
    expect(capa).toContain('Doc. soporte (1)');
    const lineas = [...el.querySelectorAll('.es-negocio__capa--linea')].map((l) => l.textContent);
    expect(lineas.join(' ')).toContain('Cobrado − compras − gastos');
    expect(lineas.join(' ')).toContain('(indicativo)');
  });

  it('otro módulo con registros en el libro del portal muestra compras y gastos, no «Sin cifras»', async () => {
    const base = empresa({}).cifras!;
    const { el } = await montar([
      empresa({
        id_negocio: 44,
        nombre: 'Barbería',
        modulo: 'RESERVA',
        fe: { configurada: false, estado: null, ambiente: null },
        cifras: {
          ...base,
          soportado: false,
          compras: 7000,
          compras_n: 1,
          gastos: 3000,
          gastos_n: 1,
        },
      }),
    ]);
    const capa = el.querySelector('.es-negocio__datos')?.textContent ?? '';
    expect(capa).toContain('Compras');
    expect(capa).toContain('Gastos');
    expect(capa).not.toContain('Ventas cobradas');
    expect(el.textContent).not.toContain('Sin cifras en el portal todavía');
  });

  it('el filtro «Con alertas» deja solo las que no están en verde', async () => {
    const { fixture, el } = await montar();
    const botones = [...el.querySelectorAll<HTMLButtonElement>('.ui-filtro')];
    expect(botones[1].textContent).toContain('Con alertas');
    expect(botones[1].textContent).toContain('2');

    botones[1].click();
    fixture.detectChanges();

    const nombres = [...el.querySelectorAll('.me__nombre')].map((n) => n.textContent?.trim());
    expect(nombres).toEqual(['La Esquina', 'Sin datos']);
    expect(botones[1].classList).toContain('ui-filtro--on');
  });

  it('busca por NIT y por nombre sin importar tildes', async () => {
    const { fixture, el } = await montar([
      empresa({
        id_negocio: 1,
        nombre: 'Café Pasto',
        fiscal: { ...empresa({}).fiscal!, numero_documento: '111' },
      }),
      empresa({
        id_negocio: 2,
        nombre: 'Otra',
        fiscal: { ...empresa({}).fiscal!, numero_documento: '222' },
      }),
    ]);
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'cafe';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect([...el.querySelectorAll('.me__nombre')].map((n) => n.textContent?.trim())).toEqual([
      'Café Pasto',
    ]);

    input.value = '222';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect([...el.querySelectorAll('.me__nombre')].map((n) => n.textContent?.trim())).toEqual([
      'Otra',
    ]);
  });

  it('sin empresas explica por qué, en vez de una lista vacía', async () => {
    const { el } = await montar([]);
    expect(el.textContent).toContain('Todavía no llevas ninguna empresa');
  });

  it('un error del servidor se muestra con su mensaje y botón de reintentar', async () => {
    await TestBed.configureTestingModule({
      imports: [MisEmpresasComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MisEmpresasComponent);
    fixture.detectChanges();
    http
      .expectOne((r) => r.url === URL)
      .flush({ success: false, message: 'Servidor caído' }, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Servidor caído');
    expect(el.textContent).toContain('Reintentar');
  });
});
