import {
  Component,
  ChangeDetectionStrategy,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterOutlet, RouterLink, RouterLinkActive, Router, NavigationEnd } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  LayoutGrid,
  Settings,
  Users,
  Store,
  Building2,
  Contact,
  History,
  ChartColumn,
  TrendingUp,
  Bot,
  MessageSquare,
  MessageCircle,
  FileText,
  Wallet,
  Gauge,
  Landmark,
  Sun,
  Moon,
  LogOut,
  ChevronRight,
  Menu,
  PanelLeft,
  PanelLeftClose,
  TriangleAlert,
  X,
  CircleHelp,
  Briefcase,
  UserCheck,
  ShieldCheck,
} from '../../core/icons/phosphor';

import { AuthService } from '../../auth/data-access/auth.service';
import { AssetService } from '../../core/services/asset.service';
import { PantallaAnchaService } from '../../core/services/pantalla-ancha.service';
import { NotificacionesBellComponent } from '../features/notificaciones/notificaciones-bell.component';
import {
  esAdministrador,
  esSoloContador,
  esSuperAdmin,
  veContador,
  veFacturacion,
  veWhatsapp,
} from '../guards/admin.guard';
import { ToastHostComponent } from '../../shared/toast/toast-host.component';
import { environment } from '../../../environments/environment';

interface NavItem {
  label: string;
  /** Etiqueta para la barra inferior del móvil, donde una larga se corta con «…». */
  corto?: string;
  icon: string;
  route: string;
  /** Si es true, solo se muestra al Super Administrador. */
  superAdmin?: boolean;
  /**
   * Si es true, solo lo ven los administradores (el dueño del negocio y el super admin). Quien
   * tiene cualquier otro rol —cajero, mesero, domiciliario…— solo ve Inicio y Configuración.
   */
  soloAdministrador?: boolean;
  /** Administrador o contador del negocio (ver `veFacturacion`). */
  facturacion?: boolean;
  /** Visible para quien `veWhatsapp`: desde el 2026-10-08, solo el super administrador. */
  whatsapp?: boolean;
  /**
   * Portal del contador (`veContador`). Quien SOLO es contador lo ve como «Mis empresas» (es su
   * portada); el dueño y el super admin, como «Contador».
   */
  contador?: boolean;
  /** Lo único que ve quien SOLO es contador, además del portal (ver `visibleNavItems`). */
  paraContador?: boolean;
}

/** Clave de localStorage para recordar si el sidebar quedó colapsado. */
const COLLAPSE_KEY = 'admin_sidebar_collapsed';

/** Dónde se recuerda que el usuario ya cerró el aviso de plan vencido. */
const PLAN_AVISO_KEY = 'admin_plan_aviso_oculto';
/** El aviso de impersonación reducido a pastilla, en esta pestaña (guarda el token de la sesión). */
const IMPERSONACION_AVISO_KEY = 'admin_impersonacion_aviso_min';

/** Cuántos accesos caben en la barra inferior del móvil; el resto va al panel «Más». */
const ATAJOS_MOVIL = 4;

/**
 * AdminLayoutComponent — Shell del panel administrativo.
 *
 * Provee la estructura compartida por todas las rutas de `/admin`:
 *  • Sidebar de navegación (colapsable en desktop, off-canvas en móvil).
 *  • Header con breadcrumb + controles (tema, notificaciones, usuario).
 *  • Área de contenido con <router-outlet>.
 *
 * El dashboard y demás vistas solo aportan su contenido; los controles
 * globales (tema/logout/notificaciones) viven aquí una sola vez.
 */
@Component({
  selector: 'app-admin-layout',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    LucideAngularModule,
    NotificacionesBellComponent,
    ToastHostComponent,
  ],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        LayoutGrid,
        Settings,
        Users,
        Store,
        Building2,
        Contact,
        History,
        ChartColumn,
        TrendingUp,
        Bot,
        MessageSquare,
        MessageCircle,
        FileText,
        Wallet,
        Gauge,
        Landmark,
        Sun,
        Moon,
        LogOut,
        ChevronRight,
        Menu,
        PanelLeft,
        PanelLeftClose,
        TriangleAlert,
        X,
        CircleHelp,
        Briefcase,
        UserCheck,
        ShieldCheck,
      }),
    },
  ],
  templateUrl: './admin-layout.component.html',
  styleUrl: './admin-layout.component.scss',
})
export class AdminLayoutComponent {
  private readonly auth = inject(AuthService);
  protected readonly assets = inject(AssetService);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly pantallaAncha = inject(PantallaAnchaService);

