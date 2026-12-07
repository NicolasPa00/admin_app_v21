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
  FileText,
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
  ComprasContador,
  CompraContador,
  FiltroCompras,
  InformeEfectivo,
} from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { PaginadorComponent } from '../../../../shared/paginador/paginador.component';
import {
  MEDIO_TIPO,
  SEMAFORO_EFECTIVO,
  anioDe,
  diaCorto,
  dinero,
  etiquetaPeriodo,
  mensajeDeError,
  numero,
  porcentaje,
} from '../contador-utils';
// DOCUMENTO-SOPORTE: botón «Documento soporte» por compra
import { SoporteContadorService } from '../soporte/soporte.service';
import { SoporteDeCompras } from '../soporte/soporte.models';
import { DsDialogoComponent } from '../soporte/ds-dialogo/ds-dialogo.component';
// fin DOCUMENTO-SOPORTE
import { RegistroDialogoComponent } from '../registros/registro-dialogo/registro-dialogo.component';
import { RegistroAnularDialogoComponent } from '../registros/anular-dialogo/anular-dialogo.component';
import { MEDIOS_REGISTRO, MedioRegistro } from '../registros/registros.models';

const POR_PAGINA = 50;
const FILTROS: FiltroCompras[] = ['todas', 'sin_adjunto', 'con_adjunto', 'efectivo', 'sin_medio'];

/**
 * Compras (F0, restaurante). Plan §4.6.
 *
 * Lo que el negocio registró como compra en EscalApp, con su documento adjunto o sin él, MÁS lo que la
 * contadora anotó en el libro propio del portal (`origen: 'portal'`, pill «Portal»). El impuesto es el
 * que se anotó al registrar la compra, sin discriminar: aquí no se dice nada sobre si es deducible
 * (eso exige la factura del proveedor, que llega en F2). Las compras anuladas aparecen marcadas y no
 * suman. Quien puede emitir (CONTADOR o ADMINISTRADOR) registra, corrige y anula las del portal.
 */
@Component({
  selector: 'app-compras-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LucideAngularModule,
    PaginadorComponent,
    DsDialogoComponent,
    RegistroDialogoComponent,
    RegistroAnularDialogoComponent,
    RouterLink,
  ],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        CircleCheck,
        FileText,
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
  templateUrl: './compras.component.html',
  styleUrls: ['../contador-comun.scss', './compras.component.scss'],
})
export class ComprasEmpresaComponent {
  private readonly contador = inject(ContadorService);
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

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  protected readonly fFiltro = computed<FiltroCompras>(() => {
    const v = this.query().get('filtro') as FiltroCompras | null;
    return v && FILTROS.includes(v) ? v : 'todas';
  });
  protected readonly fQ = computed(() => (this.query().get('q') ?? '').slice(0, 80));
  protected readonly pagina = computed(() => Math.max(1, Number(this.query().get('pagina')) || 1));

  protected readonly mes = computed(() => etiquetaPeriodo(this.estado.periodo()));
  protected readonly datos = signal<ComprasContador | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly reintentos = signal(0);

  protected readonly items = computed(() => this.datos()?.items ?? []);
  protected readonly totales = computed(() => this.datos()?.totales ?? null);

  private readonly clave = computed(() => ({
    id: this.estado.idNegocio(),
    periodo: this.estado.periodo(),
    filtro: this.fFiltro(),
    q: this.fQ(),
    pagina: this.pagina(),
    intento: this.reintentos(),
  }));

