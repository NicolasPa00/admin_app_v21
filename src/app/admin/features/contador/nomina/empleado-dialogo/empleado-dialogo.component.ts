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
import { ToastService } from '../../../../../shared/toast/toast.service';
import { errorDeEmision, nuevaLlave } from '../../emitir/emision.service';
import { Empleado, EmpleadoPeticion } from '../nomina.models';
import { NominaContadorService } from '../nomina.service';
import { MEDIOS_PAGO, PERIODICIDADES, TIPOS_CONTRATO, TIPOS_DOCUMENTO } from '../nomina-utils';

type Modo = 'crear' | 'editar' | 'retirar';

interface Formulario {
  tipo_documento: string;
  numero_documento: string;
  primer_nombre: string;
  otros_nombres: string;
  primer_apellido: string;
  segundo_apellido: string;
  tipo_contrato: string;
  periodicidad_pago: string;
  sueldo: number;
  salario_integral: boolean;
  fecha_ingreso: string;
  municipio_dane: string;
  direccion: string;
  metodo_pago: string;
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  correo: string;
}

const VACIO: Formulario = {
  tipo_documento: '13',
  numero_documento: '',
  primer_nombre: '',
  otros_nombres: '',
  primer_apellido: '',
  segundo_apellido: '',
  tipo_contrato: '2',
  periodicidad_pago: '5',
  sueldo: 0,
  salario_integral: false,
  fecha_ingreso: '',
  municipio_dane: '',
  direccion: '',
  metodo_pago: '10',
  banco: '',
  tipo_cuenta: 'AHORROS',
  numero_cuenta: '',
  correo: '',
};

/**
 * Alta, edición y retiro de un empleado de la nómina electrónica (matriz §1: «PUEDE», con aviso
 * inmediato al ADMINISTRADOR con antes y después). Datos DIAN mínimos del grupo Trabajador y Pago.
 * La cuenta nunca se muestra en claro: al editar, el campo queda vacío y solo se manda si se
 * escribe una nueva. Retirar nunca borra.
 */
@Component({
  selector: 'app-empleado-dialogo',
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
  templateUrl: './empleado-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss'],
})
export class EmpleadoDialogoComponent {
  private readonly nomina = inject(NominaContadorService);
  private readonly toast = inject(ToastService);

  readonly idNegocio = input.required<number>();
  readonly guardado = output<Empleado>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  private llave = '';

  protected readonly TIPOS_DOCUMENTO = TIPOS_DOCUMENTO;
  protected readonly TIPOS_CONTRATO = TIPOS_CONTRATO;
  protected readonly PERIODICIDADES = PERIODICIDADES;
  protected readonly MEDIOS_PAGO = MEDIOS_PAGO;

  protected readonly modo = signal<Modo>('crear');
  protected readonly empleado = signal<Empleado | null>(null);
  protected readonly form = signal<Formulario>({ ...VACIO });
  protected readonly retiro = signal({ fecha_retiro: '', motivo: '' });
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly conBanco = computed(() => this.form().metodo_pago !== '10');

  protected readonly faltan = computed(() => {
    const f = this.form();
    const faltan: string[] = [];
    if (this.modo() === 'retirar') {
      const r = this.retiro();
      if (!r.fecha_retiro) faltan.push('la fecha de retiro');
      if (r.motivo.trim().length < 3) faltan.push('el motivo');
      return faltan;
    }
    if (!f.numero_documento.trim()) faltan.push('el documento');
    if (!f.primer_nombre.trim()) faltan.push('el primer nombre');
    if (!f.primer_apellido.trim()) faltan.push('el primer apellido');
    if (!(f.sueldo > 0)) faltan.push('el sueldo');
    if (!f.fecha_ingreso) faltan.push('la fecha de ingreso');
    if (!/^\d{5}$/.test(f.municipio_dane)) faltan.push('el municipio (código DANE de 5 dígitos)');
    if (f.direccion.trim().length < 3) faltan.push('la dirección de trabajo');
    return faltan;
  });

