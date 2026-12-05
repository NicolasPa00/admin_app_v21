import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Download,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  UserRound,
  Users,
} from '../../../../../core/icons/phosphor';

import { ConfirmarDialogoComponent } from '../confirmar-dialogo/confirmar-dialogo.component';
import { ToastService } from '../../../../../shared/toast/toast.service';
import { guardarArchivo } from '../../../../data-access/contador.service';
import { nuevaLlave } from '../../emitir/emision.service';
import { ContabilidadEstado } from '../contabilidad-estado';
import { ContabilidadService } from '../contabilidad.service';
import { Cuenta, ResultadoImportar } from '../contabilidad.models';
import { NATURALEZA, NIVEL, errorDeContabilidad } from '../contabilidad-utils';
import { CuentaDialogoComponent } from './cuenta-dialogo.component';
import { ImportarDialogoComponent } from './importar-dialogo.component';

type FiltroEstado = 'A' | 'I' | 'todas';

interface FilaArbol {
  cuenta: Cuenta;
  tieneHijas: boolean;
  abierta: boolean;
}

/**
 * Plan de cuentas de la empresa (C0). Árbol por niveles: clase → grupo → cuenta → subcuenta →
 * auxiliar. Sin búsqueda se ve plegado hasta lo que la contadora abra; con búsqueda (código o
 * nombre) se ven las coincidencias con su nivel.
 *
 * Empresa sin cuentas: dos caminos, sembrar el PUC de comerciantes (Decreto 2650) o importar el
 * suyo desde Excel o CSV.
 */
@Component({
  selector: 'app-plan-cuentas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LucideAngularModule,
    ConfirmarDialogoComponent,
    CuentaDialogoComponent,
    ImportarDialogoComponent,
  ],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        BookOpen,
        ChevronDown,
        ChevronRight,
        CircleAlert,
        Download,
        Layers,
        Loader2,
        Pencil,
        Plus,
        Search,
        Trash2,
        Upload,
        UserRound,
        Users,
      }),
    },
  ],
  templateUrl: './plan-cuentas.component.html',
  styleUrls: [
    '../../contador-comun.scss',
    '../contabilidad-comun.scss',
    './plan-cuentas.component.scss',
  ],
})
export class PlanCuentasComponent {
  private readonly api = inject(ContabilidadService);
  private readonly toast = inject(ToastService);
  protected readonly estado = inject(ContabilidadEstado);

  private readonly dialogoCuenta = viewChild(CuentaDialogoComponent);
  private readonly dialogoImportar = viewChild(ImportarDialogoComponent);
  private readonly dialogoEliminar = viewChild(ConfirmarDialogoComponent);

  protected readonly NIVEL = NIVEL;
  protected readonly NATURALEZA = NATURALEZA;
  protected readonly busqueda = signal('');
  protected readonly filtro = signal<FiltroEstado>('A');
  /** Cuentas desplegadas (por id). Arranca con las clases abiertas: se ven los grupos. */
  private readonly abiertas = signal<Set<number> | null>(null);
  protected readonly sembrando = signal(false);
  protected readonly porEliminar = signal<Cuenta | null>(null);
  private llaveEliminar = '';
  private llaveSembrar = nuevaLlave();

  protected readonly cuentas = computed(() => this.estado.cuentas() ?? []);
  protected readonly cargando = computed(() => this.estado.cuentas() === null);

  protected readonly cifras = computed(() => {
    const todas = this.cuentas();
    return {
      total: todas.length,
      auxiliares: todas.filter((c) => c.es_movimiento && c.estado === 'A').length,
      inactivas: todas.filter((c) => c.estado === 'I').length,
    };
  });

  private readonly conHijas = computed(() => {
    const s = new Set<number>();
    for (const c of this.cuentas()) if (c.id_padre !== null) s.add(c.id_padre);
    return s;
  });

  private readonly abiertasEfectivas = computed(() => {
    const a = this.abiertas();
    if (a) return a;
    return new Set(
      this.cuentas()
        .filter((c) => c.nivel === 1)
        .map((c) => c.id_cuenta),
    );
  });

  /** Las filas visibles: con búsqueda, las coincidencias; sin ella, el árbol según lo desplegado. */
  protected readonly filas = computed<FilaArbol[]>(() => {
    const filtro = this.filtro();
    const q = this.normal(this.busqueda());
    const conHijas = this.conHijas();
    const abiertas = this.abiertasEfectivas();
    const pasaEstado = (c: Cuenta) => filtro === 'todas' || c.estado === filtro;
    const todas = this.cuentas();

    if (q) {
      return todas
        .filter(
          (c) => pasaEstado(c) && (c.codigo.startsWith(q) || this.normal(c.nombre).includes(q)),
        )
        .slice(0, 400)
        .map((c) => ({ cuenta: c, tieneHijas: conHijas.has(c.id_cuenta), abierta: false }));
    }
    // Sin búsqueda: una cuenta se ve si todas sus mayores están abiertas.
    const porId = new Map(todas.map((c) => [c.id_cuenta, c]));
    const visible = (c: Cuenta): boolean => {
      let p = c.id_padre !== null ? porId.get(c.id_padre) : undefined;
      while (p) {
        if (!abiertas.has(p.id_cuenta)) return false;
        p = p.id_padre !== null ? porId.get(p.id_padre) : undefined;
      }
      return true;
    };
    return todas
      .filter((c) => pasaEstado(c) && visible(c))
      .map((c) => ({
        cuenta: c,
        tieneHijas: conHijas.has(c.id_cuenta),
        abierta: abiertas.has(c.id_cuenta),
      }));
  });

