import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { LogoNegocioComponent } from '../logo-negocio/logo-negocio.component';
import { isPlatformBrowser } from '@angular/common';
import {
  ActivatedRoute,
  IsActiveMatchOptions,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../../auth/data-access/auth.service';
import { esSuperAdmin } from '../../../../auth/models/roles';
import { EmpresaEscalappService } from '../../../data-access/empresa-escalapp.service';
import { Observable, Subscription, combineLatest, distinctUntilChanged, filter, map } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  ArrowLeft,
  BookOpen, // CONTABILIDAD: pestaña «Contabilidad»
  Briefcase, // NOMINA: pestaña «Nómina»
  ChartColumn,
  ChevronDown,
  CalendarRange,
  CircleAlert,
  Download,
  FileText,
  Info,
  Loader2,
  ReceiptText,
  RefreshCw,
  ShoppingCart,
  Wallet,
  X,
} from '../../../../core/icons/phosphor';

import { ContadorService, guardarArchivo } from '../../../data-access/contador.service';
import {
  ArchivoDescargado,
  FiltroOrigenGasto,
  TipoCompraGasto,
} from '../../../models/contador.models';
import { ToastService } from '../../../../shared/toast/toast.service';
import {
  SEMAFORO,
  diaValido,
  etiquetaCorta,
  etiquetaFe,
  etiquetaRegimen,
  mensajeDeError,
  mensajeDeErrorDescarga,
  periodoValido,
  periodosDisponibles,
} from '../contador-utils';
import { FichaEstado } from './ficha-estado';

type Descarga = 'ventas' | 'documentos' | 'compras-gastos';

/**
 * Ficha de una empresa (Portal del contador, F0). Plan §4.3.
 *
 * Cabecera fiscal, selector de periodo (en la URL), menú «Descargar» y las pestañas de sección
 * (raya: `.ui-pestanas`). Pide el resumen una vez por empresa y periodo y lo comparte con las
 * pestañas a través de `FichaEstado`. Las secciones que la empresa no tiene no se enseñan:
 * Documentos solo si emite con EscalApp; Ventas y Compras solo en restaurante.
 */
