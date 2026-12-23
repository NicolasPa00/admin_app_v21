import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { NumerosComponent } from './numeros.component';
import { NumerosPropios } from '../../data-access/numeros.service';
import { environment } from '../../../../environments/environment';

const API = `${environment.apiUrl}/numeros-whatsapp`;
const base = { nombre: 'EscalApp', estadoNombre: null, negocio: null, uso: null };
const DATOS: NumerosPropios = {
  numeros: [
    { ...base, id: '1', numero: '+57 300 1', negocio: 'Salón Demo', paso: 'listo' },
    { ...base, id: '2', numero: '+57 300 2', paso: 'listo' },
    { ...base, id: '3', numero: '+57 300 3', paso: 'codigo' },
  ],
  error_meta: null,
  usos: [{ clave: 'contable', nombre: 'Agente contable' }],
  autorizados: [{ numero: '573009990001', nombre: 'Ana', id_usuario: 1, vigente: true }],
  administradores: [{ id_usuario: 1, nombre: 'Ana' }],
};

describe('NumerosComponent', () => {
  let http: HttpTestingController;

  async function montar(datos: NumerosPropios = DATOS) {
    await TestBed.configureTestingModule({
      imports: [NumerosComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(NumerosComponent);
    const el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    http.expectOne(API).flush({ success: true, data: datos });
    fixture.detectChanges();
    const boton = (texto: string) =>
      [...el.querySelectorAll('button')].find((b) =>
        b.textContent?.includes(texto),
      ) as HTMLButtonElement;
    const escribir = (id: string, valor: string) => {
      const campo = el.querySelector(`#${id}`) as HTMLInputElement;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const enviar = () => {
      el.querySelector('.num-modal form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    };
    return { fixture, el, boton, escribir, enviar };
  }

  it('el número de un negocio no ofrece ninguna acción', async () => {
    const { el } = await montar();
    const fila = el.querySelector('.num__fila')!;
    expect(fila.textContent).toContain('Atiende a Salón Demo');
    expect(fila.querySelector('select, button')).toBeNull();
    expect(el.textContent).toContain('300 999 0001');
  });

  it('agrega, pide el código por SMS y lo verifica', async () => {
    const { fixture, el, boton, escribir, enviar } = await montar();
    boton('Agregar número').click();
    fixture.detectChanges();
    escribir('num-nuevo', '300 999 0055');
    enviar();
    const alta = http.expectOne(API);
    expect(alta.request.body).toEqual({ numero: '300 999 0055', nombre: 'EscalApp' });
    alta.flush({ success: true, data: { id: '9' } });
    fixture.detectChanges();

    boton('Enviar por SMS').click();
    const sms = http.expectOne(`${API}/9/codigo`);
    expect(sms.request.body).toEqual({ medio: 'SMS' });
    sms.flush({ success: true });
    fixture.detectChanges();

    escribir('num-codigo', '123456');
    enviar();
    http
      .expectOne(`${API}/9/verificar`)
      .flush({ message: 'Meta no aceptó el código.' }, { status: 502, statusText: 'x' });
    fixture.detectChanges();
    expect(el.querySelector('.num-modal [role=alert]')?.textContent).toContain(
      'no aceptó el código',
    );

    enviar();
    http.expectOne(`${API}/9/verificar`).flush({ success: true, data: { aviso: null } });
    http.expectOne(API).flush({ success: true, data: DATOS });
    fixture.detectChanges();
    expect(el.querySelector('.num-modal')).toBeNull();
  });

  it('asigna el agente contable a un número activo', async () => {
    const { el } = await montar();
    const lista = el.querySelector('.num__accion select') as HTMLSelectElement;
    lista.value = 'contable';
    lista.dispatchEvent(new Event('change'));
    expect(http.expectOne(`${API}/2/uso`).request.body).toEqual({ uso: 'contable' });
  });

  it('sin conexión con Meta lo dice y no deja agregar, pero las personas siguen ahí', async () => {
    const { el, boton } = await montar({
      ...DATOS,
      numeros: [],
      error_meta: 'Sin conexión con Meta.',
    });
    expect(el.textContent).toContain('Sin conexión con Meta.');
    expect(boton('Agregar número').disabled).toBe(true);
    expect(el.textContent).toContain('Ana');
  });
});
