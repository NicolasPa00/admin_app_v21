import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, forkJoin, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Briefcase,
  CircleAlert,
  Download,
  Info,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  TriangleAlert,
  UserMinus,
  UserPlus,
  Users,
} from '../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../../shared/toast/toast.service';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { diaCorto, dinero, fechaHora, mensajeDeError, paredBogota } from '../contador-utils';
import { errorDeEmision, nuevaLlave } from '../emitir/emision.service';
import { EmpleadoDialogoComponent } from './empleado-dialogo/empleado-dialogo.component';
import { LiquidacionDialogoComponent } from './liquidacion-dialogo/liquidacion-dialogo.component';
import { Empleado, EstadoNomina, LiquidacionFila, PeriodoNomina } from './nomina.models';
import { NominaContadorService } from './nomina.service';
import { estadoFila, etiquetaMes, finDeMes, nombreCorto } from './nomina-utils';

type Vista = 'mes' | 'empleados';

/** Una fila del mes: el empleado y, si ya tiene, su liquidación. */
export interface FilaMes {
  id_empleado: number;
  nombre: string;
  documento: string;
  sueldo: number;
  liquidacion: LiquidacionFila | null;
}

interface Datos {
  estado: EstadoNomina;
  periodo: PeriodoNomina | null;
  empleados: Empleado[];
}

/**
 * Pestaña «Nómina» de la ficha (ADR-034 Enmienda 1, diseño §5; matriz §1 y §5).
 * «Transmisión de la nómina que usted liquida»: empleados, la liquidación de cada uno en el mes de
 * la ficha, transmitir a la DIAN y corregir con notas de ajuste. Nace apagada por negocio: sin la
 * habilitación de ESA empresa ante la DIAN solo se ve el estado vacío.
 *
 * Dos vistas del mismo módulo con botoncitos (`.ui-filtros`, la segunda raya parecería un error
 * debajo de las pestañas de la ficha): «Liquidación del mes» y «Empleados».
 */
@Component({
  selector: 'app-nomina-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LucideAngularModule,
    ModalCabeceraComponent,
    EmpleadoDialogoComponent,
    LiquidacionDialogoComponent,
  ],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Briefcase,
        CircleAlert,
        Download,
        Info,
        Loader2,
        Pencil,
        Plus,
        RefreshCw,
        Send,
        Trash2,
        TriangleAlert,
        UserMinus,
        UserPlus,
        Users,
      }),
    },
  ],
  templateUrl: './nomina.component.html',
  styleUrls: ['../emitir/emitir-comun.scss', '../contador-comun.scss', './nomina.component.scss'],
})
export class NominaEmpresaComponent {
  private readonly nomina = inject(NominaContadorService);
  private readonly ficha = inject(FichaEstado);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly dinero = dinero;
  protected readonly fechaHora = fechaHora;
  protected readonly diaCorto = diaCorto;
  /** «01-mar 2025»: la fecha de ingreso necesita el año (diaCorto no lo trae). */
  protected conAnio(dia: string | null | undefined): string {
    const p = paredBogota(dia);
    return p ? `${diaCorto(p.dia)} ${p.dia.slice(0, 4)}` : '—';
  }
  protected readonly estadoFila = estadoFila;
  protected readonly nombreCorto = nombreCorto;

  private readonly empleadoDialogo = viewChild(EmpleadoDialogoComponent);
  private readonly liquidacionDialogo = viewChild(LiquidacionDialogoComponent);
  private readonly transmitirDialogo =
    viewChild<ElementRef<HTMLDialogElement>>('transmitirDialogo');
  private readonly eliminarDialogo = viewChild<ElementRef<HTMLDialogElement>>('eliminarDialogo');

  protected readonly idNegocio = this.ficha.idNegocio;
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly vista = computed<Vista>(() =>
    this.query().get('vista') === 'empleados' ? 'empleados' : 'mes',
  );
  protected readonly mes = computed(() => etiquetaMes(this.ficha.periodo()));

  protected readonly datos = signal<Datos | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly recargas = signal(0);

  protected readonly estado = computed(() => this.datos()?.estado ?? null);
  protected readonly periodo = computed(() => this.datos()?.periodo?.periodo ?? null);
  protected readonly enPruebas = computed(() => this.estado()?.ambiente === 'PRUEBAS');
  protected readonly empleadosActivos = computed(() =>
    (this.datos()?.empleados ?? []).filter((e) => e.estado === 'A'),
  );
  protected readonly verRetirados = signal(false);
  protected readonly empleadosVisibles = computed(() =>
    (this.datos()?.empleados ?? []).filter((e) => this.verRetirados() || e.estado === 'A'),
  );