  // ── Navegación ──────────────────────────────────────────────
  private readonly navItems: NavItem[] = [
    { label: 'Inicio', icon: 'layout-grid', route: '/admin/dashboard' },
    { label: 'Negocios', icon: 'building-2', route: '/admin/negocios', superAdmin: true },
    { label: 'Usuarios', icon: 'users', route: '/admin/usuarios', superAdmin: true },
    { label: 'Tipos', icon: 'store', route: '/admin/registrar', superAdmin: true },
    // «Ficha 360» oculta del menú a pedido del usuario el 2026-09-23. La ruta y el componente
    // siguen como estaban: para reactivarla basta con descomentar esta línea.
    // { label: 'Ficha 360', icon: 'contact', route: '/admin/personas', superAdmin: true },
    // **Solo super admin desde el 2026-10-08.** La Bandeja del inquilino se mudó a
    // `negocio_app` (`/conversaciones`), que es donde vive su operación; lo que queda aquí es el
    // seguimiento interno: mirar a la vez todos los inquilinos y cómo se porta el asistente.
    // Se marca con `whatsapp` y no con `superAdmin` porque `veWhatsapp` es el único sitio donde
    // está escrita esa regla, y el guard de la ruta usa el mismo.
    { label: 'WhatsApp', icon: 'message-circle', route: '/admin/whatsapp', whatsapp: true },
    // Tampoco lleva `superAdmin`: el que conoce su RUT es el dueño del negocio, o su contador.
    {
      label: 'Facturación',
      icon: 'file-text',
      route: '/admin/facturacion',
      facturacion: true,
      paraContador: true,
    },
    // Portal del contador: las empresas que lleva el contador, su ficha y lo que emite. Lo ve
    // también el dueño (lo mismo que ve su contador) y el super admin (soporte). Se llama
    // «Portal del contador» y no «Contador» para no confundirlo con «Mi contador» (quién es).
    {
      label: 'Portal del contador',
      corto: 'Contador',
      icon: 'briefcase',
      route: '/admin/contador',
      contador: true,
    },
    { label: 'Intelligence', icon: 'bot', route: '/admin/intelligence', superAdmin: true },
    { label: 'Terceros', icon: 'gauge', route: '/admin/terceros', superAdmin: true },
    // Sin `superAdmin`: es la mensualidad vista por el dueño del negocio.
    { label: 'Mis pagos', icon: 'wallet', route: '/admin/mis-pagos', soloAdministrador: true },
    // «Mi contador» (ADR-034 Enmienda 1): el dueño crea, invita, acepta y quita a su contador.
    // Va DESPUÉS de «Mis pagos» para no quitarle su atajo en la barra inferior del móvil.
    {
      label: 'Mi contador',
      icon: 'user-check',
      route: '/admin/mi-contador',
      soloAdministrador: true,
    },
    { label: 'Cobranza', icon: 'wallet', route: '/admin/cobranza', superAdmin: true },
    // Pagos verificados (ADR-035): el buzón que lee los avisos del banco y los tótems de autopedido.
    {
      label: 'Pagos verificados',
      corto: 'Pagos',
      icon: 'shield-check',
      route: '/admin/pagos-verificados',
      superAdmin: true,
    },
    // El libro de caja de EscalApp: ingresos, gastos, comisiones y 4x1000. Solo los dueños.
    { label: 'Cartera', icon: 'landmark', route: '/admin/cartera', superAdmin: true },
    // «EscalApp en números»: la vista que se enseña a un interesado. Solo super admin — cruza
    // las cifras de todos los inquilinos a la vez.
    { label: 'Estadísticas', icon: 'chart-column', route: '/admin/estadisticas', superAdmin: true },
    // El embudo de pruebas: a quién llamar hoy. Interno, solo super admin.
    {
      label: 'Pruebas y conversión',
      icon: 'trending-up',
      route: '/admin/embudo',
      superAdmin: true,
    },
    { label: 'Auditoría', icon: 'history', route: '/admin/auditoria', superAdmin: true },
    // Los tutoriales que ven todos los clientes en `/ayuda`. Solo super admin: el contenido es
    // de la plataforma, no de un inquilino — lo que uno editara lo verían los demás.
    { label: 'Centro de ayuda', icon: 'circle-help', route: '/admin/ayuda', superAdmin: true },
    { label: 'Configuración', icon: 'settings', route: '/admin/configuracion', paraContador: true },
  ];

