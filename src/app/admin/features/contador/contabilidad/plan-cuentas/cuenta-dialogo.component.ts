import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { CircleAlert, Info, Loader2 } from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { nuevaLlave } from '../../emitir/emision.service';
import { ContabilidadService } from '../contabilidad.service';
import { Cuenta, CuentaPeticion, Naturaleza } from '../contabilidad.models';
import {
  NATURALEZA,
  NIVEL,
  errorDeContabilidad,
  largoDeHija,
  nivelDeCodigo,
} from '../contabilidad-utils';

interface Formulario {
  codigo: string;
  nombre: string;
  /** '' = la del padre (o la de la clase). */
  naturaleza: '' | Naturaleza;
  exige_tercero: boolean;
  exige_centro_costo: boolean;
  activa: boolean;
}

/**
 * Crear una cuenta (subcuenta o auxiliar) o editar una existente: nombre, naturaleza y las marcas
 * «pide tercero» / «pide centro de costo». El código no se cambia después de creada; la naturaleza,
 * solo mientras la cuenta no tenga movimientos (lo vuelve a comprobar el servidor).
 */
@Component({
  selector: 'app-cuenta-dialogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Info, Loader2 }),
    },
  ],
  templateUrl: './cuenta-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss'],
  styles: ['.cta-aviso { color: var(--color-error); font-weight: 600; }'],
})
export class CuentaDialogoComponent {
  private readonly api = inject(ContabilidadService);

  readonly idNegocio = input.required<number>();
  /** Todo el plan: para decir quién será la cuenta mayor de la nueva. */
  readonly cuentas = input.required<Cuenta[]>();
  readonly guardada = output<Cuenta>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly NATURALEZA = NATURALEZA;
  protected readonly form = signal<Formulario>(this.vacio());
  protected readonly editando = signal<Cuenta | null>(null);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  private llave = '';

  protected readonly titulo = computed(() =>
    this.editando() ? `Editar cuenta ${this.editando()!.codigo}` : 'Nueva cuenta',
  );

  protected readonly nivel = computed(() => nivelDeCodigo(this.form().codigo.trim()));

  /** La cuenta mayor que tendrá la nueva: el prefijo existente más largo. */
  protected readonly padre = computed<Cuenta | null>(() => {
    const codigo = this.form().codigo.trim();
    if (this.editando() || !/^\d+$/.test(codigo)) return null;
    const porCodigo = new Map(this.cuentas().map((c) => [c.codigo, c]));
    for (let n = codigo.length - 1; n >= 1; n -= 1) {
      const p = porCodigo.get(codigo.slice(0, n));
      if (p) return p;
    }
    return null;
  });

  protected readonly existe = computed(
    () => !this.editando() && this.cuentas().some((c) => c.codigo === this.form().codigo.trim()),
  );

  protected readonly avisoCodigo = computed(() => {
    const codigo = this.form().codigo.trim();
    if (this.editando() || !codigo) return null;
    if (!/^\d+$/.test(codigo)) return 'El código va solo con dígitos.';
    if (!this.nivel()) return 'El código lleva 1, 2, 4, 6 u 8 a 20 dígitos.';
    if (this.existe()) return `Ya existe la cuenta ${codigo}.`;
    if (this.padre()?.tiene_movimientos) {
      return `La cuenta ${this.padre()!.codigo} ya tiene movimientos: no se le pueden crear subcuentas.`;
    }
    return null;
  });

  protected readonly descripcionNivel = computed(() => {
    const n = this.nivel();
    if (!n) return null;
    const p = this.padre();
    const nat = this.form().naturaleza || p?.naturaleza || null;
    return [
      NIVEL[n],
      p ? `dentro de ${p.codigo} ${p.nombre}` : 'sin cuenta mayor',
      nat ? `naturaleza ${NATURALEZA[nat].toLowerCase()}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  });

  protected readonly valido = computed(() => {
    const f = this.form();
    if (!f.nombre.trim()) return false;
    return this.editando() ? true : !!this.nivel() && !this.avisoCodigo();
  });

  /** Nueva cuenta; con `padre`, el código arranca con el suyo y el largo de la hija. */
  abrir(padre: Cuenta | null = null): void {
    this.editando.set(null);
    this.preparar({
      ...this.vacio(),
      codigo: padre ? padre.codigo : '',
      exige_tercero: padre?.exige_tercero ?? false,
      exige_centro_costo: padre?.exige_centro_costo ?? false,
    });
    if (padre) {
      // El cursor queda al final para escribir los dígitos de la hija.
      setTimeout(() => {
        const campo = this.dialogo()?.nativeElement.querySelector<HTMLInputElement>('#cta-codigo');
        campo?.setSelectionRange(padre.codigo.length, padre.codigo.length);
      });
    }
  }

  editar(cuenta: Cuenta): void {
    this.editando.set(cuenta);
    this.preparar({
      codigo: cuenta.codigo,
      nombre: cuenta.nombre,
      naturaleza: cuenta.naturaleza,
      exige_tercero: cuenta.exige_tercero,
      exige_centro_costo: cuenta.exige_centro_costo,
      activa: cuenta.estado === 'A',
    });
  }

  /** Solo dígitos: lo demás se quita al escribir (y el campo muestra lo que queda). */
  protected escribirCodigo(campo: HTMLInputElement): void {
    const limpio = campo.value.replace(/\D/g, '');
    if (limpio !== campo.value) campo.value = limpio;
    this.campo('codigo', limpio);
  }

  protected largoSugerido(): number | null {
    const p = this.padre();
    return p ? largoDeHija(p.codigo) : null;
  }

  protected cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected campo<K extends keyof Formulario>(clave: K, valor: Formulario[K]): void {
    this.form.update((f) => ({ ...f, [clave]: valor }));
  }

  protected guardar(): void {
    if (!this.valido() || this.enviando()) return;
    const f = this.form();
    const actual = this.editando();
    const datos: CuentaPeticion = {
      nombre: f.nombre.trim(),
      exige_tercero: f.exige_tercero,
      exige_centro_costo: f.exige_centro_costo,
    };
    if (f.naturaleza && (!actual || !actual.tiene_movimientos)) datos.naturaleza = f.naturaleza;
    if (actual) datos.estado = f.activa ? 'A' : 'I';
    else datos.codigo = f.codigo.trim();

    this.enviando.set(true);
    this.error.set(null);
    const peticion = actual
      ? this.api.actualizarCuenta(this.idNegocio(), actual.id_cuenta, datos, this.llave)
      : this.api.crearCuenta(this.idNegocio(), datos, this.llave);
    peticion.subscribe({
      next: (c) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        this.guardada.emit(c);
      },
      error: (err) => {
        this.enviando.set(false);
        this.error.set(errorDeContabilidad(err, 'No se pudo guardar la cuenta.').message);
      },
    });
  }

  private preparar(f: Formulario): void {
    this.form.set(f);
    this.error.set(null);
    this.enviando.set(false);
    this.llave = nuevaLlave();
    this.dialogo()?.nativeElement.showModal();
  }

  private vacio(): Formulario {
    return {
      codigo: '',
      nombre: '',
      naturaleza: '',
      exige_tercero: false,
      exige_centro_costo: false,
      activa: true,
    };
  }
}