  /** Los empleados activos del mes más los que ya tienen liquidación (aunque se hayan retirado). */
  protected readonly filas = computed<FilaMes[]>(() => {
    const d = this.datos();
    if (!d) return [];
    const liqs = d.periodo?.liquidaciones ?? [];
    const porEmpleado = new Map(liqs.map((l) => [l.id_empleado, l]));
    const filas: FilaMes[] = this.empleadosActivos().map((e) => ({
      id_empleado: e.id_empleado,
      nombre: nombreCorto(e),
      documento: `${e.tipo_documento === '13' ? 'CC' : e.tipo_documento} ${e.numero_documento}`,
      sueldo: e.sueldo,
      liquidacion: porEmpleado.get(e.id_empleado) ?? null,
    }));
    for (const l of liqs) {
      if (!filas.some((f) => f.id_empleado === l.id_empleado)) {
        filas.push({
          id_empleado: l.id_empleado,
          nombre: nombreCorto(l),
          documento: l.numero_documento,
          sueldo: 0,
          liquidacion: l,
        });
      }
    }
    return filas;
  });

  protected readonly borradores = computed(
    () => this.filas().filter((f) => f.liquidacion?.estado === 'BORRADOR').length,
  );
  protected readonly sinLiquidar = computed(
    () => this.filas().filter((f) => !f.liquidacion).length,
  );
  protected readonly totales = computed(() => this.datos()?.periodo?.totales ?? null);

  // Abrir el periodo
  protected readonly fechaPago = signal('');
  protected readonly abriendo = signal(false);
  private llavePeriodo = '';
  // Transmitir
  protected readonly transmitiendo = signal(false);
  protected readonly errorTransmitir = signal<string | null>(null);
  private llaveTransmitir = '';
  // Eliminar (nota de ajuste 2)
  protected readonly aEliminar = signal<FilaMes | null>(null);
  protected readonly motivoEliminar = signal('');
  protected readonly eliminando = signal(false);
  protected readonly errorEliminar = signal<string | null>(null);
  private llaveEliminar = '';

  private readonly clave = computed(() => ({
    id: this.ficha.idNegocio(),
    periodo: this.ficha.periodo(),
    n: this.recargas(),
  }));

