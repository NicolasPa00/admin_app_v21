import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, forkJoin, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  CircleAlert,
  CircleCheck,
  Coins,
  FileText,
  Info,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  TriangleAlert,
  XCircle,
} from '../../../../core/icons/phosphor';

import { ContadorService } from '../../../data-access/contador.service';
import {
  CategoriaGasto,
  ComprasGastosContador,
  FiltroCompras,
  FiltroOrigenGasto,
  FilaCompra,
  FilaCompraGasto,
  FilaGasto,
  InformeEfectivo,
  OrigenGasto,
  TipoCompraGasto,
} from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { PaginadorComponent } from '../../../../shared/paginador/paginador.component';
import {
  MEDIO_TIPO,
  SEMAFORO_EFECTIVO,
  anioDe,
  diaCorto,
  dinero,
  mensajeDeError,
  numero,
  porcentaje,
} from '../contador-utils';
import { SoporteContadorService } from '../soporte/soporte.service';
import { OrigenGastoSoporte, SoporteDeCompras } from '../soporte/soporte.models';
import { DsDialogoComponent } from '../soporte/ds-dialogo/ds-dialogo.component';
import { RegistroDialogoComponent } from '../registros/registro-dialogo/registro-dialogo.component';
import { EgresoDialogoComponent } from '../registros/egreso-dialogo/egreso-dialogo.component';
import { RegistroAnularDialogoComponent } from '../registros/anular-dialogo/anular-dialogo.component';
import { MEDIOS_REGISTRO, MedioRegistro, textoCategoria } from '../registros/registros.models';

const POR_PAGINA = 50;
const VISTAS: TipoCompraGasto[] = ['todo', 'compras', 'gastos'];
const FILTROS: FiltroCompras[] = ['todas', 'sin_adjunto', 'con_adjunto', 'efectivo', 'sin_medio'];
const ORIGENES: OrigenGasto[] = ['caja', 'negocio', 'escalapp', 'portal'];
/**
 * Los orígenes a los que se les pregunta por su documento soporte. Los gastos que el restaurante
 * anota (`negocio`) todavía no llevan DS: es la fase 4 de Compras y gastos.
 */
const ORIGENES_CON_DS: OrigenGastoSoporte[] = ['caja', 'escalapp', 'portal'];
const TEXTO_ORIGEN: Record<OrigenGasto, string> = {
  caja: 'Caja',
  negocio: 'Del negocio',
  escalapp: 'EscalApp',
  portal: 'Portal',
};
const SIN_SOPORTE: SoporteDeCompras = { habilitado: false, documentos: {} };

/**
 * Compras y gastos (Portal del contador, 2026-12-07): UNA sola pestaña.
 *
 * Antes eran dos (Compras y Gastos) y la contadora no sabía cuál usar. Ahora hay una lista de todo lo
 * que el negocio pagó, con un filtro «Todo · Compras · Gastos»:
 *   · Compra = algo para vender o preparar (carne, pan, gaseosas, desechables).
 *   · Gasto  = algo para funcionar (arriendo, servicios, gas, aseo, mantenimiento, honorarios).
 * El botón único «Registrar compra o gasto» empieza preguntando cuál de los dos es. Cada fila conserva
 * lo que traía su lista de origen (adjunto, DS, corregir y anular los del portal). El estado vive en la
 * URL: `ver` (todo|compras|gastos), `filtro` (solo compras), `origen` (solo gastos), `q` y `pagina`.
 */
