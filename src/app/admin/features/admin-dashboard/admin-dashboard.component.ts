import {
  Component,
  OnInit,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  AlertCircle,
  Building2,
  ArrowRight,
  Hash,
  Phone,
  Mail,
  DollarSign,
  Receipt,
  TrendingUp,
  TrendingDown,
  Minus,
  TriangleAlert,
  Lock,
  CalendarClock,
  CalendarRange,
  X,
  Wallet,
  UtensilsCrossed,
  CalendarCheck,
  Dumbbell,
  Car,
  Store,
  Smartphone,
  Trophy,
  CircleCheck,
  Clock,
} from '../../../core/icons/phosphor';
import { inicialesNegocio } from '../../../core/utils/iniciales-negocio';

import { ModalCabeceraComponent } from '../../../shared/modal-cabecera/modal-cabecera.component';
import { AuthService, SALTO_TRAS_LOGIN } from '../../../auth/data-access/auth.service';
import { AdminService } from '../../data-access/admin.service';
import { esModuloEscalapp } from '../../data-access/empresa-escalapp.service';
import { Negocio, TipoNegocio, LoadingState, MetricasResumen } from '../../models/admin.models';
import { SUPER_ADMIN_ROL, esSoloContador } from '../../guards/admin.guard';
import { environment } from '../../../../environments/environment';
import { formatearDia } from '../../../core/utils/vigencia';
import {
  DIAS_GRACIA_PLAN,
  Vencimiento,
  enFrase,
  claseSello,
  evaluarVencimiento,
} from '../../../core/utils/estado-plan';

/** Negocio enriquecido con el nombre legible de su tipo y el estado de su plan. */
interface NegocioVista extends Negocio {
  /** El MÓDULO (CELULARES, RESTAURANTE…): decide la app a la que se entra y el ícono. */
  tipoNombre: string;
  /** Lo que se le muestra al dueño: su oficio si lo tiene («Tecnología y videojuegos»), si no el módulo. */
  oficioNombre: string;
  /** `null` cuando el backend no manda el plan: no se bloquea ni se avisa. */
  vencimiento: Vencimiento | null;
}

/** Un grupo de tarjetas del Inicio: «Requieren atención» o «Al día». */
interface GrupoNegocios {
  id: 'atencion' | 'al-dia';
  titulo: string;
  negocios: NegocioVista[];
}

/**
 * Orden de urgencia dentro de «Requieren atención»: lo que no puede entrar primero. Lo que no está
 * aquí (al día, o sin dato del plan) va al grupo «Al día».
 */
const ORDEN_URGENCIA: Readonly<Partial<Record<Vencimiento['clave'], number>>> = {
  SIN_PLAN: 0,
  VENCIDO: 1,
  GRACIA: 2,
  POR_VENCER: 3,
  PENDIENTE: 4,
};

/** Tarjeta de métrica del dashboard (solo Super Admin). */
interface KpiMetrica {
  icon: string;
  accent: 'blue' | 'green' | 'purple' | 'orange';
  label: string;
  valor: string;
  tendencia: number | null;
  sub: string;
}

/**
 * AdminDashboardComponent — Vista principal del panel administrador.
 *
 * Muestra la lista de NEGOCIOS ACTIVOS del usuario administrador
 * (no los tipos de negocio). Cada tarjeta muestra el nombre del negocio,
 * su tipo y el estado de su plan; al hacer clic se ingresa directamente a la
 * vertical correspondiente vía código de acceso SSO de un solo uso.
 *
 * ## El plan se revisa aquí, antes de salir
 *
 * Antes se mandaba al usuario a la app del negocio y era allí donde descubría que no tenía plan.
 * Ahora «Administrar» mira el plan primero:
 *   · al día / por vencer → entra directo;
 *   · en gracia (5 días tras vencer) → avisa que debe pagar y deja continuar;
 *   · vencido, por iniciar o sin plan → avisa con la fecha y no entra.
 * Quien decide de verdad sigue siendo el backend de la vertical; esto evita el viaje en balde.
 *
 * Estados de UI: loading (skeleton), error y empty state.
 */