  protected alternar(c: Cuenta): void {
    const s = new Set(this.abiertasEfectivas());
    if (s.has(c.id_cuenta)) s.delete(c.id_cuenta);
    else s.add(c.id_cuenta);
    this.abiertas.set(s);
  }

  protected abrirHasta(nivel: number): void {
    this.abiertas.set(
      new Set(
        this.cuentas()
          .filter((c) => c.nivel < nivel)
          .map((c) => c.id_cuenta),
      ),
    );
  }

  // ── Crear, editar, eliminar ──

  protected nueva(padre: Cuenta | null = null): void {
    this.dialogoCuenta()?.abrir(padre);
  }

  protected editar(c: Cuenta): void {
    this.dialogoCuenta()?.editar(c);
  }

  protected guardada(c: Cuenta): void {
    this.toast.exito(`Cuenta ${c.codigo} guardada.`);
    // La mayor queda abierta para que se vea la nueva.
    if (c.id_padre !== null) {
      const s = new Set(this.abiertasEfectivas());
      s.add(c.id_padre);
      this.abiertas.set(s);
    }
    this.estado.recargarCuentas().subscribe();
  }

  protected pedirEliminar(c: Cuenta): void {
    this.porEliminar.set(c);
    this.llaveEliminar = nuevaLlave();
    this.dialogoEliminar()?.abrir();
  }

  protected confirmarEliminar(): void {
    const c = this.porEliminar();
    const id = this.estado.idNegocio();
    const dlg = this.dialogoEliminar();
    if (!c || !id || !dlg) return;
    this.api.eliminarCuenta(id, c.id_cuenta, this.llaveEliminar).subscribe({
      next: (r) => {
        dlg.listo();
        this.toast.exito(
          r.accion === 'INACTIVADA'
            ? `La cuenta ${r.codigo} tiene movimientos: quedó inactiva.`
            : `Cuenta ${r.codigo} eliminada.`,
        );
        this.estado.recargarCuentas().subscribe();
      },
      error: (err) => dlg.fallo(errorDeContabilidad(err, 'No se pudo eliminar la cuenta.').message),
    });
  }

  // ── Empresa sin plan ──

  protected sembrar(): void {
    const id = this.estado.idNegocio();
    if (!id || this.sembrando()) return;
    this.sembrando.set(true);
    this.api.sembrarPuc(id, this.llaveSembrar).subscribe({
      next: (r) => {
        this.sembrando.set(false);
        this.llaveSembrar = nuevaLlave();
        this.toast.exito(
          `Listo: ${r.cuentas} cuentas del PUC de comerciantes y los tipos de comprobante ${r.tipos_comprobante.join(', ')}.`,
        );
        this.estado.recargarCuentas().subscribe();
        this.estado.recargarTipos().subscribe();
      },
      error: (err) => {
        this.sembrando.set(false);
        this.toast.error(errorDeContabilidad(err, 'No se pudo crear el plan de cuentas.').message);
      },
    });
  }

  protected readonly bajandoPlantilla = signal(false);

  /** Plantilla .xlsx del PUC (C1): código, nombre y naturaleza, con ejemplo e instrucciones. */
  protected descargarPlantilla(): void {
    const id = this.estado.idNegocio();
    if (!id || this.bajandoPlantilla()) return;
    this.bajandoPlantilla.set(true);
    this.api.plantilla(id, 'puc.xlsx').subscribe({
      next: (a) => {
        this.bajandoPlantilla.set(false);
        guardarArchivo(a);
      },
      error: (err) => {
        this.bajandoPlantilla.set(false);
        this.toast.error(errorDeContabilidad(err, 'No se pudo descargar la plantilla.').message);
      },
    });
  }

  protected importar(): void {
    this.dialogoImportar()?.abrir();
  }

  protected importado(r: ResultadoImportar): void {
    this.toast.exito(
      `Plan importado: ${r.resumen.crear} cuentas nuevas y ${r.resumen.actualizar_nombre} con nombre nuevo.`,
    );
    this.estado.recargarCuentas().subscribe();
    this.estado.recargarTipos().subscribe();
  }

  protected sangria(c: Cuenta): string {
    return `${(c.nivel - 1) * 1.1}rem`;
  }

  private normal(s: string): string {
    return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  }
}