@Component({
  selector: 'app-compras-gastos-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LucideAngularModule,
    PaginadorComponent,
    DsDialogoComponent,
    RegistroDialogoComponent,
    RegistroAnularDialogoComponent,
    EgresoDialogoComponent,
    RouterLink,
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
        Info,
        Paperclip,
        Pencil,
        Plus,
        RefreshCw,
        Search,
        ShoppingCart,
        TriangleAlert,
        XCircle,
      }),
    },
  ],
  templateUrl: './compras-gastos.component.html',
  styleUrls: ['../contador-comun.scss', './compras-gastos.component.scss'],
})
export class ComprasGastosEmpresaComponent {
  private readonly contador = inject(ContadorService);
  private readonly soporte = inject(SoporteContadorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly estado = inject(FichaEstado);

  protected readonly dinero = dinero;
  protected readonly numero = numero;
  protected readonly porcentaje = porcentaje;
  protected readonly diaCorto = diaCorto;
  protected readonly POR_PAGINA = POR_PAGINA;
  protected readonly MEDIO_TIPO = MEDIO_TIPO;
  protected readonly SEMAFORO_EFECTIVO = SEMAFORO_EFECTIVO;
  protected readonly TEXTO_ORIGEN = TEXTO_ORIGEN;

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  protected readonly fFiltro = computed<FiltroCompras>(() => {
    const v = this.query().get('filtro') as FiltroCompras | null;
    return v && FILTROS.includes(v) ? v : 'todas';
  });
  private readonly origenPedido = computed<OrigenGasto | undefined>(() => {
    const v = this.query().get('origen') as OrigenGasto | null;
    return v && ORIGENES.includes(v) ? v : undefined;
  });
  protected readonly fOrigen = computed<FiltroOrigenGasto>(() => this.origenPedido() ?? 'todos');
  /**
   * Qué se ve. Un filtro de adjunto o de medio solo existe para las compras, así que un enlace viejo
   * (`?filtro=sin_adjunto`, que venía de la pestaña Compras) abre en «Compras».
   */
  protected readonly vista = computed<TipoCompraGasto>(() => {
    const v = this.query().get('ver') as TipoCompraGasto | null;
    if (v && VISTAS.includes(v)) return v;
    return this.fFiltro() !== 'todas' ? 'compras' : 'todo';
  });
  protected readonly fQ = computed(() => (this.query().get('q') ?? '').slice(0, 80));
  protected readonly pagina = computed(() => Math.max(1, Number(this.query().get('pagina')) || 1));

  protected readonly mes = computed(() => this.estado.lapso());
  protected readonly datos = signal<ComprasGastosContador | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly reintentos = signal(0);

  protected readonly items = computed(() => this.datos()?.items ?? []);
  protected readonly totales = computed(() => this.datos()?.totales ?? null);
  protected readonly origenes = computed<OrigenGasto[]>(
    () => this.datos()?.origenes_disponibles ?? [],
  );
  /** El filtro de origen solo aparece viendo gastos y si hay más de uno. */
  protected readonly hayDosOrigenes = computed(() => this.origenes().length > 1);
  protected readonly sinCaja = computed(() => this.datos()?.con_caja === false);
  /**
   * ¿Decir que lo de la caja sale en la lista? Las compras de la caja sí; los egresos de caja solo si el
   * backend los trae (interruptor apagado por ahora: `origenes_disponibles` no incluye «caja»).
   */
  protected readonly avisoCaja = computed(
    () => !this.sinCaja() && (this.vista() === 'compras' || this.origenes().includes('caja')),
  );
  /** Aviso discreto de posible doble conteo de nómina (2026-12-10); no se pinta viendo solo compras. */
  protected readonly avisoNomina = computed(() =>
    this.vista() === 'compras' ? null : this.estado.avisoNomina(),
  );
  protected readonly hayPortal = computed(() => this.items().some((f) => f.origen === 'portal'));
  protected readonly hayEgresosCaja = computed(() =>
    this.items().some((f) => this.esGasto(f) && f.origen === 'caja'),
  );
  /** La columna «Registro»: corregir/anular lo del portal y «Completar» los egresos de caja. */
  protected readonly hayColumnaRegistro = computed(
    () => this.puedeRegistrar() && (this.hayPortal() || this.hayEgresosCaja()),
  );
  protected readonly hayFiltrosCompras = computed(
    () => this.vista() === 'compras' && this.datos()?.con_caja !== false,
  );

  private readonly clave = computed(() => ({
    id: this.estado.idNegocio(),
    periodo: this.estado.periodo(),
    rango: this.estado.rango(),
    vista: this.vista(),
    filtro: this.fFiltro(),
    origen: this.origenPedido(),
    q: this.fQ(),
    pagina: this.pagina(),
    intento: this.reintentos(),
  }));

  // ── Pagos en efectivo (art. 771-5 ET): tarjeta resumen del año del periodo ──
  protected readonly anio = computed(() => anioDe(this.estado.periodo()));
  protected readonly informe = signal<InformeEfectivo | null>(null);

  constructor() {
    // La tarjeta es un resumen: si falla o el módulo no la soporta, simplemente no se pinta.
    toObservable(
      computed(() => ({
        id: this.estado.idNegocio(),
        anio: this.anio(),
        intento: this.reintentos(),
      })),
    )
      .pipe(
        filter((k) => !!k.id),
        switchMap((k) =>
          this.contador.comprasEfectivo(k.id!, k.anio).pipe(catchError(() => of(null))),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((i) => this.informe.set(i && i.soportado !== false ? i : null));

    toObservable(this.clave)
      .pipe(
        filter((k) => !!k.id && !!k.periodo),
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap((k) =>
          this.contador
            .comprasGastos(k.id!, {
              periodo: k.periodo,
              desde: k.rango?.desde,
              hasta: k.rango?.hasta,
              tipo: k.vista,
              filtro: k.vista === 'compras' && k.filtro !== 'todas' ? k.filtro : undefined,
              origen: k.vista === 'gastos' ? k.origen : undefined,
              q: k.q,
              pagina: k.pagina,
              por_pagina: POR_PAGINA,
            })
            .pipe(
              catchError((err) => {
                this.error.set(mensajeDeError(err, 'No se pudieron cargar las compras y gastos.'));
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

  // ── Qué es cada fila ──
  protected esCompra(f: FilaCompraGasto): f is FilaCompra {
    return f.tipo === 'COMPRA';
  }
  protected esGasto(f: FilaCompraGasto): f is FilaGasto {
    return f.tipo === 'GASTO';
  }
  protected esPortal(f: FilaCompraGasto): boolean {
    return f.origen === 'portal';
  }
  /** La llave de una fila (tipo, libro de origen e id): el id de una compra y el de un gasto pueden coincidir. */
  protected claveFila(f: FilaCompraGasto): string {
    return `${f.tipo}:${f.origen}:${f.id}`;
  }
  protected nombre(f: FilaCompraGasto): string {
    return this.esCompra(f) ? f.proveedor || 'Sin proveedor' : f.concepto || 'Sin concepto';
  }
  /** Las líneas pequeñas bajo el nombre: concepto, referencia, categoría. */
  protected detalle(f: FilaCompraGasto): string[] {
    if (this.esCompra(f)) {
      return [
        this.esPortal(f) ? f.concepto : null,
        f.referencia ? `Ref. ${f.referencia}` : null,
      ].filter((t): t is string => !!t);
    }
    const cat = f.origen === 'escalapp' ? (f.categoria ?? '') : textoCategoria(f.categoria);
    return [f.tercero, f.referencia ? `Ref. ${f.referencia}` : null, cat].filter(
      (t): t is string => !!t,
    );
  }
  /** El total de la fila; `null` si es un gasto en moneda extranjera sin tasa. */
  protected valor(f: FilaCompraGasto): number | null {
    if (this.esCompra(f)) return f.total;
    return f.sin_tasa ? null : f.monto;
  }
  protected medioTexto(f: FilaCompraGasto): string {
    if (this.esCompra(f)) {
      if (this.esPortal(f) && f.forma_pago === 'CREDITO') return 'A crédito';
      return f.medio_pago ?? '';
    }
    return f.medio ?? '';
  }
  protected enOtraMoneda(f: FilaCompraGasto): string | null {
    if (!this.esGasto(f)) return null;
    const moneda = (f.moneda ?? '').toUpperCase();
    if (!moneda || moneda === 'COP' || f.monto_original == null) return null;
    return `${numero(f.monto_original)} ${moneda}`;
  }
  /** El enlace del adjunto, solo si es una dirección web completa (si no, «Con adjunto» sin enlace). */
  protected enlaceAdjunto(f: FilaCompra): string | null {
    const url = (f.adjunto_url ?? '').trim();
    return /^https?:\/\//i.test(url) ? url : null;
  }

  // ── Documento soporte ──
  private readonly dialogoDs = viewChild(DsDialogoComponent);
  private readonly dialogoRegistro = viewChild(RegistroDialogoComponent);
  private readonly dialogoAnular = viewChild(RegistroAnularDialogoComponent);
  private readonly dialogoEgreso = viewChild(EgresoDialogoComponent);
  protected readonly puedeRegistrar = this.estado.puedeRegistrar;
  /** Las llaves son `tipo:origen:id` (ver `claveFila`). */
  protected readonly soportes = signal<SoporteDeCompras>(SIN_SOPORTE);

  protected dsDe(f: FilaCompraGasto) {
    return this.soportes().documentos[this.claveFila(f)];
  }

  /** Cuándo se ofrece hacer el documento soporte (el proveedor no facturó). */
  protected puedeSoportar(f: FilaCompraGasto): boolean {
    if (f.estado === 'ANULADA') return false;
    // A un consumidor final no se le hace documento soporte (la DIAN exige el documento del vendedor).
    if (f.tercero_generico) return false;
    if (this.esCompra(f))
      return !this.esPortal(f) || (!f.con_factura_electronica && !f.impuesto_registrado);
    if (f.sin_tasa || f.monto == null) return false;
    // Un gasto que anotó el restaurante aún no lleva DS (fase 4); el backend también lo rechaza.
    if (f.origen === 'negocio') return false;
    return f.origen !== 'portal' || (!f.con_factura_electronica && !f.impuesto);
  }

  /** Un egreso de caja vigente: la contadora le completa la categoría y el proveedor. */
  protected puedeCompletar(f: FilaCompraGasto): boolean {
    return (
      this.puedeRegistrar() && this.esGasto(f) && f.origen === 'caja' && f.estado !== 'ANULADA'
    );
  }

  protected completar(f: FilaCompraGasto): void {
    if (!this.esGasto(f)) return;
    this.dialogoEgreso()?.abrir({
      id_movimiento: f.id,
      fecha: f.fecha,
      concepto: f.concepto ?? '',
      monto: f.monto ?? 0,
      categoria: (f.categoria as CategoriaGasto | null) ?? null,
      id_tercero: f.id_tercero ?? null,
      nota: f.nota ?? null,
      conDocumentoSoporte: !!this.dsDe(f),
    });
  }

  protected conFacturaElectronica(f: FilaCompraGasto): boolean {
    const anotado = this.esPortal(f) || (this.esGasto(f) && f.origen === 'negocio');
    return anotado && !!f.con_factura_electronica && f.estado !== 'ANULADA';
  }

  /** Lo anotó el propio negocio en su pantalla de Compras y gastos (no la contadora ni la caja). */
  protected delNegocio(f: FilaCompraGasto): boolean {
    return !!f.registrado_por_negocio;
  }

  /** ¿Hay en la lista algo que el negocio ya anotó? Entonces se recuerda no volver a registrarlo. */
  protected readonly hayDelNegocio = computed(() => this.items().some((f) => this.delNegocio(f)));

  /** Corregir y anular: solo registros del portal vigentes, sin documento soporte, y solo quien puede emitir. */
  protected puedeEditar(f: FilaCompraGasto): boolean {
    return this.puedeRegistrar() && this.esPortal(f) && f.estado !== 'ANULADA' && !this.dsDe(f);
  }

  private cargarSoportes(): void {
    const id = this.estado.idNegocio();
    const items = this.items();
    if (!id || items.length === 0) return;
    const sin = () => of(SIN_SOPORTE);
    const comprasDe = (portal: boolean) =>
      items.filter((f) => this.esCompra(f) && this.esPortal(f) === portal).map((f) => f.id);
    const gastosDe = (origen: OrigenGasto) =>
      items.filter((f) => this.esGasto(f) && f.origen === origen).map((f) => f.id);

    const pedidos: { prefijo: string; peticion: ReturnType<typeof sin> }[] = [];
    const compras = (vertical: 'restaurante' | 'portal', ids: number[], prefijo: string) => {
      if (ids.length)
        pedidos.push({
          prefijo,
          peticion: this.soporte.dsDeCompras(id, vertical, ids).pipe(catchError(() => sin())),
        });
    };
    compras('restaurante', comprasDe(false), 'COMPRA:caja');
    compras('portal', comprasDe(true), 'COMPRA:portal');
    for (const o of ORIGENES_CON_DS) {
      const ids = gastosDe(o);
      if (ids.length)
        pedidos.push({
          prefijo: `GASTO:${o}`,
          peticion: this.soporte.dsDeGastos(id, o, ids).pipe(catchError(() => sin())),
        });
    }
    if (pedidos.length === 0) return;
    forkJoin(pedidos.map((p) => p.peticion)).subscribe((respuestas) => {
      const documentos: SoporteDeCompras['documentos'] = {};
      let habilitado = false;
      respuestas.forEach((r, i) => {
        habilitado = habilitado || r.habilitado;
        for (const [k, v] of Object.entries(r.documentos))
          documentos[`${pedidos[i].prefijo}:${k}`] = v;
      });
      this.soportes.set({ habilitado, documentos });
    });
  }

  protected registrar(): void {
    // Sin tipo: el diálogo empieza preguntando «¿Qué pagó el negocio?».
    this.dialogoRegistro()?.abrirNuevo();
  }

  protected corregir(f: FilaCompraGasto): void {
    if (!f.id_registro) return;
    if (this.esCompra(f)) {
      this.dialogoRegistro()?.abrirEditar({
        id_registro: f.id_registro,
        tipo: 'COMPRA',
        fecha: f.fecha,
        id_tercero: f.id_tercero ?? null,
        referencia: f.referencia,
        concepto: f.concepto ?? '',
        categoria: null,
        subtotal: f.subtotal,
        impuesto: f.impuesto_registrado,
        medio_dian: (f.medio_dian ?? '10') as MedioRegistro,
        forma_pago: f.forma_pago ?? 'CONTADO',
        con_factura_electronica: !!f.con_factura_electronica,
        cufe: f.cufe ?? null,
      });
      return;
    }
    this.dialogoRegistro()?.abrirEditar({
      id_registro: f.id_registro,
      tipo: 'GASTO',
      fecha: f.fecha,
      id_tercero: f.id_tercero ?? null,
      referencia: f.referencia,
      concepto: f.concepto ?? '',
      categoria: (f.categoria as CategoriaGasto | null) ?? null,
      subtotal: f.subtotal ?? f.monto ?? 0,
      impuesto: f.impuesto ?? 0,
      medio_dian: (f.medio_dian ?? '47') as MedioRegistro,
      forma_pago: f.forma_pago ?? 'CONTADO',
      con_factura_electronica: !!f.con_factura_electronica,
      cufe: f.cufe ?? null,
    });
  }

  protected anular(f: FilaCompraGasto): void {
    if (!f.id_registro) return;
    this.dialogoAnular()?.abrir({
      id_registro: f.id_registro,
      concepto: this.esCompra(f) ? f.concepto || f.proveedor || 'Compra' : f.concepto || 'Gasto',
      total: this.valor(f) ?? 0,
    });
  }

  /** Después de registrar, corregir o anular: se recarga la lista y el recuadro del 771-5. */
  protected registroCambiado(): void {
    this.reintentar();
  }

  protected documentoSoporte(f: FilaCompraGasto): void {
    if (this.esPortal(f) && f.id_registro) {
      this.dialogoDs()?.abrirRegistro({
        id: f.id_registro,
        fecha: f.fecha,
        referencia: f.referencia,
        concepto: f.concepto,
        proveedor: this.esCompra(f) ? f.proveedor : f.tercero,
        identificacion: this.esCompra(f) ? f.identificacion : null,
        total: this.valor(f) ?? 0,
        idTercero: f.id_tercero ?? null,
        credito: f.forma_pago === 'CREDITO',
      });
      return;
    }
    if (this.esCompra(f)) {
      this.dialogoDs()?.abrirCompra({
        id: f.id,
        vertical: 'restaurante',
        fecha: f.fecha,
        referencia: f.referencia,
        proveedor: f.proveedor,
        identificacion: f.identificacion,
        total: f.total,
      });
      return;
    }
    // Un gasto que anotó el negocio aún no lleva DS (fase 4): `puedeSoportar` no ofrece el botón.
    if (f.origen === 'negocio') return;
    this.dialogoDs()?.abrirGasto({
      id: f.id,
      gasto: f.origen,
      fecha: f.fecha,
      referencia: f.referencia,
      concepto: f.concepto,
      proveedor: f.tercero,
      identificacion: null,
      total: f.monto ?? 0,
      // Un egreso de caja con el proveedor anotado: el documento sale a su nombre.
      idTercero: f.origen === 'caja' ? (f.id_tercero ?? null) : null,
    });
  }

  protected soporteEmitido(): void {
    this.cargarSoportes();
  }

  // ── Filtros (todos viven en la URL) ──
  protected filtrar(cambios: Record<string, string | number | null>): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pagina: null, ...cambios },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Cambiar de «Todo» a «Compras» o «Gastos» limpia el filtro del otro tipo. */
  protected elegirVista(v: TipoCompraGasto): void {
    this.filtrar({ ver: v === 'todo' ? null : v, filtro: null, origen: null });
  }

  protected elegirFiltro(f: FiltroCompras): void {
    this.filtrar({ ver: 'compras', filtro: f === 'todas' ? null : f });
  }

  protected elegirOrigen(o: FiltroOrigenGasto): void {
    this.filtrar({ ver: 'gastos', origen: o === 'todos' ? null : o });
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
}
