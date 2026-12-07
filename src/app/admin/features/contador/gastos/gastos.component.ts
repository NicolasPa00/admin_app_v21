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
import { catchError, filter, forkJoin, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  CircleAlert,
  CircleCheck,
  Coins,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  XCircle,
} from '../../../../core/icons/phosphor';

import { ContadorService } from '../../../data-access/contador.service';
import {
  CategoriaGasto,
  FiltroOrigenGasto,
  GastoContador,
  GastosContador,
  OrigenGasto,
} from '../../../models/contador.models';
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
import { RegistroDialogoComponent } from '../registros/registro-dialogo/registro-dialogo.component';
import { RegistroAnularDialogoComponent } from '../registros/anular-dialogo/anular-dialogo.component';
import { MedioRegistro, textoCategoria } from '../registros/registros.models';

const POR_PAGINA = 50;
const ORIGENES: OrigenGasto[] = ['caja', 'escalapp', 'portal'];
const TEXTO_ORIGEN: Record<OrigenGasto, string> = {
  caja: 'Caja',
  escalapp: 'EscalApp',
  portal: 'Portal',
};

/**
 * Gastos (Portal del contador, F1 · docs/compras-y-gastos-contador.md).
 *
 * Tres orígenes: los gastos de caja del restaurante (egresos sin pedido, sin proveedor), los gastos a
 * proveedores del exterior del negocio emisor de EscalApp y los que la contadora anota en el libro
 * propio del portal (pill «Portal», en cualquier módulo). El filtro predeterminado es «Todos». La
 * contadora ve el gasto tal como se registró y, si el DS está habilitado, le hace su documento soporte.
 * Quien puede emitir (CONTADOR o ADMINISTRADOR) registra, corrige y anula los del portal.
 */
