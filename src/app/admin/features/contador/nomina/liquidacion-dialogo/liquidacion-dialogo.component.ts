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
import { Observable, map } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { CircleAlert, Info, Loader2, Plus, Trash2 } from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../../../shared/toast/toast.service';
import { dinero } from '../../contador-utils';
import { errorDeEmision, nuevaLlave } from '../../emitir/emision.service';
import { Deducciones, Devengados, LiquidacionPeticion, TipoHora } from '../nomina.models';
import { NominaContadorService } from '../nomina.service';
import { HORAS, liquidacionInicial, nombreCorto, r2, totales } from '../nomina-utils';

export type ModoLiquidacion = 'LIQUIDAR' | 'REEMPLAZAR';

interface Hora {
  id: number;
  tipo: TipoHora;
  cantidad: number;
  pago: number;
}
interface Ausencia {
  id: number;
  clase: 'INC' | 'MP' | 'R' | 'NR';
  tipo: '1' | '2' | '3';
  fecha_inicio: string;
  fecha_fin: string;
  cantidad: number;
  pago: number;
}
interface Concepto {
  id: number;
  descripcion: string;
  salarial: number;
  no_salarial: number;
}
interface Libranza {
  id: number;
  descripcion: string;
  deduccion: number;
}

/** El formulario, plano: lo que se edita. `peticion()` lo convierte en el contrato del servidor. */
interface Formulario {
  dias_trabajados: number;
  sueldo_trabajado: number;
  auxilio_transporte: number;
  viaticos: number;
  vacaciones_dias: number;
  vacaciones_pago: number;
  primas_dias: number;
  primas_pago: number;
  cesantias_pago: number;
  cesantias_intereses: number;
  bonificacion_s: number;
  bonificacion_ns: number;
  comisiones: number;
  salud_pct: number;
  salud: number;
  pension_pct: number;
  pension: number;
  fsp_pct: number;
  fsp: number;
  retencion: number;
  anticipos: number;
  otras: number;
}

export interface ObjetivoLiquidacion {
  idPeriodo: number;
  idEmpleado: number;
  idLiquidacion: number | null;
  nombre: string;
  sueldo: number;
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * Captura manual de devengados y deducciones de UN empleado en UN periodo («Transmisión de la
 * nómina que usted liquida»: aquí no se calcula nada de ley; solo se suma para la vista previa).
 * En modo REEMPLAZAR es la nota de ajuste (TipoNota 1) de una liquidación ya aceptada: pide el
 * motivo y manda los valores nuevos completos.
 *
 * Incapacidades y licencias son datos de salud: solo viven en este diálogo y en el detalle; el
 * listado del mes no los trae.
 */
@Component({
  selector: 'app-liquidacion-dialogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Info, Loader2, Plus, Trash2 }),
    },
  ],
  templateUrl: './liquidacion-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss', './liquidacion-dialogo.component.scss'],
})
export class LiquidacionDialogoComponent {
  private readonly nomina = inject(NominaContadorService);
  private readonly toast = inject(ToastService);

  readonly idNegocio = input.required<number>();
  readonly guardada = output<void>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  private llave = '';
  private secuencia = 0;

  protected readonly HORAS = HORAS;
  protected readonly dinero = dinero;

  protected readonly modo = signal<ModoLiquidacion>('LIQUIDAR');
  protected readonly objetivo = signal<ObjetivoLiquidacion | null>(null);
  protected readonly form = signal<Formulario>(this.vacio(0));
  protected readonly horas = signal<Hora[]>([]);
  protected readonly ausencias = signal<Ausencia[]>([]);
  protected readonly conceptos = signal<Concepto[]>([]);
  protected readonly libranzas = signal<Libranza[]>([]);
  protected readonly motivo = signal('');
  protected readonly cargando = signal(false);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly vista = computed(() => {
    const p = this.peticion();
    return totales(p.devengados, p.deducciones);
  });

  protected readonly faltan = computed(() => {
    const f = this.form();
    const faltan: string[] = [];
    if (!(f.dias_trabajados >= 0 && f.dias_trabajados <= 30))
      faltan.push('días trabajados entre 0 y 30');
    if (this.horas().some((h) => !(h.cantidad > 0) || !(h.pago >= 0)))
      faltan.push('horas y pago de cada hora extra');
    if (this.ausencias().some((a) => !(a.cantidad > 0)))
      faltan.push('los días de cada incapacidad o licencia');
    if (this.conceptos().some((c) => !c.descripcion.trim()))
      faltan.push('la descripción de cada concepto');
    if (this.libranzas().some((l) => !l.descripcion.trim() || !(l.deduccion > 0)))
      faltan.push('entidad y valor de cada libranza');
    if (this.vista().comprobante < 0) faltan.push('que las deducciones no superen lo devengado');
    if (this.modo() === 'REEMPLAZAR') {
      const m = this.motivo().trim().length;
      if (m < 10 || m > 250) faltan.push('el motivo del ajuste (10 a 250 caracteres)');
    }
    return faltan;
  });