  constructor() {
    toObservable(this.clave)
      .pipe(
        filter((k) => !!k.id && !!k.periodo),
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap((k) => {
          const [anio, mes] = k.periodo.split('-').map(Number);
          return this.nomina.estado(k.id!).pipe(
            switchMap((estado) =>
              !estado.habilitada
                ? of<Datos>({ estado, periodo: null, empleados: [] })
                : forkJoin({
                    estado: of(estado),
                    periodo: this.nomina.periodo(k.id!, anio, mes),
                    empleados: this.nomina.empleados(k.id!, 'TODOS'),
                  }),
            ),
            catchError((err) => {
              this.error.set(mensajeDeError(err, 'No se pudo cargar la nómina.'));
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((d) => {
        this.datos.set(d);
        this.cargando.set(false);
        this.fechaPago.set(finDeMes(this.ficha.periodo()));
        this.llavePeriodo = nuevaLlave();
      });
  }

  protected recargar(): void {
    this.recargas.update((n) => n + 1);
  }

  protected elegirVista(v: Vista): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { vista: v === 'mes' ? null : v },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  // ── Empleados ───────────────────────────────────────────────
  protected nuevoEmpleado(): void {
    this.empleadoDialogo()?.abrir('crear');
  }
  protected editarEmpleado(e: Empleado): void {
    this.empleadoDialogo()?.abrir('editar', e);
  }
  protected retirarEmpleado(e: Empleado): void {
    this.empleadoDialogo()?.abrir('retirar', e);
  }

  // ── Periodo y liquidaciones ─────────────────────────────────
  protected abrirPeriodo(): void {
    const id = this.idNegocio();
    if (!id || this.abriendo() || !this.fechaPago()) return;
    const [anio, mes] = this.ficha.periodo().split('-').map(Number);
    this.abriendo.set(true);
    this.nomina
      .crearPeriodo(id, { anio, mes, fecha_pago: this.fechaPago() }, this.llavePeriodo)
      .subscribe({
        next: () => {
          this.abriendo.set(false);
          this.toast.exito(`Nómina de ${this.mes()} abierta`);
          this.recargar();
        },
        error: (err) => {
          this.abriendo.set(false);
          this.toast.error(errorDeEmision(err, 'No se pudo abrir el periodo.').message);
        },
      });
  }

  /** Liquidar o corregir: un borrador, una nueva o una rechazada por la DIAN. */
  protected liquidar(f: FilaMes): void {
    const p = this.periodo();
    if (!p) return;
    this.liquidacionDialogo()?.abrir('LIQUIDAR', {
      idPeriodo: p.id_periodo,
      idEmpleado: f.id_empleado,
      idLiquidacion: f.liquidacion?.id_liquidacion ?? null,
      nombre: f.nombre,
      sueldo: f.sueldo,
    });
  }

  protected reemplazar(f: FilaMes): void {
    const p = this.periodo();
    if (!p || !f.liquidacion) return;
    this.liquidacionDialogo()?.abrir('REEMPLAZAR', {
      idPeriodo: p.id_periodo,
      idEmpleado: f.id_empleado,
      idLiquidacion: f.liquidacion.id_liquidacion,
      nombre: f.nombre,
      sueldo: f.sueldo,
    });
  }

  /** ¿Se puede editar? Sin liquidar, en borrador o rechazada por la DIAN. */
  protected editable(f: FilaMes): boolean {
    const l = f.liquidacion;
    return (
      !l ||
      l.estado === 'BORRADOR' ||
      (l.estado === 'TRANSMITIDA' && l.estado_documento === 'RECHAZADO')
    );
  }

  protected ajustable(f: FilaMes): boolean {
    return f.liquidacion?.estado === 'TRANSMITIDA' && f.liquidacion.estado_documento === 'ACEPTADO';
  }

  protected descargar(f: FilaMes, tipo: 'pdf' | 'xml'): void {
    const l = f.liquidacion;
    const id = this.idNegocio();
    if (!l?.id_documento || !id) return;
    this.nomina.descargar(id, l.id_documento, tipo, l.numero || 'nomina').subscribe({
      error: (err) => this.toast.error(mensajeDeError(err, 'No se pudo descargar el documento.')),
    });
  }

  // ── Transmitir ──────────────────────────────────────────────
  protected pedirTransmitir(): void {
    this.llaveTransmitir = nuevaLlave();
    this.errorTransmitir.set(null);
    const d = this.transmitirDialogo()?.nativeElement;
    if (d && !d.open) d.showModal();
  }

  protected cerrarTransmitir(): void {
    if (this.transmitiendo()) return;
    this.transmitirDialogo()?.nativeElement.close();
  }

  protected transmitir(): void {
    const id = this.idNegocio();
    const p = this.periodo();
    if (!id || !p || this.transmitiendo()) return;
    this.transmitiendo.set(true);
    this.errorTransmitir.set(null);
    this.nomina.transmitir(id, p.id_periodo, this.llaveTransmitir).subscribe({
      next: (r) => {
        this.transmitiendo.set(false);
        this.transmitirDialogo()?.nativeElement.close();
        this.toast.exito(`Se están transmitiendo ${r.transmitidas} documento(s) a la DIAN`);
        // La DIAN tarda unos segundos: se recarga ya y otra vez enseguida para ver el resultado.
        this.recargar();
        setTimeout(() => this.recargar(), 6000);
      },
      error: (err) => {
        this.transmitiendo.set(false);
        this.errorTransmitir.set(errorDeEmision(err, 'No se pudo transmitir la nómina.').message);
      },
    });
  }

  // ── Eliminar (nota de ajuste tipo 2) ────────────────────────
  protected pedirEliminar(f: FilaMes): void {
    this.llaveEliminar = nuevaLlave();
    this.aEliminar.set(f);
    this.motivoEliminar.set('');
    this.errorEliminar.set(null);
    const d = this.eliminarDialogo()?.nativeElement;
    if (d && !d.open) d.showModal();
  }

  protected cerrarEliminar(): void {
    if (this.eliminando()) return;
    this.eliminarDialogo()?.nativeElement.close();
  }

  protected eliminar(): void {
    const id = this.idNegocio();
    const f = this.aEliminar();
    const m = this.motivoEliminar().trim();
    if (!id || !f?.liquidacion || this.eliminando() || m.length < 10) return;
    this.eliminando.set(true);
    this.errorEliminar.set(null);
    this.nomina
      .ajustar(
        id,
        f.liquidacion.id_liquidacion,
        { tipo: 'ELIMINAR', motivo: m },
        this.llaveEliminar,
      )
      .subscribe({
        next: () => {
          this.eliminando.set(false);
          this.eliminarDialogo()?.nativeElement.close();
          this.toast.exito('Nota de ajuste (eliminar) enviada a la DIAN');
          this.recargar();
          setTimeout(() => this.recargar(), 6000);
        },
        error: (err) => {
          this.eliminando.set(false);
          this.errorEliminar.set(
            errorDeEmision(err, 'No se pudo enviar la nota de ajuste.').message,
          );
        },
      });
  }
}