@Component({
  selector: 'app-gastos-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LucideAngularModule,
    PaginadorComponent,
    DsDialogoComponent,
    RegistroDialogoComponent,
    RegistroAnularDialogoComponent,
  ],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        CircleCheck,
        Coins,
        FileText,
        Pencil,
        Plus,
        RefreshCw,
        Search,
        XCircle,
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

  /** El origen que pide la URL; sin él, «Todos». */
  private readonly origenPedido = computed<OrigenGasto | undefined>(() => {
    const v = this.query().get('origen') as OrigenGasto | null;
    return v && ORIGENES.includes(v) ? v : undefined;
  });
  protected readonly fOrigen = computed<FiltroOrigenGasto>(() => this.origenPedido() ?? 'todos');
  protected readonly TEXTO_ORIGEN = TEXTO_ORIGEN;
  /** Los orígenes que ofrece el servidor para este negocio (siempre incluye el portal). */
  protected readonly origenes = computed<OrigenGasto[]>(() => this.datos()?.origenes_disponibles ?? []);
  protected readonly fQ = computed(() => (this.query().get('q') ?? '').slice(0, 80));
  protected readonly pagina = computed(() => Math.max(1, Number(this.query().get('pagina')) || 1));

  protected readonly mes = computed(() => etiquetaPeriodo(this.estado.periodo()));
  protected readonly datos = signal<GastosContador | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly reintentos = signal(0);

  protected readonly items = computed(() => this.datos()?.items ?? []);
  protected readonly totales = computed(() => this.datos()?.totales ?? null);
  /** El filtro Todos · Caja · EscalApp · Portal solo aparece si hay más de un origen. */
  protected readonly hayDosOrigenes = computed(() => this.origenes().length > 1);
  protected readonly esEscalapp = computed(() => this.fOrigen() === 'escalapp');
  protected readonly esSoloPortal = computed(() => this.fOrigen() === 'portal');
  /** La columna «Tercero» sale si alguna fila lo trae (gastos de EscalApp o registros con proveedor). */
  protected readonly conTercero = computed(() => this.items().some((g) => !!g.tercero));
  protected readonly mostrarOrigen = computed(() => this.fOrigen() === 'todos');
  protected readonly hayPortal = computed(() => this.items().some((g) => g.origen === 'portal'));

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
  private readonly dialogoRegistro = viewChild(RegistroDialogoComponent);
  private readonly dialogoAnular = viewChild(RegistroAnularDialogoComponent);
  protected readonly puedeRegistrar = this.estado.puedeRegistrar;
  /** Las llaves son `origen:id`: el id de un gasto de caja y el de un registro pueden coincidir. */
  protected readonly soportes = signal<SoporteDeCompras>({ habilitado: false, documentos: {} });

  protected claveFila(g: GastoContador): string {
    return `${g.origen}:${g.id}`;
  }

  protected dsDe(g: GastoContador) {
    return this.soportes().documentos[this.claveFila(g)];
  }

  /** Un registro del portal se soporta si el proveedor no le dio factura electrónica ni cobró impuesto. */
  protected puedeSoportar(g: GastoContador): boolean {
    if (g.estado === 'ANULADA' || g.sin_tasa || g.monto == null) return false;
    return g.origen !== 'portal' || (!g.con_factura_electronica && !g.impuesto);
  }

  protected puedeEditar(g: GastoContador): boolean {
    return this.puedeRegistrar() && g.origen === 'portal' && g.estado !== 'ANULADA' && !this.dsDe(g);
  }

  protected categoriaTexto(g: GastoContador): string {
    return g.origen === 'portal' ? textoCategoria(g.categoria) : (g.categoria ?? '');
  }

  private cargarSoportes(): void {
    const id = this.estado.idNegocio();
    const items = this.items();
    if (!id || items.length === 0) return;
    const origenes = [...new Set(items.map((g) => g.origen))];
    forkJoin(
      origenes.map((o) =>
        this.soporte
          .dsDeGastos(
            id,
            o,
            items.filter((g) => g.origen === o).map((g) => g.id),
          )
          .pipe(catchError(() => of({ habilitado: false, documentos: {} } as SoporteDeCompras))),
      ),
    ).subscribe((respuestas) => {
      const documentos: SoporteDeCompras['documentos'] = {};
      let habilitado = false;
      respuestas.forEach((r, i) => {
        habilitado = habilitado || r.habilitado;
        for (const [k, v] of Object.entries(r.documentos)) documentos[`${origenes[i]}:${k}`] = v;
      });
      this.soportes.set({ habilitado, documentos });
    });
  }

  protected registrarGasto(): void {
    this.dialogoRegistro()?.abrirNuevo('GASTO');
  }

  protected corregir(g: GastoContador): void {
    if (!g.id_registro) return;
    this.dialogoRegistro()?.abrirEditar({
      id_registro: g.id_registro,
      tipo: 'GASTO',
      fecha: g.fecha,
      id_tercero: g.id_tercero ?? null,
      referencia: g.referencia,
      concepto: g.concepto ?? '',
      categoria: (g.categoria as CategoriaGasto | null) ?? null,
      subtotal: g.subtotal ?? g.monto ?? 0,
      impuesto: g.impuesto ?? 0,
      medio_dian: (g.medio_dian ?? '47') as MedioRegistro,
      forma_pago: g.forma_pago ?? 'CONTADO',
      con_factura_electronica: !!g.con_factura_electronica,
      cufe: g.cufe ?? null,
    });
  }

  protected anular(g: GastoContador): void {
    if (!g.id_registro) return;
    this.dialogoAnular()?.abrir({
      id_registro: g.id_registro,
      concepto: g.concepto || 'Gasto',
      total: g.monto ?? 0,
    });
  }

  /** Después de registrar, corregir o anular: se recarga la lista. */
  protected registroCambiado(): void {
    this.reintentar();
  }

  protected documentoSoporte(g: GastoContador): void {
    if (g.origen === 'portal' && g.id_registro) {
      this.dialogoDs()?.abrirRegistro({
        id: g.id_registro,
        fecha: g.fecha,
        referencia: g.referencia,
        concepto: g.concepto,
        proveedor: g.tercero,
        identificacion: null,
        total: g.monto ?? 0,
        idTercero: g.id_tercero ?? null,
        credito: g.forma_pago === 'CREDITO',
      });
      return;
    }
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

  protected elegirOrigen(o: FiltroOrigenGasto): void {
    this.filtrar({ origen: o === 'todos' ? null : o });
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