@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        AlertCircle,
        Building2,
        ArrowRight,
        Hash,
        Phone,
        Mail,
        DollarSign,
        Receipt,
        TrendingUp,
        TrendingDown,
        Minus,
        TriangleAlert,
        Lock,
        CalendarClock,
        CalendarRange,
        X,
        Wallet,
        UtensilsCrossed,
        CalendarCheck,
        Dumbbell,
        Car,
        Store,
        Smartphone,
        Trophy,
        CircleCheck,
        Clock,
      }),
    },
  ],
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.scss',
})
export class AdminDashboardComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly adminService = inject(AdminService);
  private readonly router = inject(Router);

  protected readonly formatearDia = formatearDia;
  protected readonly diasGracia = DIAS_GRACIA_PLAN;

  // ===================== Estado reactivo =====================

  protected readonly loadingState = signal<LoadingState>('idle');
  private readonly _negocios = signal<Negocio[]>([]);
  private readonly _tipos = signal<TipoNegocio[]>([]);

  /**
   * Recién iniciada la sesión puede tocar saltar al restaurante (ver `saltarASuAppSiToca`).
   * Mientras se decide, una cortina tapa la consola: sin ella «Mis negocios» se asomaba un
   * instante antes de irse (dueño, 2026-12-15). Se lee al crear el componente, antes del primer
   * pintado; si al final no se salta, se quita y la consola se ve como siempre.
   */
  protected readonly saltando = signal(leerMarcaSalto());

  /** Negocio cuyo plan pide un aviso antes de entrar (abre el modal). */
  protected readonly aviso = signal<NegocioVista | null>(null);

  /** Usuario actual. */
  protected readonly user = this.authService.currentUser;

  /** ¿Es super administrador? */
  protected readonly isSuperAdmin = computed(() => {
    const u = this.user();
    if (!u) return false;
    return (
      u.roles_globales.some((r) => r.descripcion === SUPER_ADMIN_ROL) ||
      u.negocios.some((n) => n.roles.some((r) => r.descripcion === SUPER_ADMIN_ROL))
    );
  });

  /** Mapa id_tipo_negocio → nombre del tipo, para etiquetar cada negocio. */
  private readonly tipoNombrePorId = computed(() => {
    const m = new Map<number, string>();
    for (const t of this._tipos()) m.set(t.id_tipo_negocio, t.nombre);
    return m;
  });

  /** Negocios del usuario, enriquecidos con el nombre de su tipo y el estado del plan. */
  protected readonly negocios = computed<NegocioVista[]>(() =>
    this._negocios().map((n) => ({
      ...n,
      tipoNombre: this.tipoNombrePorId().get(n.id_tipo_negocio) ?? 'Negocio',
      oficioNombre:
        (n.id_rubro != null ? this.tipoNombrePorId().get(n.id_rubro) : undefined) ??
        this.tipoNombrePorId().get(n.id_tipo_negocio) ??
        'Negocio',
      vencimiento: n.plan === undefined ? null : evaluarVencimiento(n.plan),
    })),
  );

  /**
   * Las tarjetas en dos grupos y por urgencia. Dentro de cada clave, el que vence antes primero;
   * a igualdad, por nombre. Un grupo vacío no se devuelve (y así no se pinta su rótulo).
   */
  protected readonly grupos = computed<GrupoNegocios[]>(() => {
    const atencion: NegocioVista[] = [];
    const alDia: NegocioVista[] = [];
    for (const n of this.negocios()) {
      const clave = n.vencimiento?.clave;
      if (clave && ORDEN_URGENCIA[clave] !== undefined) atencion.push(n);
      else alDia.push(n);
    }
    const porNombre = (a: NegocioVista, b: NegocioVista) => a.nombre.localeCompare(b.nombre, 'es');
    atencion.sort(
      (a, b) =>
        ORDEN_URGENCIA[a.vencimiento!.clave]! - ORDEN_URGENCIA[b.vencimiento!.clave]! ||
        (a.vencimiento!.dias ?? 0) - (b.vencimiento!.dias ?? 0) ||
        porNombre(a, b),
    );
    return [
      { id: 'atencion' as const, titulo: 'Requieren atención', negocios: atencion },
      { id: 'al-dia' as const, titulo: 'Al día', negocios: alDia },
    ].filter((g) => g.negocios.length > 0);
  });

  /**
   * El super admin ve una LISTA, no tarjetas (2026-12-11, pedido del dueño): nombre, oficio y logo,
   * con «Administrar». El plan, el próximo pago y «Ver plan» son de la cuenta del dueño, no suyos.
   * El negocio de tipo ESCALAPP no sale: es la empresa, no un cliente al que se entre, y no tiene
   * app de vertical (su facturación, WhatsApp y contabilidad están en el menú, bloque «EscalApp»).
   */
  protected readonly listaSuper = computed<NegocioVista[]>(() =>
    this.negocios()
      .filter((n) => !esModuloEscalapp(n.tipoNombre))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
  );

  /** «Administrar» del super admin: entra igual que «Entrar», sin el aviso del plan (no paga él). */
  protected administrarComoSoporte(negocio: NegocioVista): void {
    this.entrarAlNegocio(negocio);
  }

  // ── Métricas (solo Super Admin) ─────────────────────────────
  protected readonly metricas = signal<MetricasResumen | null>(null);

  protected readonly kpis = computed<KpiMetrica[]>(() => {
    const m = this.metricas();
    if (!m) return [];
    return [
      {
        icon: 'building-2',
        accent: 'blue',
        label: 'Negocios activos hoy',
        valor: String(m.negocios_activos.valor),
        tendencia: m.negocios_activos.tendencia,
        sub: 'vs ayer',
      },
      {
        icon: 'dollar-sign',
        accent: 'green',
        label: 'Ingresos del día',
        valor: this.formatCOP(m.ingresos.valor),
        tendencia: m.ingresos.tendencia,
        sub: 'vs ayer',
      },
      {
        icon: 'receipt',
        accent: 'purple',
        label: 'Transacciones hoy',
        valor: String(m.transacciones.valor),
        tendencia: m.transacciones.tendencia,
        sub: 'vs ayer',
      },
      {
        icon: 'trending-up',
        accent: 'orange',
        label: 'Conversión a plan',
        valor: `${m.conversion.valor}%`,
        tendencia: m.conversion.tendencia,
        sub: `${m.conversion.pagados} de ${m.conversion.total} negocios`,
      },
    ];
  });

  /**
   * Mapa nombre-de-tipo → URL de la app dedicada. La key se obtiene
   * normalizando el nombre del tipo (mayúsculas + underscores).
   */
  private readonly MODULO_APPS: Record<string, string> = {
    PARQUEADERO: environment.parqueaderoAppUrl,
    RESTAURANTE: environment.negocioAppUrl,
    GIMNASIO: environment.gymAppUrl,
    TIENDA: environment.tiendaAppUrl,
    RESERVA: environment.reservaAppUrl,
    CELULARES: environment.celularesAppUrl,
    EVENTOS: environment.eventosAppUrl,
  };

  private resolveAppUrl(tipoNombre: string | undefined): string | undefined {
    if (!tipoNombre) return undefined;
    return this.MODULO_APPS[tipoNombre.toUpperCase().replace(/\s+/g, '_')];
  }

  /** El ícono de la tarjeta según el módulo: se reconoce de un vistazo qué clase de negocio es. */
  private readonly ICONO_MODULO: Record<string, string> = {
    RESTAURANTE: 'utensils-crossed',
    RESERVA: 'calendar-check',
    CELULARES: 'smartphone',
    GIMNASIO: 'dumbbell',
    PARQUEADERO: 'car',
    TIENDA: 'store',
    EVENTOS: 'trophy',
  };

  protected iconoModulo(tipoNombre: string | undefined): string {
    return this.ICONO_MODULO[(tipoNombre ?? '').toUpperCase().replace(/\s+/g, '_')] ?? 'building-2';
  }

  // ===================== Lifecycle =====================

  ngOnInit(): void {
    // Quien solo es contador no tiene Inicio: su portada es «Mis empresas». Se le manda allá
    // ANTES de pedir nada (las rutas del Inicio le contestarían 403). Sin bucle: el portal no
    // vuelve a mandar aquí, y los guards solo redirigen por el paso obligatorio.
    if (esSoloContador(this.authService.currentUser())) {
      // Recién iniciada la sesión y con un restaurante, su entrada es el Portal contable DENTRO
      // del restaurante (dueño, 2026-12-14); en cualquier otro caso, «Mis empresas» como siempre.
      if (consumirMarcaSalto()) this.saltarContadorASuApp();
      else this.router.navigateByUrl('/admin/contador', { replaceUrl: true });
      return;
    }
    this.loadData();
    if (this.isSuperAdmin()) this.loadMetricas();
  }

  // ── Helpers de métricas ─────────────────────────────────────
  protected formatCOP(n: number): string {
    return '$' + n.toLocaleString('es-CO');
  }

  protected trendIcon(t: number | null): string {
    if (t === null || t === 0) return 'minus';
    return t > 0 ? 'trending-up' : 'trending-down';
  }

  protected trendClass(t: number | null): 'up' | 'down' | 'flat' {
    if (t === null || t === 0) return 'flat';
    return t > 0 ? 'up' : 'down';
  }

  private loadMetricas(): void {
    this.adminService.getMetricasResumen().subscribe({
      next: (m) => this.metricas.set(m),
      error: () => this.metricas.set(null),
    });
  }

  // ===================== Acciones =====================

  /** «Entrar»: revisa el plan y entra, avisa y entra, o avisa y se queda. */
  protected administrar(negocio: NegocioVista): void {
    const v = negocio.vencimiento;
    if (!v || !v.requiereAviso) {
      this.entrarAlNegocio(negocio);
      return;
    }
    this.aviso.set(negocio);
  }

  protected cerrarAviso(): void {
    this.aviso.set(null);
  }

  /** Solo en gracia: el usuario leyó el aviso de pago y sigue al negocio. */
  protected continuarAlNegocio(): void {
    const negocio = this.aviso();
    if (!negocio?.vencimiento?.puedeEntrar) return;
    this.aviso.set(null);
    this.entrarAlNegocio(negocio);
  }

  /**
   * ¿El usuario es ADMINISTRADOR del negocio del aviso?
   *
   * Solo él puede pagar: `/admin/mis-pagos` está cerrado a los demás roles. Antes el aviso
   * ofrecía «Pagar plan» a cualquiera —un cajero, un mesero— y el botón llevaba a una pantalla
   * que el guard bloqueaba (decisión del usuario, 2026-09-15).
   */
  protected readonly puedePagarAviso = computed(() => {
    const negocioAviso = this.aviso();
    if (!negocioAviso) return false;
    const mio = this.user()?.negocios.find((n) => n.id_negocio === negocioAviso.id_negocio);
    return !!mio?.roles.some((r) => r.descripcion.trim().toUpperCase() === 'ADMINISTRADOR');
  });

  protected irAPagar(): void {
    this.aviso.set(null);
    this.router.navigate(['/admin/mis-pagos']);
  }

  /**
   * ¿El negocio no tiene plan y este usuario puede elegirlo? Entonces su botón es «Elegir plan»,
   * no «Administrar». Mis pagos es solo del ADMINISTRADOR del negocio (y del super admin): a un
   * cajero se le deja «Administrar», cuyo aviso le dice a quién acudir.
   */
  protected sinPlan(n: NegocioVista): boolean {
    if (n.vencimiento?.clave !== 'SIN_PLAN') return false;
    if (this.isSuperAdmin()) return true;
    const mio = this.user()?.negocios.find((x) => x.id_negocio === n.id_negocio);
    return !!mio?.roles.some((r) => r.descripcion.trim().toUpperCase() === 'ADMINISTRADOR');
  }

  /**
   * «Elegir plan» y «Ver plan»: a Mis pagos con este negocio ya elegido (`?negocio=<id>` lo
   * preselecciona).
   */
  protected elegirPlan(n: NegocioVista): void {
    this.router.navigate(['/admin/mis-pagos'], { queryParams: { negocio: n.id_negocio } });
  }

  /** El oficio en frase normal (ver `enFrase` en estado-plan.ts). */
  protected readonly enFrase = enFrase;

  /** Clases del sello del plan: el mismo mapa de color que Negocios y Mis pagos. */
  protected readonly claseSello = claseSello;

  /** Iniciales para el cuadro del negocio (no hay logo en lo que manda `/mis-negocios`). */
  protected readonly iniciales = inicialesNegocio;

  /** Negocios cuyo logo no cargó: vuelven a las iniciales. */
  private readonly _logosFallidos = signal<ReadonlySet<number>>(new Set());

  /** URL absoluta del logo (lo sirve la API: su origen, sin `/admin`), o null si no hay o falló. */
  protected urlLogo(n: Negocio): string | null {
    const ruta = n.logo_url;
    if (!ruta || this._logosFallidos().has(n.id_negocio)) return null;
    if (/^https?:\/\//i.test(ruta)) return ruta;
    return `${environment.apiUrl.replace(/\/admin\/?$/, '')}${ruta.startsWith('/') ? '' : '/'}${ruta}`;
  }

  protected logoFallido(n: Negocio): void {
    this._logosFallidos.update((s) => new Set(s).add(n.id_negocio));
  }

  /**
   * La línea gris bajo el nombre: oficio · NIT. La ciudad y el número de usuarios no vienen en
   * `/admin/mis-negocios`; cuando vengan, se suman aquí y nada más cambia.
   */
  protected lineaNegocio(n: NegocioVista): string {
    return [enFrase(n.oficioNombre), n.nit ? `NIT ${n.nit}` : ''].filter(Boolean).join(' · ');
  }

  /** Nombre del plan: en una prueba, el plan que se está probando. */
  protected nombrePlan(n: NegocioVista): string {
    const p = n.plan;
    if (!p) return '';
    return (p.es_prueba && p.nombre_plan) || p.nombre;
  }

  /**
   * Detalle bajo el nombre del plan: si es prueba, lo dice; si no, qué módulos aparte trae (por
   * feature, nunca por el nombre del plan — ADR-021). El cupo de facturas al mes no viene en
   * `/mis-negocios`: no se inventa.
   */
  protected detallePlanTarjeta(n: NegocioVista): string {
    if (n.plan?.es_prueba) return 'Prueba gratuita';
    const f = n.features ?? [];
    const wa = f.includes('asistente_ia');
    const fe = f.includes('facturacion_electronica');
    if (wa && fe) return 'Con WhatsApp y facturación';
    if (fe) return 'Con facturación electrónica';
    if (wa) return 'Con asistente de WhatsApp';
    return '';
  }

  /** Monto del próximo pago: el precio del plan. `0` es un plan sin costo. */
  protected montoPlan(n: NegocioVista): string {
    const precio = Number(n.plan?.precio ?? 0);
    return precio > 0 ? this.formatCOP(precio) : 'Sin costo';
  }

  /** La fecha del próximo pago, dicha según la situación del plan. */
  protected fechaPago(v: Vencimiento): string {
    switch (v.clave) {
      case 'PENDIENTE':
        return v.inicio ? `Inicia el ${formatearDia(v.inicio)}` : 'Aún no inicia';
      case 'GRACIA':
      case 'VENCIDO':
        return v.fin ? `Venció el ${formatearDia(v.fin)}` : 'Plan vencido';
      default:
        return v.fin ? formatearDia(v.fin) : 'Sin fecha de vencimiento';
    }
  }

  /**
   * «Ver plan» lleva a Mis pagos, que es solo del ADMINISTRADOR del negocio (y del super admin):
   * a los demás roles no se les ofrece un botón que el guard les cerraría.
   */
  protected puedeVerPlan(n: NegocioVista): boolean {
    if (this.isSuperAdmin()) return true;
    const mio = this.user()?.negocios.find((x) => x.id_negocio === n.id_negocio);
    return !!mio?.roles.some((r) => r.descripcion.trim().toUpperCase() === 'ADMINISTRADOR');
  }

  /** Ícono de la situación del plan: se lee el estado sin depender del color. */
  protected iconoSituacion(v: Vencimiento): string {
    switch (v.clave) {
      case 'AL_DIA':
        return v.fin ? 'calendar-check' : 'circle-check';
      case 'POR_VENCER':
        return 'clock';
      case 'GRACIA':
        return 'triangle-alert';
      case 'VENCIDO':
        return 'lock';
      case 'PENDIENTE':
        return 'calendar-clock';
      default:
        return 'alert-circle';
    }
  }

  /** Vencido, sin plan o por iniciar: el botón lleva candado y el aviso explica por qué. */
  protected bloqueado(n: NegocioVista): boolean {
    return !!n.vencimiento && !n.vencimiento.puedeEntrar;
  }

  /**
   * Ingresa al negocio seleccionado en su vertical.
   *
   * Pide al backend un código de acceso de un solo uso (TTL 30 s) y
   * navega a `${appUrl}/auth/callback?code=<uuid>`. La app destino canjea
   * el código por la sesión completa (token + permisos).
   */
  private entrarAlNegocio(
    negocio: Pick<NegocioVista, 'id_negocio' | 'tipoNombre'> & { id_tipo_negocio?: number },
    opciones: { destino?: string; alFallar?: () => void } = {},
  ): void {
    const fallar = (): void =>
      opciones.alFallar ? opciones.alFallar() : this.authService.logout();
    const appUrl = this.resolveAppUrl(negocio.tipoNombre);

    // Tipo sin app dedicada aún: ruta interna de placeholder.
    if (!appUrl) {
      this.router.navigate(['/dashboard/negocio', negocio.id_tipo_negocio ?? negocio.id_negocio]);
      return;
    }

    const token = this.authService.getAccessToken();
    if (!token) {
      fallar();
      return;
    }

    const moduloPath:
      | 'restaurante'
      | 'parqueadero'
      | 'gym'
      | 'tienda'
      | 'reserva'
      | 'celulares'
      | 'eventos'
      | null =
      appUrl === environment.negocioAppUrl
        ? 'restaurante'
        : appUrl === environment.parqueaderoAppUrl
          ? 'parqueadero'
          : appUrl === environment.gymAppUrl
            ? 'gym'
            : appUrl === environment.tiendaAppUrl
              ? 'tienda'
              : appUrl === environment.reservaAppUrl
                ? 'reserva'
                : appUrl === environment.celularesAppUrl
                  ? 'celulares'
                  : appUrl === environment.eventosAppUrl
                    ? 'eventos'
                    : null;

    if (!moduloPath) {
      window.location.href = `${appUrl}/`;
      return;
    }

    this.adminService
      .generarCodigoAcceso(moduloPath, {
        token,
        id_negocio: negocio.id_negocio,
      })
      .subscribe({
        next: (code) => {
          if (!code) {
            fallar();
            return;
          }
          // `destino` lo canjea el callback de la app y entra directo a esa pantalla interna.
          const destino =
            opciones.destino &&
            opciones.destino.startsWith('/') &&
            !opciones.destino.startsWith('//')
              ? `&destino=${encodeURIComponent(opciones.destino)}`
              : '';
          window.location.href = `${appUrl}/auth/callback?code=${encodeURIComponent(code)}${destino}`;
        },
        error: () => {
          // Sin código no podemos transferir sesión: forzar relogin (o lo que pida quien llama).
          fallar();
        },
      });
  }

  protected retry(): void {
    this.loadData();
  }

  // ===================== Helpers privados =====================

  /**
   * Recién iniciada la sesión (dueño, 2026-12-15): quien no es super admin y tiene UN solo
   * negocio, y ese negocio vive en una app con el panel «Mi cuenta» (restaurante; catálogo y citas
   * desde 2026-12-16, `MODULOS_CON_PANEL`), entra directo a él. Ahí lo recibe el panel de su app,
   * así que «Mis negocios» de la consola solo estorbaba. Pasa por `administrar()`, así que el
   * aviso de un plan vencido sale igual que con el botón «Entrar».
   */
  private saltarASuAppSiToca(): void {
    let marcado = false;
    try {
      marcado = sessionStorage.getItem(SALTO_TRAS_LOGIN) === '1';
      sessionStorage.removeItem(SALTO_TRAS_LOGIN);
    } catch {
      return;
    }
    const lista = this.negocios();
    const unico = lista.length === 1 ? lista[0] : null;
    const toca =
      marcado &&
      !this.isSuperAdmin() &&
      !!unico &&
      tienePanelEnSuApp(unico.tipoNombre) &&
      !this.sinPlan(unico);
    if (!toca || !unico) {
      this.saltando.set(false);
      return;
    }
    this.administrar(unico);
    // Con el aviso del plan abierto hay que ver la consola; si no, la cortina sigue hasta que el
    // navegador cambia de página.
    if (this.aviso()) this.saltando.set(false);
  }

  /**
   * Quien es SOLO contador entra, recién iniciada la sesión, al Portal contable de la app de su
   * empresa (`/cuenta/contable`): el restaurante si lleva alguno y, si no, la tienda (2026-12-16;
   * citas no tiene portal contable, ver `MODULOS_CON_PORTAL_CONTABLE`). Con varias, a la primera: el portal deja cambiar de empresa. Sin
   * ninguna, o si el salto falla, cae en «Mis empresas» (`/admin/contador`): la marca ya está
   * consumida, así que no hay bucle.
   */
  private saltarContadorASuApp(): void {
    const alPortal = (): void => {
      this.saltando.set(false);
      void this.router.navigateByUrl('/admin/contador', { replaceUrl: true });
    };
    forkJoin({
      negocios: this.adminService.getMisNegociosUsuario(),
      tipos: this.adminService.getTiposNegocio().pipe(catchError(() => of([] as TipoNegocio[]))),
    }).subscribe({
      next: ({ negocios, tipos }) => {
        const nombres = new Map(tipos.map((t) => [t.id_tipo_negocio, t.nombre]));
        const destino = negocioDelContador(
          negocios.map((n) => ({
            id_negocio: n.id_negocio,
            // `modulo` lo manda `/mis-negocios` (ADR-037); si no, el nombre del tipo.
            tipoNombre:
              (n as { modulo?: string | null }).modulo ?? nombres.get(n.id_tipo_negocio) ?? '',
          })),
        );
        if (!destino) {
          alPortal();
          return;
        }
        this.entrarAlNegocio(destino, { destino: DESTINO_CONTADOR, alFallar: alPortal });
      },
      error: alPortal,
    });
  }

  private loadData(): void {
    this.loadingState.set('loading');
    forkJoin({
      negocios: this.adminService.getMisNegociosUsuario(),
      tipos: this.adminService.getTiposNegocio().pipe(catchError(() => of([] as TipoNegocio[]))),
    }).subscribe({
      next: ({ negocios, tipos }) => {
        this._negocios.set(negocios);
        this._tipos.set(tipos);
        this.loadingState.set('success');
        this.saltarASuAppSiToca();
      },
      error: () => {
        this.saltando.set(false);
        this.loadingState.set('error');
      },
    });
  }
}