@Component({
  selector: 'app-ficha-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule, LogoNegocioComponent],
  providers: [
    FichaEstado,
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        ArrowLeft,
        BookOpen, // CONTABILIDAD
        Briefcase, // NOMINA
        ChartColumn,
        CalendarRange,
        ChevronDown,
        CircleAlert,
        Download,
        FileText,
        Info,
        Loader2,
        ReceiptText,
        RefreshCw,
        ShoppingCart,
        Wallet,
        X,
      }),
    },
  ],
  templateUrl: './ficha-empresa.component.html',
  styleUrls: ['../contador-comun.scss', './ficha-empresa.component.scss'],
  host: {
    '(document:click)': 'cerrarMenuFuera($event)',
    '(document:keydown.escape)': 'menuAbierto.set(false)',
  },
})
export class FichaEmpresaComponent {
  private readonly contador = inject(ContadorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  protected readonly estado = inject(FichaEstado);

  protected readonly SEMAFORO = SEMAFORO;
  /**
   * La pestaña se marca por la RUTA, no por la query: con las opciones por defecto, entrar sin
   * `?periodo=` (o con `&vista=cierres`) dejaba ninguna pestaña subrayada.
   */
  protected readonly ACTIVA_SIN_QUERY: IsActiveMatchOptions = {
    paths: 'subset',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };
  protected readonly etiquetaCorta = etiquetaCorta;

  protected readonly idNegocio = this.estado.idNegocio;

  /**
   * A dónde vuelve «←». Para el super admin «Contabilidad» es la de EscalApp (2026-12-11): en la
   * ficha de EscalApp no hay a dónde volver, y la de un cliente se abrió desde «Negocios». Para
   * los demás, «Mis empresas» como siempre.
   */
  private readonly esSuper = esSuperAdmin(inject(AuthService).currentUser());
  private readonly empresaEscalapp = this.esSuper
    ? toSignal(inject(EmpresaEscalappService).empresa(), { initialValue: null })
    : signal(null).asReadonly();
  protected readonly volver = computed<{ ruta: string; texto: string } | null>(() => {
    if (!this.esSuper) return { ruta: '/admin/contador', texto: 'Mis empresas' };
    const emp = this.empresaEscalapp();
    if (emp && emp.id_negocio === Number(this.idNegocio())) return null;
    return { ruta: '/admin/negocios', texto: 'Negocios' };
  });

  protected readonly periodo = this.estado.periodo;
  protected readonly resumen = this.estado.resumen;
  protected readonly desde = this.estado.desde;
  protected readonly hasta = this.estado.hasta;
  protected readonly rango = this.estado.rango;
  protected readonly rangoIncompleto = this.estado.rangoIncompleto;
  protected readonly lapso = this.estado.lapso;
  /**
   * Lo que viaja en el enlace de cada pestaña: el mes y, si hay, el rango de días. Un valor `null`
   * no se escribe en la URL.
   */
  protected readonly parametros = computed(() => ({
    periodo: this.periodo(),
    desde: this.rango() ? this.rango()!.desde : null,
    hasta: this.rango() ? this.rango()!.hasta : null,
  }));
  /** La pestaña abierta (la última parte de la ruta): decide si el rango se aplica o se aclara. */
  private readonly rutaActual = signal('');
  /** 771-5 va por año y Nómina por mes: con un rango puesto, se aclara que ahí no aplica. */
  protected readonly rangoNoAplica = computed(() => {
    const r = this.rutaActual();
    return !!this.rango() && (r.endsWith('/compras/efectivo') || r.endsWith('/nomina'));
  });
  protected readonly textoNoAplica = computed(() =>
    this.rutaActual().endsWith('/nomina')
      ? 'La nómina se liquida por mes: aquí se usa el mes elegido, no el rango de fechas.'
      : 'El informe de pagos en efectivo (art. 771-5) es de un año completo: aquí no se usa el rango de fechas.',
  );
  protected readonly periodos = computed(() => periodosDisponibles(this.periodo()));

  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly menuAbierto = signal(false);
  protected readonly descargando = signal<Descarga | null>(null);

  /** «NIT 900…-1 · Régimen ordinario · Responsable de INC · …». */
  protected readonly lineaFiscal = computed(() => {
    const r = this.resumen();
    if (!r) return [] as string[];
    const partes: string[] = [];
    const f = r.fiscal;
    if (f?.numero_documento) partes.push(`NIT ${f.numero_documento}${f.dv ? '-' + f.dv : ''}`);
    else partes.push('Sin NIT registrado');
    if (f?.razon_social && f.razon_social !== r.nombre) partes.push(f.razon_social);
    const regimen = etiquetaRegimen(f?.regimen);
    if (regimen) partes.push(regimen);
    if (f?.responsable_iva) partes.push('Responsable de IVA');
    if (f?.responsable_inc) partes.push('Responsable de INC');
    partes.push(
      r.fe?.configurada
        ? `Factura electrónica: ${etiquetaFe(r.fe.estado, r.fe.ambiente)}`
        : 'No emite con EscalApp',
    );
    return partes;
  });

  /** Qué se puede descargar: solo lo que la empresa tiene. */
  protected readonly descargas = computed(() => {
    const lista: { id: Descarga; texto: string }[] = [];
    if (this.estado.soportado()) lista.push({ id: 'ventas', texto: 'Ventas y caja (Excel)' });
    if (this.estado.feConfigurada())
      lista.push({ id: 'documentos', texto: 'Documentos electrónicos (Excel)' });
    if (this.estado.comprasSoportado() || this.estado.gastosSoportado())
      lista.push({ id: 'compras-gastos', texto: 'Compras y gastos (Excel)' });
    return lista;
  });

  private carga: Subscription | null = null;

  constructor() {
    combineLatest([
      this.route.paramMap.pipe(map((p) => Number(p.get('id_negocio')))),
      this.route.queryParamMap.pipe(map((q) => periodoValido(q.get('periodo')))),
      this.route.queryParamMap.pipe(map((q) => diaValido(q.get('desde')))),
      this.route.queryParamMap.pipe(map((q) => diaValido(q.get('hasta')))),
    ])
      .pipe(
        distinctUntilChanged(
          (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3],
        ),
        takeUntilDestroyed(),
      )
      .subscribe(([id, periodo, desde, hasta]) => {
        this.estado.fijar(id, periodo, desde, hasta);
        this.cargar();
      });
    this.destroyRef.onDestroy(() => this.carga?.unsubscribe());

    // A 390 px las cuatro pestañas no caben y la barra se desplaza: la activa (Documentos,
    // Compras) quedaba cortada fuera de la vista. Se trae a la vista al navegar.
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((e) => {
        this.rutaActual.set(e.urlAfterRedirects.split('?')[0]);
        setTimeout(() => this.mostrarPestanaActiva());
      });
    this.rutaActual.set(this.router.url.split('?')[0]);
  }

  /** Desplaza SOLO la barra de pestañas (nunca la página) hasta la pestaña activa. */
  private mostrarPestanaActiva(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const raiz = this.host.nativeElement as HTMLElement;
    const barra = raiz.querySelector('.ui-pestanas') as HTMLElement | null;
    const activa = barra?.querySelector('.ui-pestana--on') as HTMLElement | null;
    if (!barra || !activa || barra.scrollWidth <= barra.clientWidth) return;
    const caja = barra.getBoundingClientRect();
    const pestana = activa.getBoundingClientRect();
    if (pestana.left < caja.left) barra.scrollLeft -= caja.left - pestana.left;
    else if (pestana.right > caja.right) barra.scrollLeft += pestana.right - caja.right;
  }

  protected cargar(): void {
    const id = this.idNegocio();
    if (!id || !Number.isInteger(id) || id < 1) {
      this.cargando.set(false);
      this.error.set('La dirección no corresponde a ninguna empresa.');
      return;
    }
    this.carga?.unsubscribe();
    this.cargando.set(true);
    this.error.set(null);
    this.carga = this.contador.resumen(id, this.periodo(), this.rango()).subscribe({
      next: (r) => {
        this.estado.ponerResumen(r);
        this.cargando.set(false);
        // Las pestañas de Documentos y Compras solo existen cuando llega el resumen.
        setTimeout(() => this.mostrarPestanaActiva());
      },
      error: (err) => {
        this.estado.ponerResumen(null);
        this.cargando.set(false);
        this.error.set(mensajeDeError(err, 'No se pudo abrir la ficha de esta empresa.'));
      },
    });
  }

  /** El mes es un atajo: elegirlo borra el rango de días (que de lo contrario mandaría sobre él). */
  protected elegirPeriodo(periodo: string): void {
    this.router.navigate([], {
      relativeTo: this.route.firstChild ?? this.route,
      queryParams: { periodo, desde: null, hasta: null, pagina: null },
      queryParamsHandling: 'merge',
    });
  }

  /** Cambia un extremo del rango; el otro se queda. Vacío = quitarlo. */
  protected elegirFecha(extremo: 'desde' | 'hasta', valor: string): void {
    this.router.navigate([], {
      relativeTo: this.route.firstChild ?? this.route,
      queryParams: { [extremo]: diaValido(valor), pagina: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected quitarRango(): void {
    this.router.navigate([], {
      relativeTo: this.route.firstChild ?? this.route,
      queryParams: { desde: null, hasta: null, pagina: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected alternarMenu(): void {
    this.menuAbierto.update((v) => !v);
  }

  protected cerrarMenuFuera(evento: Event): void {
    if (!this.menuAbierto()) return;
    const menu = (this.host.nativeElement as HTMLElement).querySelector('.fe-descargar');
    if (menu && !menu.contains(evento.target as Node)) this.menuAbierto.set(false);
  }

  /**
   * Lo que tiene puesto «Compras y gastos» (Todo, Compras o Gastos, y el origen de los gastos): el Excel
   * baja lo que se ve. Un filtro de adjunto o de medio sin `ver` abre en Compras, como la pantalla.
   */
  private vistaDeComprasGastos(): { tipo: TipoCompraGasto; origen?: FiltroOrigenGasto } {
    const q = (this.route.firstChild ?? this.route).snapshot.queryParamMap;
    const v = q.get('ver');
    const o = q.get('origen');
    const tipo: TipoCompraGasto =
      v === 'compras' || v === 'gastos' || v === 'todo'
        ? v
        : q.get('filtro') && q.get('filtro') !== 'todas'
          ? 'compras'
          : 'todo';
    const origen = o === 'caja' || o === 'escalapp' || o === 'portal' ? o : undefined;
    return { tipo, origen: tipo === 'gastos' ? origen : undefined };
  }

  private descargaComprasGastos(id: number, periodo: string): Observable<ArchivoDescargado> {
    const v = this.vistaDeComprasGastos();
    return this.contador.descargarComprasGastos(id, periodo, v.tipo, v.origen, this.rango());
  }

  protected descargar(tipo: Descarga): void {
    const id = this.idNegocio();
    if (!id || this.descargando()) return;
    this.menuAbierto.set(false);
    this.descargando.set(tipo);
    const periodo = this.periodo();
    const peticion: Observable<ArchivoDescargado> =
      tipo === 'ventas'
        ? this.contador.descargarVentas(id, periodo, this.rango())
        : tipo === 'documentos'
          ? this.contador.descargarReporteFe(id, periodo, this.rango())
          : this.descargaComprasGastos(id, periodo);
    peticion.subscribe({
      next: (archivo) => {
        guardarArchivo(archivo);
        this.descargando.set(null);
      },
      error: async (err) => {
        this.descargando.set(null);
        this.toast.error(await mensajeDeErrorDescarga(err, 'No se pudo descargar el archivo.'));
      },
    });
  }
}
