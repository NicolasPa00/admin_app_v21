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
import { catchError, combineLatest, filter, map, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Ban,
  CalendarRange,
  CircleAlert,
  Info,
  CircleCheck,
  Clock,
  Download,
  Loader2,
  Mail,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Send,
  Trash2,
  TriangleAlert,
  X,
  XCircle,
} from '../../../../core/icons/phosphor';

import { ContadorService, guardarArchivo } from '../../../data-access/contador.service';
import {
  DocumentoFe,
  DocumentosContador,
  EstadoDocumentoFe,
  TipoDocumentoFe,
} from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
// --- Portal del contador: EMISION-FV-NOTAS (ADR-034 Enmienda 1) ---
import { EmisionContadorService } from '../emitir/emision.service';
import { AlertaContador, EstadoEmision } from '../emitir/emision.models';
import { FacturaManualComponent } from '../emitir/factura-manual/factura-manual.component';
import { NotaContadorComponent } from '../emitir/nota/nota.component';
import {
  AccionDocumento,
  AccionDocumentoComponent,
} from '../emitir/accion-documento/accion-documento.component';
// --- fin EMISION-FV-NOTAS ---
import { PaginadorComponent } from '../../../../shared/paginador/paginador.component';
import { ToastService } from '../../../../shared/toast/toast.service';
import {
  ESTADO_DOCUMENTO,
  ORDEN_ESTADOS,
  TIPO_DOCUMENTO,
  diaCorto,
  dinero,
  etiquetaPeriodo,
  fechaHora,
  mensajeDeError,
  mensajeDeErrorDescarga,
} from '../contador-utils';

const POR_PAGINA = 50;

/** 'AAAA-MM-DD' si es un día que existe; si no, null. */
function diaValido(v: string | null | undefined): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v ? v : null;
}

/** «01-dic-2026». */
function diaConAnio(dia: string): string {
  return `${diaCorto(dia)}-${dia.slice(0, 4)}`;
}

/** Una acción del portal sobre un documento (EMISION-FV-NOTAS). */
interface AccionFila {
  clave: AccionDocumento | 'NC' | 'ND';
  texto: string;
  icono: string;
}
const TIPOS: TipoDocumentoFe[] = ['FV', 'POS', 'NC', 'ND', 'NAP'];

/**
 * Documentos electrónicos (F0). Plan §4.5: la tabla sin cifras inventadas.
 *
 * Filtros por estado con su conteo (`.ui-filtros`), tipo, búsqueda y paginación en el servidor.
 * Estado, tipo, búsqueda y página viven en la URL, así el «Ver» del Resumen llega filtrado y la
 * contadora puede compartir el enlace. El XML se baja con el Bearer (Blob).
 */
/** Por qué una empresa no puede emitir, en palabras del dueño (el backend manda el código). */
const MOTIVO_NO_EMITE: Record<string, string> = {
  SIN_FEATURE: 'su plan no incluye facturación electrónica',
  MODO_NINGUNO: 'la facturación electrónica está apagada',
  DATOS_INCOMPLETOS: 'faltan datos fiscales o de numeración',
  NO_ACTIVO: 'la configuración todavía no está activa',
};