function leerMarcaSalto(): boolean {
  try {
    return (
      typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SALTO_TRAS_LOGIN) === '1'
    );
  } catch {
    return false;
  }
}

/** Pantalla de la app del oficio donde aterriza quien es solo contador. */
export const DESTINO_CONTADOR = '/cuenta/contable';

/**
 * Los módulos cuya app trae el panel «Mi cuenta» (`@escalapp/cuenta`, ADR-037): a ellos se salta
 * tras el login. Catálogo (CELULARES) y citas (RESERVA) entran el 2026-12-16; añadir uno aquí
 * SOLO cuando su app con `/cuenta` esté en producción, o el salto deja a la persona en una ruta
 * que no existe.
 */
export const MODULOS_CON_PANEL: readonly string[] = ['RESTAURANTE', 'CELULARES', 'RESERVA'];

/** ¿La app de este módulo tiene el panel «Mi cuenta»? */
export function tienePanelEnSuApp(tipoNombre: string | null | undefined): boolean {
  return MODULOS_CON_PANEL.includes((tipoNombre ?? '').trim().toUpperCase());
}

/** El primer negocio de tipo RESTAURANTE de la lista, o `null` si no tiene ninguno. */
export function restauranteDelContador<T extends { tipoNombre?: string | null }>(
  lista: readonly T[],
): T | null {
  return lista.find((n) => (n.tipoNombre ?? '').toUpperCase() === 'RESTAURANTE') ?? null;
}

