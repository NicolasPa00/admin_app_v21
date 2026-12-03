import { describe, it, expect, afterEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { DiarioCelularComponent } from './diario-celular.component';
import { DiarioCelular } from '../../models/pagos-verificados.models';
import { environment } from '../../../../environments/environment';
import { horaDelEvento, tonoEvento } from './diario-celular.logic';

const URL_DIARIO = (id: number) => `${environment.apiUrl}/pagos/celulares/${id}/diario`;
const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

function diario(): DiarioCelular {
  return {
    celular: {
      id_lector: 7,
      id_negocio: 30,
      negocio: 'EscalApp',
      nombre: 'Celular de Nicolás',
      activo: true,
      fabricante: 'Xiaomi',
      modelo: '2412DPC0AG',
      version_app: '1.2.1',
    },
    horas: 48,
    resumen: {
      cierres_24h: 7,
      motivo_cierre_frecuente: 'BATERIA',
      motivo_cierre_texto: 'ahorro de batería',
      frase: 'Android cerró la app 7 veces en 24 h — casi siempre por ahorro de batería.',
      desconexiones_24h: 2,
      ultimo_inicio: hace(30),
    },
    eventos: [
      {
        id_evento: 2,
        ocurrido_en: hace(31),
        recibido_en: hace(20),
        tipo: 'CIERRE',
        titulo: 'Android cerró la app',
        detalle: 'Xiaomi la cerró por ahorro de batería (estaba en segundo plano)',
        detalle_original: 'OTHER · freeze/kill by powerkeeper · CACHED',
        nivel: 'malo',
      },
      {
        id_evento: 1,
        ocurrido_en: hace(60),
        recibido_en: hace(20),
        tipo: 'LECTOR_CONECTADO',
        titulo: 'Empezó a leer las notificaciones',
        detalle: null,
        detalle_original: null,
        nivel: 'bien',
      },
    ],
  };
}

describe('DiarioCelularComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<DiarioCelularComponent>;
  let el: HTMLElement;

  async function montar(id = 7) {
    await TestBed.configureTestingModule({
      imports: [DiarioCelularComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DiarioCelularComponent);
    fixture.componentRef.setInput('idLector', id);
    fixture.componentRef.setInput('nombre', 'Celular de Nicolás');
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('pide el diario de ese celular (48 h) y pinta el resumen y la línea de tiempo', async () => {
    await montar();
    const req = http.expectOne((r) => r.url === URL_DIARIO(7));
    expect(req.request.params.get('horas')).toBe('48');
    req.flush({ success: true, data: diario() });
    fixture.detectChanges();

    expect(el.querySelector('h3')?.textContent).toContain('Diario de Celular de Nicolás');
    const resumen = el.querySelector('.dc__resumen');
    expect(resumen?.classList).toContain('dc__resumen--malo');
    expect(resumen?.textContent).toContain('casi siempre por ahorro de batería');
    expect(resumen?.textContent?.replace(/\s+/g, ' ')).toContain('se desconectó 2 veces');

    const items = [...el.querySelectorAll('li.dc-ev')];
    expect(items.length).toBe(2);
    expect(items[0].classList).toContain('dc-ev--error');
    expect(items[0].textContent).toContain('Xiaomi la cerró por ahorro de batería');
    expect(items[1].classList).toContain('dc-ev--ok');
  });

  it('cambiar la ventana vuelve a pedir con otras horas', async () => {
    await montar();
    http.expectOne((r) => r.url === URL_DIARIO(7)).flush({ success: true, data: diario() });
    fixture.detectChanges();
    const botones = [...el.querySelectorAll<HTMLButtonElement>('button.ui-filtro')];
    expect(botones.map((b) => b.textContent?.trim())).toEqual(['24 h', '48 h', '7 días']);
    botones[2].click();
    fixture.detectChanges();
    const req = http.expectOne((r) => r.url === URL_DIARIO(7));
    expect(req.request.params.get('horas')).toBe('168');
    req.flush({ success: true, data: { ...diario(), eventos: [] } });
    fixture.detectChanges();
    expect(el.querySelector('.dc__vacio')?.textContent).toContain('Sin eventos');
  });

  it('un error se dice y cerrar avisa al padre', async () => {
    await montar();
    http
      .expectOne((r) => r.url === URL_DIARIO(7))
      .flush(
        { success: false, message: 'El celular no existe.' },
        { status: 404, statusText: 'x' },
      );
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('El celular no existe.');
    let cerrado = false;
    fixture.componentInstance.cerrar.subscribe(() => (cerrado = true));
    (el.querySelector('button.dc__cerrar') as HTMLButtonElement).click();
    expect(cerrado).toBe(true);
  });
});

describe('diario-celular.logic', () => {
  const ahora = Date.parse('2026-12-03T15:00:00Z'); // 10:00 en Bogotá

  it('la hora va en Bogotá: hoy solo la hora, ayer y días anteriores con fecha', () => {
    expect(horaDelEvento('2026-12-03T08:32:00-05:00', ahora)).toBe('08:32');
    expect(horaDelEvento('2026-12-02T23:10:00-05:00', ahora)).toBe('ayer 23:10');
    expect(horaDelEvento('2026-12-01T08:32:00-05:00', ahora)).toBe('1 dic 08:32');
    expect(horaDelEvento(null, ahora)).toBe('—');
  });

  it('tonos por nivel, y uno desconocido es información', () => {
    expect(tonoEvento('malo')).toBe('error');
    expect(tonoEvento('aviso')).toBe('aviso');
    expect(tonoEvento('bien')).toBe('ok');
    expect(tonoEvento('raro')).toBe('info');
  });
});