  private vacio(sueldo: number): Formulario {
    const ini = liquidacionInicial(sueldo);
    return {
      dias_trabajados: ini.devengados.dias_trabajados,
      sueldo_trabajado: ini.devengados.sueldo_trabajado,
      auxilio_transporte: 0,
      viaticos: 0,
      vacaciones_dias: 0,
      vacaciones_pago: 0,
      primas_dias: 0,
      primas_pago: 0,
      cesantias_pago: 0,
      cesantias_intereses: 0,
      bonificacion_s: 0,
      bonificacion_ns: 0,
      comisiones: 0,
      salud_pct: 4,
      salud: 0,
      pension_pct: 4,
      pension: 0,
      fsp_pct: 1,
      fsp: 0,
      retencion: 0,
      anticipos: 0,
      otras: 0,
    };
  }

  abrir(modo: ModoLiquidacion, objetivo: ObjetivoLiquidacion): void {
    this.llave = nuevaLlave();
    this.modo.set(modo);
    this.objetivo.set(objetivo);
    this.error.set(null);
    this.motivo.set('');
    this.form.set(this.vacio(objetivo.sueldo));
    this.horas.set([]);
    this.ausencias.set([]);
    this.conceptos.set([]);
    this.libranzas.set([]);
    const d = this.dialogo()?.nativeElement;
    if (d && !d.open) d.showModal();
    // La liquidación que ya exista (borrador o la transmitida que se reemplaza) se carga completa.
    this.cargando.set(true);
    this.nomina.liquidacion(this.idNegocio(), objetivo.idPeriodo, objetivo.idEmpleado).subscribe({
      next: (r) => {
        this.cargando.set(false);
        if (r.liquidacion) this.cargar(r.liquidacion.devengados, r.liquidacion.deducciones);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(errorDeEmision(err, 'No se pudo leer la liquidación.').message);
      },
    });
  }

  /** Del contrato del servidor al formulario plano. */
  cargar(d: Devengados, ded: Deducciones): void {
    const sum = <T>(l: T[] | undefined, f: (x: T) => unknown) =>
      (l ?? []).reduce((s, x) => s + n(f(x)), 0);
    this.form.set({
      dias_trabajados: n(d.dias_trabajados),
      sueldo_trabajado: n(d.sueldo_trabajado),
      auxilio_transporte: n(d.auxilio_transporte),
      viaticos: n(d.viatico_s) + n(d.viatico_ns),
      vacaciones_dias:
        sum(d.vacaciones_comunes, (v) => v.cantidad) +
        sum(d.vacaciones_compensadas, (v) => v.cantidad),
      vacaciones_pago:
        sum(d.vacaciones_comunes, (v) => v.pago) + sum(d.vacaciones_compensadas, (v) => v.pago),
      primas_dias: n(d.primas?.cantidad),
      primas_pago: n(d.primas?.pago) + n(d.primas?.pago_ns),
      cesantias_pago: n(d.cesantias?.pago),
      cesantias_intereses: n(d.cesantias?.pago_intereses),
      bonificacion_s: sum(d.bonificaciones, (b) => b.salarial),
      bonificacion_ns: sum(d.bonificaciones, (b) => b.no_salarial),
      comisiones: sum(d.comisiones, (v) => v),
      salud_pct: n(ded.salud?.porcentaje),
      salud: n(ded.salud?.deduccion),
      pension_pct: n(ded.pension?.porcentaje),
      pension: n(ded.pension?.deduccion),
      fsp_pct: n(ded.fondo_sp?.porcentaje) || 1,
      fsp: n(ded.fondo_sp?.deduccion),
      retencion: n(ded.retencion_fuente),
      anticipos: sum(ded.anticipos, (v) => v),
      otras: sum(ded.otras, (v) => v),
    });
    this.horas.set((d.horas_extra ?? []).map((h) => ({ id: ++this.secuencia, ...h })));
    const ausencia =
      (clase: Ausencia['clase']) =>
      (a: {
        fecha_inicio?: string | null;
        fecha_fin?: string | null;
        cantidad: number;
        pago?: number;
        tipo?: '1' | '2' | '3';
      }) => ({
        id: ++this.secuencia,
        clase,
        tipo: a.tipo ?? '1',
        fecha_inicio: a.fecha_inicio ?? '',
        fecha_fin: a.fecha_fin ?? '',
        cantidad: a.cantidad,
        pago: n(a.pago),
      });
    this.ausencias.set([
      ...(d.incapacidades ?? []).map(ausencia('INC')),
      ...(d.licencias?.maternidad_paternidad ?? []).map(ausencia('MP')),
      ...(d.licencias?.remuneradas ?? []).map(ausencia('R')),
      ...(d.licencias?.no_remuneradas ?? []).map(ausencia('NR')),
    ]);
    this.conceptos.set(
      [
        ...(d.otros_conceptos ?? []),
        ...(d.auxilios ?? []).map((a) => ({ descripcion: 'Auxilio', ...a })),
      ].map((c) => ({
        id: ++this.secuencia,
        descripcion: c.descripcion,
        salarial: n(c.salarial),
        no_salarial: n(c.no_salarial),
      })),
    );
    this.libranzas.set((ded.libranzas ?? []).map((l) => ({ id: ++this.secuencia, ...l })));
  }

  cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected poner(campo: keyof Formulario, valor: string): void {
    this.form.update((f) => ({ ...f, [campo]: Math.max(0, Number(valor) || 0) }));
  }

  protected agregarHora(): void {
    this.horas.update((l) => [...l, { id: ++this.secuencia, tipo: 'HED', cantidad: 1, pago: 0 }]);
  }
  protected ponerHora(id: number, campo: 'tipo' | 'cantidad' | 'pago', valor: string): void {
    this.horas.update((l) =>
      l.map((h) =>
        h.id !== id
          ? h
          : { ...h, [campo]: campo === 'tipo' ? (valor as TipoHora) : Number(valor) || 0 },
      ),
    );
  }
  protected quitarHora(id: number): void {
    this.horas.update((l) => l.filter((h) => h.id !== id));
  }

  protected agregarAusencia(): void {
    this.ausencias.update((l) => [
      ...l,
      {
        id: ++this.secuencia,
        clase: 'INC',
        tipo: '1',
        fecha_inicio: '',
        fecha_fin: '',
        cantidad: 1,
        pago: 0,
      },
    ]);
  }
  protected ponerAusencia(id: number, campo: keyof Ausencia, valor: string): void {
    const texto = ['clase', 'tipo', 'fecha_inicio', 'fecha_fin'].includes(campo);
    this.ausencias.update((l) =>
      l.map((a) => (a.id !== id ? a : { ...a, [campo]: texto ? valor : Number(valor) || 0 })),
    );
  }
  protected quitarAusencia(id: number): void {
    this.ausencias.update((l) => l.filter((a) => a.id !== id));
  }

  protected agregarConcepto(): void {
    this.conceptos.update((l) => [
      ...l,
      { id: ++this.secuencia, descripcion: '', salarial: 0, no_salarial: 0 },
    ]);
  }
  protected ponerConcepto(
    id: number,
    campo: 'descripcion' | 'salarial' | 'no_salarial',
    valor: string,
  ): void {
    this.conceptos.update((l) =>
      l.map((c) =>
        c.id !== id ? c : { ...c, [campo]: campo === 'descripcion' ? valor : Number(valor) || 0 },
      ),
    );
  }
  protected quitarConcepto(id: number): void {
    this.conceptos.update((l) => l.filter((c) => c.id !== id));
  }

  protected agregarLibranza(): void {
    this.libranzas.update((l) => [...l, { id: ++this.secuencia, descripcion: '', deduccion: 0 }]);
  }
  protected ponerLibranza(id: number, campo: 'descripcion' | 'deduccion', valor: string): void {
    this.libranzas.update((l) =>
      l.map((x) =>
        x.id !== id ? x : { ...x, [campo]: campo === 'descripcion' ? valor : Number(valor) || 0 },
      ),
    );
  }
  protected quitarLibranza(id: number): void {
    this.libranzas.update((l) => l.filter((x) => x.id !== id));
  }