  abrir(modo: Modo, empleado: Empleado | null = null): void {
    this.llave = nuevaLlave();
    this.modo.set(modo);
    this.empleado.set(empleado);
    this.error.set(null);
    this.retiro.set({ fecha_retiro: '', motivo: '' });
    this.form.set(
      empleado
        ? {
            tipo_documento: empleado.tipo_documento,
            numero_documento: empleado.numero_documento,
            primer_nombre: empleado.primer_nombre,
            otros_nombres: empleado.otros_nombres ?? '',
            primer_apellido: empleado.primer_apellido,
            segundo_apellido: empleado.segundo_apellido ?? '',
            tipo_contrato: empleado.tipo_contrato,
            periodicidad_pago: empleado.periodicidad_pago ?? '5',
            sueldo: empleado.sueldo,
            salario_integral: empleado.salario_integral,
            fecha_ingreso: empleado.fecha_ingreso,
            municipio_dane: empleado.municipio_dane,
            direccion: empleado.direccion,
            metodo_pago: empleado.metodo_pago,
            banco: empleado.banco ?? '',
            tipo_cuenta: empleado.tipo_cuenta ?? 'AHORROS',
            numero_cuenta: '',
            correo: empleado.correo ?? '',
          }
        : { ...VACIO },
    );
    const d = this.dialogo()?.nativeElement;
    if (d && !d.open) d.showModal();
  }

  cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected poner<K extends keyof Formulario>(campo: K, valor: Formulario[K]): void {
    this.form.update((f) => ({ ...f, [campo]: valor }));
  }

  protected ponerRetiro(campo: 'fecha_retiro' | 'motivo', valor: string): void {
    this.retiro.update((r) => ({ ...r, [campo]: valor }));
  }

  /** Lo que viaja (lo prueba el spec): sin cuenta si no se escribió una nueva. */
  peticion(): EmpleadoPeticion {
    const f = this.form();
    const t = (v: string) => v.trim() || null;
    const p: EmpleadoPeticion = {
      tipo_documento: f.tipo_documento,
      numero_documento: f.numero_documento.trim(),
      primer_nombre: f.primer_nombre.trim(),
      otros_nombres: t(f.otros_nombres),
      primer_apellido: f.primer_apellido.trim(),
      segundo_apellido: t(f.segundo_apellido),
      tipo_contrato: f.tipo_contrato,
      periodicidad_pago: f.periodicidad_pago,
      sueldo: Number(f.sueldo),
      salario_integral: f.salario_integral,
      fecha_ingreso: f.fecha_ingreso,
      municipio_dane: f.municipio_dane,
      direccion: f.direccion.trim(),
      metodo_pago: f.metodo_pago,
      banco: this.conBanco() ? t(f.banco) : null,
      tipo_cuenta: this.conBanco() ? f.tipo_cuenta : null,
      correo: t(f.correo),
    };
    if (f.numero_cuenta.trim()) p.numero_cuenta = f.numero_cuenta.trim();
    else if (!this.conBanco() && this.modo() === 'editar' && this.empleado()?.cuenta_enmascarada)
      p.numero_cuenta = null;
    return p;
  }

  protected enviar(): void {
    if (this.enviando() || this.faltan().length) return;
    this.enviando.set(true);
    this.error.set(null);
    const id = this.idNegocio();
    const e = this.empleado();
    const peticion =
      this.modo() === 'retirar' && e
        ? this.nomina.retirarEmpleado(
            id,
            e.id_empleado,
            { ...this.retiro(), motivo: this.retiro().motivo.trim() },
            this.llave,
          )
        : this.modo() === 'editar' && e
          ? this.nomina.editarEmpleado(id, e.id_empleado, this.peticion(), this.llave)
          : this.nomina.crearEmpleado(id, this.peticion(), this.llave);
    peticion.subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        this.toast.exito(
          this.modo() === 'retirar'
            ? 'Empleado retirado'
            : this.modo() === 'editar'
              ? 'Empleado actualizado'
              : 'Empleado creado',
        );
        this.guardado.emit(r);
      },
      error: (err) => {
        this.enviando.set(false);
        this.error.set(errorDeEmision(err, 'No se pudo guardar el empleado.').message);
      },
    });
  }
}