@Component({
  selector: 'app-documentos-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LucideAngularModule,
    PaginadorComponent,
    FacturaManualComponent,
    NotaContadorComponent,
    AccionDocumentoComponent,
    RouterLink,
  ],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Ban,
        CalendarRange,
        CircleAlert,
        CircleCheck,
        Info,
        Clock,
        Download,
        Loader2,
        Mail,
        Pencil,
        Plus,
        ReceiptText,
        RefreshCw,
        Search,
        Send,
        Trash2,
        TriangleAlert,
        X,
        XCircle,
      }),
    },
  ],
  templateUrl: './documentos.component.html',
  styleUrls: ['../contador-comun.scss', './documentos.component.scss'],
})
export class DocumentosEmpresaComponent {
  private readonly contador = inject(ContadorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly estado = inject(FichaEstado);

  protected readonly ESTADO = ESTADO_DOCUMENTO;
  protected readonly TIPO = TIPO_DOCUMENTO;
  protected readonly TIPOS = TIPOS;
  protected readonly dinero = dinero;
  protected readonly fechaHora = fechaHora;
  protected readonly POR_PAGINA = POR_PAGINA;

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  protected readonly fEstado = computed<EstadoDocumentoFe | ''>(() => {
    const v = this.query().get('estado') as EstadoDocumentoFe | null;
    return v && v in ESTADO_DOCUMENTO ? v : '';
  });
  protected readonly fTipo = computed<TipoDocumentoFe | ''>(() => {
    const v = this.query().get('tipo') as TipoDocumentoFe | null;
    return v && TIPOS.includes(v) ? v : '';
  });
  protected readonly fQ = computed(() => (this.query().get('q') ?? '').slice(0, 80));
  /**
   * Rango de días (2026-12-04, pedido de MPP y su contadora): «del 1 al 15» o dos meses seguidos.
   * Vive en la URL como los demás filtros y, si está completo y en orden, manda sobre el mes.
   */
  protected readonly fDesde = computed(() => diaValido(this.query().get('desde')));
  protected readonly fHasta = computed(() => diaValido(this.query().get('hasta')));
  protected readonly rango = computed(() => {
    const desde = this.fDesde();
    const hasta = this.fHasta();
    return desde && hasta && desde <= hasta ? { desde, hasta } : null;
  });
  /** Solo una fecha, o al revés: se dice en vez de filtrar a medias. */
  protected readonly rangoIncompleto = computed(
    () => !this.rango() && (!!this.fDesde() || !!this.fHasta()),
  );
  protected readonly pagina = computed(() => Math.max(1, Number(this.query().get('pagina')) || 1));

  protected readonly mes = computed(() => etiquetaPeriodo(this.estado.periodo()));
  /** «noviembre de 2026» o «del 01-dic-2026 al 15-dic-2026»: lo que se está mirando. */
  protected readonly lapso = computed(() => {
    const r = this.rango();
    return r ? `del ${diaConAnio(r.desde)} al ${diaConAnio(r.hasta)}` : this.mes();
  });
  protected readonly datos = signal<DocumentosContador | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly bajando = signal<string | null>(null);
  private readonly reintentos = signal(0);

  protected readonly items = computed(() => this.datos()?.items ?? []);

  // --- Portal del contador: EMISION-FV-NOTAS (ADR-034 Enmienda 1) ---
  private readonly emision = inject(EmisionContadorService);
  private readonly dlgFactura = viewChild(FacturaManualComponent);
  private readonly dlgNota = viewChild(NotaContadorComponent);
  private readonly dlgAccion = viewChild(AccionDocumentoComponent);

  protected readonly estadoEmision = signal<EstadoEmision | null>(null);
  /** El estado de la emisión no cargó: se dice, con «Reintentar», en vez de esconder los botones. */
  protected readonly estadoFallo = signal(false);
  private readonly recargasEstado = signal(0);
  protected readonly alertas = signal<AlertaContador[]>([]);
  protected readonly TEXTO_ALERTA: Record<string, string> = {
    NC_SIN_DEVOLUCION: 'Nota crédito sin devolución de caja',
    MANUAL_SIN_CAJA: 'Factura manual sin ingreso de caja',
    POSIBLE_DUPLICADO: 'Posible duplicado confirmado',
    SOBRE_TOPE: 'Factura manual por encima de 100 UVT',
    RESP_CAMBIADAS: 'Emitida tras cambiar las responsabilidades fiscales',
  };
  protected readonly MODO: Record<string, string> = {
    LIGADO: 'Contador del negocio',
    PROPIO: 'Contador propio',
    ADMIN: 'Administrador',
  };

  /** Los botones solo se ven si el servidor dice que se puede (estado de la emisión). */
  protected readonly puedeEmitir = computed(() => !!this.estadoEmision()?.puede_emitir);
  protected readonly puedeFactura = computed(
    () => this.puedeEmitir() && !!this.estadoEmision()?.tipos?.FV?.habilitado,
  );

  /**
   * Por qué no hay «Facturar una venta» ni notas (pedido del dueño: «no le permite crear nada» y la
   * contadora no sabía por qué). Null si se puede emitir todo lo de venta.
   */
  protected readonly avisoEmision = computed<{ tono: 'error' | 'nota'; texto: string } | null>(
    () => {
      if (this.estadoFallo()) {
        return {
          tono: 'error',
          texto: 'No se pudo saber si esta empresa puede emitir documentos.',
        };
      }
      const e = this.estadoEmision();
      if (!e) return null;
      if (!e.puede_emitir) {
        return {
          tono: 'nota',
          texto:
            'Con esta sesión se ve, pero no se emite: el soporte de EscalApp emite solo entrando como el administrador del negocio.',
        };
      }
      if (!e.activo) {
        return {
          tono: 'nota',
          texto: `La facturación electrónica de esta empresa no está lista para emitir${
            MOTIVO_NO_EMITE[e.motivo ?? ''] ? `: ${MOTIVO_NO_EMITE[e.motivo ?? '']}` : ''
          }. La configura EscalApp con el negocio en «Emisión».`,
        };
      }
      const faltan = (['FV', 'NC', 'ND'] as const).filter((t) => !e.tipos?.[t]?.habilitado);
      if (faltan.length) {
        const nombres: Record<string, string> = {
          FV: 'facturas',
          NC: 'notas crédito',
          ND: 'notas débito',
        };
        return {
          tono: 'nota',
          texto: `Esta empresa aún no puede emitir ${faltan
            .map((t) => nombres[t])
            .join(', ')}: falta su rango de numeración en «Emisión» (lo registra EscalApp).`,
        };
      }
      return null;
    },
  );

  protected recargarEstado(): void {
    this.recargasEstado.update((n) => n + 1);
  }

  /** Las acciones que tiene un documento según su tipo, estado y origen (matriz §1). */
  protected acciones(d: DocumentoFe): AccionFila[] {
    const e = this.estadoEmision();
    if (!e?.puede_emitir) return [];
    const lista: AccionFila[] = [];
    const venta = d.tipo === 'FV' || d.tipo === 'POS';
    const produccion = d.ambiente === 'PRODUCCION';
    if (['RECHAZADO', 'ERROR', 'CONTINGENCIA'].includes(d.estado) && !d.descartable) {
      lista.push({ clave: 'REINTENTAR', texto: 'Reintentar', icono: 'refresh-cw' });
    }
    // Un cobro de $0 que nunca llegó a la DIAN: no hay nada que reintentar, se saca de Errores.
    if (d.descartable) {
      lista.push({ clave: 'DESCARTAR', texto: 'Descartar', icono: 'trash-2' });
    }
    if (venta && ['PENDIENTE_DATOS', 'RECHAZADO'].includes(d.estado)) {
      lista.push({ clave: 'COMPRADOR', texto: 'Corregir comprador', icono: 'pencil' });
    }
    if (d.tipo === 'FV' && d.estado === 'ACEPTADO' && produccion && !d.anulada_con_nota) {
      if (e.tipos.NC?.habilitado)
        lista.push({ clave: 'NC', texto: 'Nota crédito', icono: 'receipt-text' });
      if (e.tipos.ND?.habilitado) lista.push({ clave: 'ND', texto: 'Nota débito', icono: 'plus' });
    }
    if (['ACEPTADO', 'CONTINGENCIA'].includes(d.estado)) {
      lista.push({ clave: 'REENVIAR', texto: 'Reenviar', icono: 'mail' });
    }
    if (d.origen === 'MANUAL' && d.tipo === 'FV' && d.estado !== 'ANULADO' && !d.anulada_con_nota) {
      lista.push({ clave: 'ANULAR', texto: 'Anular', icono: 'trash-2' });
    }
    return lista;
  }

  protected nuevaFactura(): void {
    this.dlgFactura()?.abrir();
  }

  protected accionar(a: AccionFila, d: DocumentoFe): void {
    if (a.clave === 'NC' || a.clave === 'ND') {
      this.dlgNota()?.abrir(a.clave, { id: d.id, numero: d.numero });
      return;
    }
    this.dlgAccion()?.abrir(a.clave, {
      id: d.id,
      numero: d.numero,
      estado: d.estado,
      correo: d.correo_comprador ?? null,
      ultimo_error: d.ultimo_error,
    });
  }

  /** Tras emitir: recarga la lista y las alertas. */
  protected recargar(): void {
    this.reintentos.update((n) => n + 1);
    this.cargarAlertas();
  }

  private cargarAlertas(): void {
    const id = this.estado.idNegocio();
    if (!id) return;
    this.emision.alertas(id).subscribe({
      next: (a) => this.alertas.set(a),
      error: () => this.alertas.set([]),
    });
  }
  // --- fin EMISION-FV-NOTAS ---

  /** Los filtros de estado: «Todos» y los estados que tienen documentos en el mes (o el elegido). */
  protected readonly filtrosEstado = computed(() => {
    const conteo = this.datos()?.conteo_por_estado ?? {};
    const elegido = this.fEstado();
    return ORDEN_ESTADOS.filter((e) => (conteo[e] ?? 0) > 0 || e === elegido).map((e) => ({
      estado: e,
      texto: ESTADO_DOCUMENTO[e].texto,
      n: conteo[e] ?? 0,
    }));
  });

  protected readonly totalTodos = computed(() =>
    Object.values(this.datos()?.conteo_por_estado ?? {}).reduce((s, n) => s + (n ?? 0), 0),
  );

  private readonly clave = computed(() => ({
    id: this.estado.idNegocio(),
    periodo: this.estado.periodo(),
    rango: this.rango(),
    estado: this.fEstado(),
    tipo: this.fTipo(),
    q: this.fQ(),
    pagina: this.pagina(),
    intento: this.reintentos(),
  }));

  constructor() {
    // --- EMISION-FV-NOTAS: estado de la emisión y alertas, una vez por empresa ---
    combineLatest([toObservable(this.estado.idNegocio), toObservable(this.recargasEstado)])
      .pipe(
        map(([id]) => id),
        filter((id): id is number => !!id),
        tap(() => this.estadoFallo.set(false)),
        switchMap((id) =>
          this.emision.estado(id).pipe(
            catchError(() => {
              this.estadoFallo.set(true);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((e) => {
        this.estadoEmision.set(e);
        this.cargarAlertas();
      });
    // --- fin EMISION-FV-NOTAS ---
    toObservable(this.clave)
      .pipe(
        filter((k) => !!k.id && !!k.periodo),
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap((k) =>
          this.contador
            .documentos(k.id!, {
              periodo: k.periodo,
              desde: k.rango?.desde,
              hasta: k.rango?.hasta,
              estado: k.estado,
              tipo: k.tipo,
              q: k.q,
              pagina: k.pagina,
              por_pagina: POR_PAGINA,
            })
            .pipe(
              catchError((err) => {
                this.error.set(mensajeDeError(err, 'No se pudieron cargar los documentos.'));
                return of(null);
              }),
            ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((datos) => {
        this.datos.set(datos);
        this.cargando.set(false);
      });
  }

  protected filtrar(cambios: Record<string, string | number | null>): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pagina: null, ...cambios },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Cambia un extremo del rango; el otro se queda. Vacío = quitarlo. */
  protected elegirFecha(extremo: 'desde' | 'hasta', valor: string): void {
    this.filtrar({ [extremo]: diaValido(valor) });
  }

  protected quitarRango(): void {
    this.filtrar({ desde: null, hasta: null });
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

  /** La pill de la nota crédito que anula (o corrige) una factura: «Anulada con nota crédito NC1». */
  protected notaAnulacion(d: DocumentoFe): string | null {
    const n = d.nota_anulacion;
    return n ? `Anulada con nota crédito${n.numero ? ` ${n.numero}` : ''}` : null;
  }

  protected notaParcial(d: DocumentoFe): string | null {
    const p = d.notas_parciales;
    if (!p || d.nota_anulacion) return null;
    const quien = p.n === 1 && p.ultimo_numero ? `nota crédito ${p.ultimo_numero}` : `${p.n} notas crédito`;
    return `Con ${quien} (${dinero(p.total)})`;
  }

  protected restaRespectoAlTotal(d: DocumentoFe): boolean {
    return d.tipo === 'NC' || d.tipo === 'NAP';
  }

  protected bajarXml(d: DocumentoFe): void {
    const id = this.estado.idNegocio();
    if (!id || this.bajando()) return;
    this.bajando.set(d.id);
    this.contador.descargarXml(id, d.id, d.numero).subscribe({
      next: (archivo) => {
        guardarArchivo(archivo);
        this.bajando.set(null);
      },
      error: async (err) => {
        this.bajando.set(null);
        this.toast.error(await mensajeDeErrorDescarga(err, 'No se pudo descargar el XML.'));
      },
    });
  }
}