  /** Sin caja propia en el módulo, solo salen los registros del portal. */
  protected readonly sinCaja = computed(() => this.datos()?.con_caja === false);
  protected readonly hayPortal = computed(() => this.items().some((c) => this.esPortal(c)));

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
            .compras(k.id!, {
              periodo: k.periodo,
              filtro: k.filtro === 'todas' ? undefined : k.filtro,
              q: k.q,
              pagina: k.pagina,
              por_pagina: POR_PAGINA,
            })
            .pipe(
              catchError((err) => {
                this.error.set(mensajeDeError(err, 'No se pudieron cargar las compras.'));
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

  // ── DOCUMENTO-SOPORTE ──
  private readonly soporte = inject(SoporteContadorService);
  private readonly dialogoDs = viewChild(DsDialogoComponent);
  private readonly dialogoRegistro = viewChild(RegistroDialogoComponent);
  private readonly dialogoAnular = viewChild(RegistroAnularDialogoComponent);
  protected readonly puedeRegistrar = this.estado.puedeRegistrar;
  /**
   * Si el DS está habilitado y qué compras ya lo tienen. Las llaves son `origen:id` porque el id de
   * una compra de la caja y el de un registro del portal pueden coincidir.
   */
  protected readonly soportes = signal<SoporteDeCompras>({ habilitado: false, documentos: {} });

  protected esPortal(c: CompraContador): boolean {
    return c.origen === 'portal';
  }

  /** La llave de una fila: de qué libro viene y su id (la de la lista y la de los DS). */
  protected claveFila(c: CompraContador): string {
    return `${c.origen === 'portal' ? 'portal' : 'caja'}:${c.id}`;
  }

  protected dsDe(c: CompraContador) {
    return this.soportes().documentos[this.claveFila(c)];
  }

  /** Un registro del portal se puede soportar si el proveedor no le dio factura electrónica ni cobró impuesto. */
  protected puedeSoportar(c: CompraContador): boolean {
    if (c.estado === 'ANULADA') return false;
    return !this.esPortal(c) || (!c.con_factura_electronica && !c.impuesto_registrado);
  }

  /** Corregir y anular: solo registros del portal vigentes, sin documento soporte, y solo quien puede emitir. */
  protected puedeEditar(c: CompraContador): boolean {
    return this.puedeRegistrar() && this.esPortal(c) && c.estado !== 'ANULADA' && !this.dsDe(c);
  }

  protected medioTexto(codigo: string | null | undefined): string {
    return MEDIOS_REGISTRO.find((m) => m.codigo === codigo)?.texto ?? '';
  }

  private cargarSoportes(): void {
    const id = this.estado.idNegocio();
    const items = this.items();
    if (!id || items.length === 0) return;
    const idsDe = (portal: boolean) =>
      items.filter((c) => this.esPortal(c) === portal).map((c) => c.id);
    const pedir = (vertical: 'restaurante' | 'portal', ids: number[]) =>
      ids.length === 0
        ? of({ habilitado: false, documentos: {} } as SoporteDeCompras)
        : this.soporte
            .dsDeCompras(id, vertical, ids)
            .pipe(catchError(() => of({ habilitado: false, documentos: {} } as SoporteDeCompras)));
    forkJoin([pedir('restaurante', idsDe(false)), pedir('portal', idsDe(true))]).subscribe(
      ([caja, portal]) => {
        const documentos: SoporteDeCompras['documentos'] = {};
        for (const [k, v] of Object.entries(caja.documentos)) documentos[`caja:${k}`] = v;
        for (const [k, v] of Object.entries(portal.documentos)) documentos[`portal:${k}`] = v;
        this.soportes.set({ habilitado: caja.habilitado || portal.habilitado, documentos });
      },
    );
  }

  protected registrarCompra(): void {
    this.dialogoRegistro()?.abrirNuevo('COMPRA');
  }

  protected corregir(c: CompraContador): void {
    if (!c.id_registro) return;
    this.dialogoRegistro()?.abrirEditar({
      id_registro: c.id_registro,
      tipo: 'COMPRA',
      fecha: c.fecha,
      id_tercero: c.id_tercero ?? null,
      referencia: c.referencia,
      concepto: c.concepto ?? '',
      categoria: null,
      subtotal: c.subtotal,
      impuesto: c.impuesto_registrado,
      medio_dian: (c.medio_dian ?? '10') as MedioRegistro,
      forma_pago: c.forma_pago ?? 'CONTADO',
      con_factura_electronica: !!c.con_factura_electronica,
      cufe: c.cufe ?? null,
    });
  }

  protected anular(c: CompraContador): void {
    if (!c.id_registro) return;
    this.dialogoAnular()?.abrir({
      id_registro: c.id_registro,
      concepto: c.concepto || c.proveedor || 'Compra',
      total: c.total,
    });
  }

  /** Después de registrar, corregir o anular: se recarga la lista y el recuadro del 771-5. */
  protected registroCambiado(): void {
    this.reintentar();
  }

  protected documentoSoporte(c: CompraContador): void {
    if (this.esPortal(c) && c.id_registro) {
      this.dialogoDs()?.abrirRegistro({
        id: c.id_registro,
        fecha: c.fecha,
        referencia: c.referencia,
        concepto: c.concepto,
        proveedor: c.proveedor,
        identificacion: c.identificacion,
        total: c.total,
        idTercero: c.id_tercero ?? null,
        credito: c.forma_pago === 'CREDITO',
      });
      return;
    }
    this.dialogoDs()?.abrirCompra({
      id: c.id,
      vertical: 'restaurante',
      fecha: c.fecha,
      referencia: c.referencia,
      proveedor: c.proveedor,
      identificacion: c.identificacion,
      total: c.total,
    });
  }

  protected soporteEmitido(): void {
    this.cargarSoportes();
  }
  // ── fin DOCUMENTO-SOPORTE ──

  protected filtrar(cambios: Record<string, string | number | null>): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pagina: null, ...cambios },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected elegirFiltro(f: FiltroCompras): void {
    this.filtrar({ filtro: f === 'todas' ? null : f });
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

  /**
   * El enlace del adjunto, solo si es una dirección web completa. `adjunto_url` es texto libre que
   * anota quien registra la compra (un enlace a la foto o al PDF); una ruta suelta no se puede abrir
   * desde aquí, así que se muestra como «Con adjunto» sin enlace en vez de inventar uno.
   */
  protected enlaceAdjunto(c: CompraContador): string | null {
    const url = (c.adjunto_url ?? '').trim();
    return /^https?:\/\//i.test(url) ? url : null;
  }
}