  /** ¿El usuario es Super Administrador? */
  private readonly isSuperAdmin = computed(() => esSuperAdmin(this.user()));

  /** ¿Es administrador (dueño de un negocio o super admin)? Ver `esAdministrador`. */
  private readonly esAdmin = computed(() => esAdministrador(this.user()));

  /**
   * Ítems de navegación visibles según el rol.
   *
   * Quien no es administrador solo ve «Inicio» y «Configuración»: WhatsApp, Facturación y Mis pagos
   * llevan `soloAdministrador` y las rutas están cerradas con el mismo criterio (`adminGuard`), así
   * que ocultarlas aquí no es lo único que las protege. El backend decide además qué datos entrega.
   */
  protected readonly visibleNavItems = computed<NavItem[]>(() => {
    // Quien SOLO es contador ve tres cosas: «Mis empresas» (su portada, primero), «Facturación» y
    // «Configuración». Ni Inicio ni nada más: el resto del panel le contestaría 403
    // (`candadoAdmin` en el backend), y el Inicio lo devolvería a su portada de todos modos.
    if (this.soloContador()) {
      const portal = this.navItems.find((i) => i.contador);
      return [
        ...(portal ? [{ ...portal, label: 'Mis empresas' }] : []),
        ...this.navItems.filter((i) => i.paraContador),
      ];
    }
    return this.navItems.filter((item) => {
      if (item.superAdmin && !this.isSuperAdmin()) return false;
      if (item.soloAdministrador && !this.esAdmin()) return false;
      if (item.facturacion && !veFacturacion(this.user())) return false;
      if (item.whatsapp && !veWhatsapp(this.user())) return false;
      if (item.contador && !veContador(this.user())) return false;
      return true;
    });
  });

  /**
   * ¿Es SOLO contador? Además del menú, decide si se pinta la campana: sus avisos (conversaciones
   * de WhatsApp que esperan respuesta, notificaciones del negocio) no son para el contador, y las
   * rutas que la alimentan están fuera de lo que el backend le deja leer.
   */
  protected readonly soloContador = computed(() => esSoloContador(this.user()));

  /**
   * Reparto para el móvil: los primeros van a la barra inferior, el resto al panel «Más».
   * Se corta sobre la lista ya filtrada por rol, así a quien ve pocas pantallas no se le
   * esconde ninguna. «Más» siempre existe porque ahí vive «Cerrar sesión».
   */
  protected readonly principalesMovil = computed(() =>
    this.visibleNavItems().slice(0, ATAJOS_MOVIL),
  );
  protected readonly secundariosMovil = computed(() => this.visibleNavItems().slice(ATAJOS_MOVIL));
  protected readonly masAbierto = signal(false);

  protected alternarMas(): void {
    this.masAbierto.update((v) => !v);
  }

  protected cerrarMas(): void {
    this.masAbierto.set(false);
  }

  // ── Estado de UI ────────────────────────────────────────────
  /**
   * Cómo lo quiere el usuario cuando nadie le impone nada. Solo lo cambia el botón del sidebar,
   * y es lo único que se guarda en `localStorage`.
   *
   * Existe separado de `collapsed` porque hay pantallas que lo colapsan por su cuenta (ver
   * abajo): sin esta copia, entrar y salir de una de ellas dejaría el menú cerrado para siempre
   * a quien lo tenía abierto.
   */
  private readonly preferenciaColapsado = signal(this.readCollapsed());
  protected readonly collapsed = signal(this.readCollapsed());
  protected readonly mobileOpen = signal(false);