/**
 * Los módulos cuya app trae el PORTAL CONTABLE (`/cuenta/contable`): adonde puede saltar el
 * contador. Citas (RESERVA) tiene panel pero NO portal contable: el contador caería en «Mi perfil»
 * sin salida en cada login (juez de cierre, 2026-12-16). Con solo citas, va a «Mis empresas».
 */
export const MODULOS_CON_PORTAL_CONTABLE: readonly string[] = ['RESTAURANTE', 'CELULARES'];

/**
 * A qué empresa entra el contador tras el login: el primer restaurante (lo de siempre) y, sin
 * ninguno, la primera tienda (catálogo). `null` si no lleva ninguna de las dos.
 */
export function negocioDelContador<T extends { tipoNombre?: string | null }>(
  lista: readonly T[],
): T | null {
  return (
    restauranteDelContador(lista) ??
    lista.find((n) =>
      MODULOS_CON_PORTAL_CONTABLE.includes((n.tipoNombre ?? '').trim().toUpperCase()),
    ) ??
    null
  );
}

/** Lee y borra la marca de «recién inició sesión»; `true` si estaba puesta. */
function consumirMarcaSalto(): boolean {
  try {
    const marcado = sessionStorage.getItem(SALTO_TRAS_LOGIN) === '1';
    sessionStorage.removeItem(SALTO_TRAS_LOGIN);
    return marcado;
  } catch {
    return false;
  }
}