  /** El contrato del servidor (lo prueba el spec). Lo que está en 0 no viaja. */
  peticion(): LiquidacionPeticion {
    const f = this.form();
    const fecha = (v: string) => v || null;
    const ausencias = this.ausencias();
    const de = (clase: Ausencia['clase']) => ausencias.filter((a) => a.clase === clase);
    const devengados: Devengados = {
      dias_trabajados: f.dias_trabajados,
      sueldo_trabajado: r2(f.sueldo_trabajado),
      auxilio_transporte: r2(f.auxilio_transporte),
      viatico_ns: r2(f.viaticos),
      horas_extra: this.horas().map(({ tipo, cantidad, pago }) => ({
        tipo,
        cantidad,
        pago: r2(pago),
      })),
      vacaciones_comunes:
        f.vacaciones_pago > 0
          ? [{ cantidad: Math.max(1, f.vacaciones_dias), pago: r2(f.vacaciones_pago) }]
          : [],
      primas:
        f.primas_pago > 0
          ? { cantidad: Math.max(1, f.primas_dias), pago: r2(f.primas_pago) }
          : null,
      cesantias:
        f.cesantias_pago > 0 || f.cesantias_intereses > 0
          ? {
              pago: r2(f.cesantias_pago),
              porcentaje: 12,
              pago_intereses: r2(f.cesantias_intereses),
            }
          : null,
      incapacidades: de('INC').map((a) => ({
        fecha_inicio: fecha(a.fecha_inicio),
        fecha_fin: fecha(a.fecha_fin),
        cantidad: a.cantidad,
        tipo: a.tipo,
        pago: r2(a.pago),
      })),
      licencias: {
        maternidad_paternidad: de('MP').map((a) => ({
          fecha_inicio: fecha(a.fecha_inicio),
          fecha_fin: fecha(a.fecha_fin),
          cantidad: a.cantidad,
          pago: r2(a.pago),
        })),
        remuneradas: de('R').map((a) => ({
          fecha_inicio: fecha(a.fecha_inicio),
          fecha_fin: fecha(a.fecha_fin),
          cantidad: a.cantidad,
          pago: r2(a.pago),
        })),
        no_remuneradas: de('NR').map((a) => ({
          fecha_inicio: fecha(a.fecha_inicio),
          fecha_fin: fecha(a.fecha_fin),
          cantidad: a.cantidad,
        })),
      },
      bonificaciones:
        f.bonificacion_s > 0 || f.bonificacion_ns > 0
          ? [{ salarial: r2(f.bonificacion_s), no_salarial: r2(f.bonificacion_ns) }]
          : [],
      otros_conceptos: this.conceptos().map((c) => ({
        descripcion: c.descripcion.trim(),
        salarial: r2(c.salarial),
        no_salarial: r2(c.no_salarial),
      })),
      comisiones: f.comisiones > 0 ? [r2(f.comisiones)] : [],
    };
    const deducciones: Deducciones = {
      salud: { porcentaje: f.salud_pct, deduccion: r2(f.salud) },
      pension: { porcentaje: f.pension_pct, deduccion: r2(f.pension) },
      fondo_sp: f.fsp > 0 ? { porcentaje: f.fsp_pct, deduccion: r2(f.fsp) } : null,
      retencion_fuente: r2(f.retencion),
      libranzas: this.libranzas().map((l) => ({
        descripcion: l.descripcion.trim(),
        deduccion: r2(l.deduccion),
      })),
      anticipos: f.anticipos > 0 ? [r2(f.anticipos)] : [],
      otras: f.otras > 0 ? [r2(f.otras)] : [],
    };
    return { devengados, deducciones };
  }

  protected enviar(): void {
    const o = this.objetivo();
    if (!o || this.enviando() || this.faltan().length) return;
    this.enviando.set(true);
    this.error.set(null);
    const id = this.idNegocio();
    const peticion$: Observable<{ reenviado?: boolean }> =
      this.modo() === 'REEMPLAZAR' && o.idLiquidacion
        ? this.nomina
            .ajustar(
              id,
              o.idLiquidacion,
              { tipo: 'REEMPLAZAR', motivo: this.motivo().trim(), ...this.peticion() },
              this.llave,
            )
            .pipe(map(() => ({ reenviado: false })))
        : this.nomina.guardarLiquidacion(
            id,
            o.idPeriodo,
            o.idEmpleado,
            this.peticion(),
            this.llave,
          );
    peticion$.subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        const reenviada = r.reenviado;
        this.toast.exito(
          this.modo() === 'REEMPLAZAR'
            ? 'Nota de ajuste enviada a la DIAN'
            : reenviada
              ? 'Liquidación corregida: se reenvía a la DIAN'
              : `Liquidación de ${o.nombre} guardada`,
        );
        this.guardada.emit();
      },
      error: (err: unknown) => {
        this.enviando.set(false);
        this.error.set(errorDeEmision(err, 'No se pudo guardar la liquidación.').message);
      },
    });
  }

  protected readonly nombreCorto = nombreCorto;
}