  // ── Aviso de plan vencido (periodo de gracia) ───────────────
  /**
   * El plan venció pero el negocio sigue operando sus 5 días de gracia.
   * La "X" oculta el aviso solo para ESTA sesión: lo cerrado se guarda contra el
   * token actual, así que al volver a iniciar sesión vuelve a aparecer.
   */
  private readonly planAvisoCerrado = signal(this.readPlanAvisoCerrado());
  protected readonly negocioEnGracia = this.auth.negocioEnGracia;
  protected readonly diasGraciaPlan = this.auth.diasGraciaPlan;
  protected readonly mostrarAvisoPlan = computed(
    () => !!this.negocioEnGracia() && !this.planAvisoCerrado(),
  );

  protected ocultarAvisoPlan(): void {
    this.planAvisoCerrado.set(true);
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.setItem(PLAN_AVISO_KEY, this.auth.getAccessToken() ?? '');
    } catch {
      // No-op: sin almacenamiento el aviso simplemente reaparece al recargar.
    }
  }

  private readPlanAvisoCerrado(): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    try {
      const guardado = localStorage.getItem(PLAN_AVISO_KEY);
      const token = this.auth.getAccessToken();
      return !!guardado && !!token && guardado === token;
    } catch {
      return false;
    }
  }

  // ── Derivados de sesión ─────────────────────────────────────
  protected readonly user = this.auth.currentUser;
  /** ¿La sesión actual es una impersonación de super admin? */
  protected readonly isImpersonating = this.auth.isImpersonating;
  protected readonly displayName = computed(() => {
    const u = this.user();
    return u ? `${u.primer_nombre} ${u.primer_apellido}` : '';
  });
  protected readonly initials = computed(() => {
    const u = this.user();
    if (!u) return '';
    return `${u.primer_nombre?.[0] ?? ''}${u.primer_apellido?.[0] ?? ''}`.toUpperCase();
  });

  // ── Breadcrumb derivado de la URL activa ────────────────────
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /**
   * Conversaciones necesita el ancho, y el menú se aparta solo.
   *
   * Son dos paneles —lista y hilo— dentro de un área que ya comparte con el sidebar: con el menú
   * abierto, la columna del chat se queda sin sitio y las burbujas se parten en tres renglones.
   *
   * No se decide por la URL: `/admin/whatsapp` también enseña la vista de conexión del número,
   * que es una pantalla normal y no tenía por qué colapsar nada. Lo pide quien lo necesita
   * (`PantallaAnchaService`, hoy la Bandeja) mientras está en pantalla, y aquí solo se obedece.
   *
   * No es una imposición permanente: el botón del sidebar sigue funcionando dentro de la
   * sección, y al salir vuelve lo que el usuario tenía. Solo un clic suyo cambia la preferencia.
   */
  private readonly colapsoAutomatico = effect(() => {
    const pide = this.pantallaAncha.pide();
    untracked(() => this.collapsed.set(pide ? true : this.preferenciaColapsado()));
  });

  /**
   * El botón flotante de WhatsApp solo en el inicio.
   *
   * Es un enlace de soporte —«¿necesitas ayuda?»— y estaba fijo en TODAS las pantallas, pegado
   * a la esquina inferior derecha. En la Bandeja se sentaba justo encima del cuadro de escribir
   * y tapaba el botón de enviar: un botón de ayuda estorbando el trabajo real.
   *
   * Va por lista blanca y no por lista negra: la siguiente pantalla con algo en esa esquina no
   * tendría por qué acordarse de este archivo.
   */
  protected readonly mostrarWaFab = computed(() => {
    const url = this.currentUrl().split('?')[0].replace(/\/$/, '');
    return url === '/admin' || url.endsWith('/admin/dashboard') || url.endsWith('/admin/contador');
  });

  /** `/ayuda/ir` con la ruta actual (sin query ni fragmento): el backend la resuelve por prefijo. */
  protected readonly enlaceAyuda = computed(() => {
    const ruta = this.currentUrl().split('?')[0].split('#')[0];
    return `/ayuda/ir?app=consola&ruta=${encodeURIComponent(ruta)}`;
  });

  protected readonly pageTitle = computed(() => {
    const url = this.currentUrl();
    if (url.includes('/configuracion')) return 'Configuración';
    if (url.includes('/negocios')) return 'Negocios';
    if (url.includes('/usuarios')) return 'Usuarios';
    if (url.includes('/registrar')) return 'Tipos de negocio';
    if (url.includes('/facturacion')) return 'Facturación';
    if (url.includes('/mi-contador')) return 'Mi contador';
    if (url.includes('/contador'))
      return this.soloContador() ? 'Mis empresas' : 'Portal del contador';
    if (url.includes('/whatsapp')) return 'WhatsApp';
    if (url.includes('/intelligence')) return 'Intelligence';
    if (url.includes('/terceros')) return 'Consumo de terceros';
    if (url.includes('/personas')) return 'Ficha 360';
    if (url.includes('/pagos-verificados')) return 'Pagos verificados';
    if (url.includes('/mis-pagos')) return 'Mis pagos';
    if (url.includes('/cobranza')) return 'Cobranza';
    if (url.includes('/cartera')) return 'Cartera';
    if (url.includes('/estadisticas')) return 'Estadísticas';
    if (url.includes('/embudo')) return 'Pruebas y conversión';
    if (url.includes('/auditoria')) return 'Auditoría';
    if (url.includes('/ayuda')) return 'Centro de ayuda';
    if (url.includes('/tipos-negocio')) return 'Roles del negocio';
    return 'Inicio';
  });

  // ── Acciones ────────────────────────────────────────────────
  protected toggleCollapsed(): void {
    this.collapsed.update((v) => !v);
    // La preferencia solo cambia por decisión del usuario, y este botón es esa decisión.
    // Dentro de Conversaciones el clic vale para esa visita —el menú se abre y se queda—, pero
    // al volver a entrar la pantalla lo colapsa otra vez: quien necesita el menú fijo lo tiene
    // en todas las demás, que es donde la preferencia manda sin discusión.
    this.preferenciaColapsado.set(this.collapsed());
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(COLLAPSE_KEY, String(this.collapsed()));
    }
  }

  protected toggleMobile(): void {
    this.mobileOpen.update((v) => !v);
  }

  protected closeMobile(): void {
    this.mobileOpen.set(false);
  }

  protected logout(): void {
    this.cerrarMas();
    this.auth.logout();
  }

  /**
   * El aviso de impersonación reducido a una pastilla. Por pestaña (sessionStorage): al abrir otra
   * pestaña, o al impersonar a otra persona, vuelve a salir entero — es un aviso que importa.
   */
  protected readonly impersonacionMinimizada = signal(this.leerImpersonacionMinimizada());

  protected minimizarImpersonacion(minimizar: boolean): void {
    this.impersonacionMinimizada.set(minimizar);
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      if (minimizar)
        sessionStorage.setItem(IMPERSONACION_AVISO_KEY, this.auth.getAccessToken() ?? '');
      else sessionStorage.removeItem(IMPERSONACION_AVISO_KEY);
    } catch {
      // Sin almacenamiento: el aviso vuelve a salir entero al recargar, que es lo seguro.
    }
  }

  private leerImpersonacionMinimizada(): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    try {
      const guardado = sessionStorage.getItem(IMPERSONACION_AVISO_KEY);
      const token = this.auth.getAccessToken();
      // Atado al token: impersonar a otra persona es otra sesión y el aviso vuelve a salir.
      return !!guardado && !!token && guardado === token;
    } catch {
      return false;
    }
  }

  /** Termina la impersonación y vuelve a la sesión de super admin. */
  protected stopImpersonation(): void {
    this.auth.stopImpersonation();
  }

  /** Texto sugerido que se autocompleta en el chat de WhatsApp. */
  private readonly waMessage =
    '¡Hola! 👋 Estoy usando EscalApp y necesito ayuda. ¿Me pueden orientar?';

  /** URL de WhatsApp con el mensaje sugerido precargado. */
  protected readonly waUrl = `${environment.whatsappUrl}?text=${encodeURIComponent(this.waMessage)}`;

  private readCollapsed(): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    return localStorage.getItem(COLLAPSE_KEY) === 'true';
  }
}
