import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

export interface OpcionBuscable {
  id: number;
  /** Lo que se busca primero y va en negrita: el código de la cuenta, el NIT. */
  clave: string;
  texto: string;
}

let secuencia = 0;

/**
 * Combobox de búsqueda (cuenta, tercero, centro de costo): escribe código o nombre, flechas para
 * moverse, Enter para elegir, Esc para cerrar. Busca en la lista que recibe, sin ir al servidor:
 * el plan de cuentas y los terceros ya están cargados en `ContabilidadEstado`.
 *
 * Primero las que EMPIEZAN por lo escrito (código), luego las que lo contienen en el nombre; como
 * mucho `maximo` a la vez, porque un PUC completo son cientos de cuentas.
 */
@Component({
  selector: 'app-buscador',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './buscador.component.html',
  styleUrl: './buscador.component.scss',
  host: {
    '(focusout)': 'alSalir($event)',
  },
})
export class BuscadorComponent {
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly opciones = input.required<OpcionBuscable[]>();
  readonly valor = input<number | null>(null);
  readonly placeholder = input('Buscar por código o nombre');
  readonly etiqueta = input.required<string>();
  readonly deshabilitado = input(false);
  readonly invalido = input(false);
  readonly maximo = input(8);
  readonly vacio = input('Sin coincidencias');
  readonly valorChange = output<number | null>();

  protected readonly id = `bsc-${++secuencia}`;
  protected readonly texto = signal('');
  protected readonly abierto = signal(false);
  protected readonly activa = signal(0);
  private readonly escribiendo = signal(false);

  protected readonly elegida = computed(
    () => this.opciones().find((o) => o.id === this.valor()) ?? null,
  );

  protected readonly coincidencias = computed(() => {
    const q = this.normal(this.escribiendo() ? this.texto() : '');
    const todas = this.opciones();
    if (!q) return todas.slice(0, this.maximo());
    const inicio: OpcionBuscable[] = [];
    const contiene: OpcionBuscable[] = [];
    for (const o of todas) {
      const clave = this.normal(o.clave);
      if (clave.startsWith(q)) inicio.push(o);
      else if (clave.includes(q) || this.normal(o.texto).includes(q)) contiene.push(o);
      if (inicio.length >= this.maximo()) break;
    }
    return [...inicio, ...contiene].slice(0, this.maximo());
  });

  constructor() {
    // Lo que se ve en el campo sigue al valor mientras no se esté escribiendo.
    effect(() => {
      const o = this.elegida();
      if (!untracked(this.escribiendo)) this.texto.set(o ? `${o.clave} · ${o.texto}` : '');
    });
  }

  protected alEscribir(valor: string): void {
    this.escribiendo.set(true);
    this.texto.set(valor);
    this.activa.set(0);
    this.abierto.set(true);
  }

  protected alEnfocar(evento: FocusEvent): void {
    (evento.target as HTMLInputElement).select();
    this.abierto.set(true);
  }

  protected tecla(evento: KeyboardEvent): void {
    const n = this.coincidencias().length;
    if (evento.key === 'ArrowDown') {
      evento.preventDefault();
      this.abierto.set(true);
      this.activa.set(n ? (this.activa() + 1) % n : 0);
    } else if (evento.key === 'ArrowUp') {
      evento.preventDefault();
      this.activa.set(n ? (this.activa() - 1 + n) % n : 0);
    } else if (evento.key === 'Enter') {
      if (!this.abierto() || !n) return;
      evento.preventDefault();
      this.elegir(this.coincidencias()[this.activa()]);
    } else if (evento.key === 'Escape' && this.abierto()) {
      evento.stopPropagation();
      this.cerrar();
    }
  }

  protected elegir(o: OpcionBuscable): void {
    this.escribiendo.set(false);
    this.texto.set(`${o.clave} · ${o.texto}`);
    this.abierto.set(false);
    if (o.id !== this.valor()) this.valorChange.emit(o.id);
  }

  protected alSalir(evento: FocusEvent): void {
    const destino = evento.relatedTarget as Node | null;
    if (destino && (this.host.nativeElement as HTMLElement).contains(destino)) return;
    // Borrar el texto y salir quita la elección; un texto a medias vuelve a la que había.
    if (this.escribiendo() && !this.texto().trim() && this.valor() !== null) {
      this.valorChange.emit(null);
    }
    this.cerrar();
  }

  private cerrar(): void {
    this.escribiendo.set(false);
    const o = this.elegida();
    this.texto.set(o ? `${o.clave} · ${o.texto}` : '');
    this.abierto.set(false);
  }

  private normal(s: string): string {
    return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  }
}
