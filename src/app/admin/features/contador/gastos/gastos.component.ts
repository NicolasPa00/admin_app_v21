import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  CircleAlert,
  CircleCheck,
  Coins,
  FileText,
  RefreshCw,
  Search,
} from '../../../../core/icons/phosphor';

import { ContadorService } from '../../../data-access/contador.service';
import { GastoContador, GastosContador, OrigenGasto } from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { PaginadorComponent } from '../../../../shared/paginador/paginador.component';
import {
  MEDIO_TIPO,
  diaCorto,
  dinero,
  etiquetaPeriodo,
  mensajeDeError,
  numero,
} from '../contador-utils';
import { SoporteContadorService } from '../soporte/soporte.service';
import { SoporteDeCompras } from '../soporte/soporte.models';
import { DsDialogoComponent } from '../soporte/ds-dialogo/ds-dialogo.component';

const POR_PAGINA = 50;
const ORIGENES: OrigenGasto[] = ['caja', 'escalapp'];

/**
 * Gastos (Portal del contador, F1 · docs/compras-y-gastos-contador.md).
 *
 * Dos orígenes: los gastos de caja del restaurante (egresos sin pedido, sin proveedor) y, solo en el
 * negocio emisor de EscalApp, los gastos a proveedores del exterior. La contadora ve el gasto tal como
 * se registró y, si el DS está habilitado, le hace su documento soporte eligiendo el tercero.
 */
@Component({
  selector: 'app-gastos-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, PaginadorComponent, DsDialogoComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        CircleCheck,
        Coins,
        FileText,
        RefreshCw,
        Search,
      }),
    },
  ],
  templateUrl: './gastos.component.html',
  styleUrls: ['../contador-comun.scss', './gastos.component.scss'],
})
export class GastosEmpresaComponent {
  private readonly contador = inject(ContadorService);
  private readonly soporte = inject(SoporteContadorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly estado = inject(FichaEstado);

  protected readonly dinero = dinero;
  protected readonly numero = numero;
  protected readonly diaCorto = diaCorto;
  protected readonly MEDIO_TIPO = MEDIO_TIPO;
  protected readonly POR_PAGINA = POR_PAGINA;

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  /** El origen que pide la URL; sin él, el servidor elige (caja, o EscalApp si el negocio es el emisor). */
  private readonly origenPedido = computed<OrigenGasto | undefined>(() => {
    const v = this.query().get('origen') as OrigenGasto | null;
    return v && ORIGENES.includes(v) ? v : undefined;
  });
  protected readonly fOrigen = computed<OrigenGasto>(
    () => this.origenPedido() ?? this.datos()?.origen ?? 'caja',
  );
  protected readonly fQ = computed(() => (this.query().get('q') ?? '').slice(0, 80));
  protected readonly pagina = computed(() => Math.max(1, Number(this.query().get('pagina')) || 1));

  protected readonly mes = computed(() => etiquetaPeriodo(this.estado.periodo()));
  protected readonly datos = signal<GastosContador | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly reintentos = signal(0);

  protected readonly items = computed(() => this.datos()?.items ?? []);
  protected readonly totales = computed(() => this.datos()?.totales ?? null);
  /** El filtro Caja · EscalApp solo aparece si el servidor ofrece los dos. */
  protected readonly hayDosOrigenes = computed(
    () => (this.datos()?.origenes_disponibles ?? []).length > 1,
  );
  protected readonly esEscalapp = computed(() => this.fOrigen() === 'escalapp');

  private readonly clave = computed(() => ({
    id: this.estado.idNegocio(),
    periodo: this.estado.periodo(),
    origen: this.origenPedido(),
    q: this.fQ(),
    pagina: this.pagina(),
    intento: this.reintentos(),
  }));

  constructor() {
    toObservable(this.clave)
      .pipe(
        filter((k) => !!k.id && !!k.periodo),
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap((k) =>
          this.contador
            .gastos(k.id!, {
              periodo: k.periodo,
              origen: k.origen,
              q: k.q,
              pagina: k.pagina,
              por_pagina: POR_PAGINA,
            })
            .pipe(
              catchError((err) => {
                this.error.set(mensajeDeError(err, 'No se pudieron cargar los gastos.'));
                return of(null);
              }),
            ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((datos) => {
        this.datos.set(datos);
        this.cargando.set(false);
        this.cargarSoportes();
      });
  }

  // ── Documento soporte por gasto ──
  private readonly dialogoDs = viewChild(DsDialogoComponent);
  protected readonly soportes = signal<SoporteDeCompras>({ habilitado: false, documentos: {} });

  private cargarSoportes(): void {
    const id = this.estado.idNegocio();
    const ids = this.items().map((g) => g.id);
    if (!id || ids.length === 0) return;
    this.soporte
      .dsDeGastos(id, this.fOrigen(), ids)
      .pipe(catchError(() => of({ habilitado: false, documentos: {} } as SoporteDeCompras)))
      .subscribe((s) => this.soportes.set(s));
  }

  protected documentoSoporte(g: GastoContador): void {
    this.dialogoDs()?.abrirGasto({
      id: g.id,
      gasto: g.origen,
      fecha: g.fecha,
      referencia: g.referencia,
      concepto: g.concepto,
      proveedor: g.tercero,
      identificacion: null,
      total: g.monto ?? 0,
    });
  }

  protected soporteEmitido(): void {
    this.cargarSoportes();
  }

  protected filtrar(cambios: Record<string, string | number | null>): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pagina: null, ...cambios },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected elegirOrigen(o: OrigenGasto): void {
    this.filtrar({ origen: o === 'caja' ? null : o });
  }

  protected buscar(texto: string): void {
    this.filtrar({ q: texto.trim() || null });
  }

  protected irAPagina(pagina: number): void {
    this.filtrar({ pagina: pagina > 1 ? pagina : null });
  }

  protected reintentar(): void {
    this.reintentos.update((n) => n + 1);
  }

  /** El monto en la moneda original, solo si el gasto no se pagó en pesos. */
  protected enOtraMoneda(g: GastoContador): string | null {
    const moneda = (g.moneda ?? '').toUpperCase();
    if (!moneda || moneda === 'COP' || g.monto_original == null) return null;
    return `${numero(g.monto_original)} ${moneda}`;
  }
}
