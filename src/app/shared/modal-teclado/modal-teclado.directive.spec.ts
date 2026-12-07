import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ModalTecladoDirective } from './modal-teclado.directive';

/** Un modal mínimo como los del panel: fondo `.es-modal`, tarjeta con rol y cabecera. */
@Component({
  standalone: true,
  imports: [ModalTecladoDirective],
  template: `
    <button id="abridor" type="button" (click)="abierto.set(true)">Abrir</button>
    @if (abierto()) {
      <div class="es-modal">
        <div role="dialog" aria-modal="true">
          <header appModalTeclado [bloqueado]="bloqueado()" (pedirCierre)="cerrar()">
            <button id="x" type="button">X</button>
          </header>
          <input id="campo" />
          <button id="ultimo" type="button">Guardar</button>
        </div>
      </div>
    }
  `,
})
class AnfitrionComponent {
  readonly abierto = signal(false);
  readonly bloqueado = signal(false);
  cierres = 0;
  cerrar(): void {
    this.cierres++;
    this.abierto.set(false);
  }
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function tecla(el: Element, key: string, shiftKey = false): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
  el.dispatchEvent(ev);
  return ev;
}

describe('ModalTecladoDirective', () => {
  async function abrir() {
    const f = TestBed.createComponent(AnfitrionComponent);
    document.body.appendChild(f.nativeElement);
    f.detectChanges();
    const abridor = f.nativeElement.querySelector('#abridor') as HTMLButtonElement;
    abridor.focus();
    abridor.click();
    f.detectChanges();
    await tick();
    return { f, abridor };
  }

  afterEach(() => document.body.querySelectorAll('[ng-version], div').forEach((n) => n.remove()));

  it('al abrir lleva el foco al primer campo, no a la X', async () => {
    const { f } = await abrir();
    expect(document.activeElement).toBe(f.nativeElement.querySelector('#campo'));
  });

  it('Esc pide cerrar una sola vez y el foco vuelve al botón que lo abrió', async () => {
    const { f, abridor } = await abrir();
    const ev = tecla(document.activeElement!, 'Escape');
    f.detectChanges();
    await tick();
    expect(f.componentInstance.cierres).toBe(1);
    expect(ev.defaultPrevented).toBe(true);
    expect(f.nativeElement.querySelector('[role=dialog]')).toBeNull();
    expect(document.activeElement).toBe(abridor);
  });

  it('con un guardado en curso, Esc no cierra', async () => {
    const { f } = await abrir();
    f.componentInstance.bloqueado.set(true);
    f.detectChanges();
    tecla(document.activeElement!, 'Escape');
    expect(f.componentInstance.cierres).toBe(0);
  });

  it('Tab en el último vuelve al primero y Mayús+Tab en el primero va al último', async () => {
    const { f } = await abrir();
    const x = f.nativeElement.querySelector('#x') as HTMLElement;
    const ultimo = f.nativeElement.querySelector('#ultimo') as HTMLElement;
    ultimo.focus();
    expect(tecla(ultimo, 'Tab').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(x);
    expect(tecla(x, 'Tab', true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(ultimo);
  });

  it('Esc con el foco fuera de la tarjeta también cierra (solo el modal de arriba)', async () => {
    const { f } = await abrir();
    (document.activeElement as HTMLElement).blur();
    tecla(document.body, 'Escape');
    expect(f.componentInstance.cierres).toBe(1);
  });

  it('la tarjeta se puede enfocar (tabindex -1) para que un clic dentro no suelte el foco', async () => {
    const { f } = await abrir();
    expect(f.nativeElement.querySelector('[role=dialog]').getAttribute('tabindex')).toBe('-1');
  });
});
