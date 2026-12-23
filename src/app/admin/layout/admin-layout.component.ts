import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  PLATFORM_ID,
  DestroyRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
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
  Menu,
  PanelLeft,
  PanelLeftClose,
  TriangleAlert,
  X,
  CircleHelp,
  Briefcase,
  UserCheck,
  ShieldCheck,
  Coins,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  ArrowLeft,
  Megaphone,
  Smartphone,
} from '../../core/icons/phosphor';

import { AuthService } from '../../auth/data-access/auth.service';
import { AssetService } from '../../core/services/asset.service';
import { PantallaAnchaService } from '../../core/services/pantalla-ancha.service';
import { NotificacionesBellComponent } from '../features/notificaciones/notificaciones-bell.component';
import {
  esAdministrador,
  esSoloContador,
  esSuperAdmin,
  vePortalContador,
  veMiContador,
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
  /** «Mi contador»: administrador de un negocio con el portal en su plan (`veMiContador`). */
  miContador?: boolean;
  /** Lo único que ve quien SOLO es contador, además del portal (ver `visibleNavItems`). */
  paraContador?: boolean;
  /**
   * Pastilla «Nuevo» junto al nombre. Se apaga sola: la primera vez que se entra a la pantalla
   * (se recuerda en este navegador, `clave`) o pasada la fecha `hasta` (AAAA-MM-DD).
   */
  nuevo?: { clave: string; hasta: string };
}

/** Dónde se recuerda qué pastillas «Nuevo» ya se vieron (por navegador). */
const CLAVE_NUEVOS_VISTOS = 'escalapp.admin.nuevosVistos';

/**
 * Un tramo del menú lateral. Los grupos solo CORTAN la lista: el orden de los ítems es el de
 * `navItems`, así la barra inferior del móvil (los 4 primeros) no cambia. `titulo` null = sin
 * rótulo (Inicio, y la lista de quien solo es contador).
 */
interface NavGrupo {
  id: string;
  titulo: string | null;
  items: NavItem[];
}

/**
 * Los grupos del menú, por ruta. Configuración no está: vive en el pie, junto a «Cerrar sesión».
 * `tituloSinWhatsapp`: el rótulo cuando el grupo se queda sin WhatsApp (el dueño solo ve ahí
 * Facturación y el Portal del contador, que son contabilidad, no canales).
 */
export const GRUPOS_MENU: {
  id: string;
  titulo: string | null;
  tituloSinWhatsapp?: string;
  rutas: string[];
}[] = [
  { id: 'inicio', titulo: null, rutas: ['/admin/dashboard'] },
  {
    id: 'plataforma',
    titulo: 'Plataforma',
    rutas: ['/admin/negocios', '/admin/usuarios', '/admin/registrar'],
  },
  {
    id: 'canales',
    titulo: 'Canales y contabilidad',
    tituloSinWhatsapp: 'Contabilidad',
    rutas: [
      '/admin/whatsapp',
      '/admin/promociones',
      '/admin/facturacion',
      '/admin/contador',
      '/admin/numeros',
    ],
  },
  // «Asistente IA» y no «Inteligencia»: el ítem ya se llama «Intelligence» y se leía repetido.
  { id: 'inteligencia', titulo: 'Asistente IA', rutas: ['/admin/intelligence', '/admin/terceros'] },
  { id: 'cuenta', titulo: 'Mi cuenta', rutas: ['/admin/mis-pagos', '/admin/mi-contador'] },
  {
    id: 'cobros',
    titulo: 'Cobros',
    rutas: ['/admin/cobranza', '/admin/pagos-verificados', '/admin/cartera'],
  },
  {
    id: 'analisis',
    titulo: 'Análisis',
    rutas: ['/admin/estadisticas', '/admin/embudo', '/admin/auditoria', '/admin/ayuda'],
  },
];
/**
 * El menú del SUPER ADMIN (2026-12-11, pedido del dueño): se lee por dueño de la cosa.
 *
 * - «EscalApp» es la EMPRESA: su WhatsApp comercial, sus promociones, su facturación (emite las
 *   mensualidades como negocio de tipo ESCALAPP), su contabilidad, su cartera y lo que les paga a
 *   terceros. Las pantallas que eligen negocio abren por defecto el de tipo ESCALAPP.
 * - «Clientes» es lo que se hace con o por los negocios: alta, usuarios, tipos, cobro de su
 *   mensualidad, sus pagos verificados, el embudo de pruebas y la auditoría.
 * - «Plataforma»: lo que cruza a todos (números, el asistente, el centro de ayuda).
 *
 * «Mis pagos» y «Mi contador» no están: son la cuenta de UN negocio, la del dueño (plan
 * `admin_ws-gastos/docs/plan-cuenta-en-verticales.md`). Sus rutas siguen abiertas. El menú de los
 * demás roles no cambia: sigue en `GRUPOS_MENU`.
 */
export const GRUPOS_MENU_SUPER: typeof GRUPOS_MENU = [
  { id: 'inicio', titulo: null, rutas: ['/admin/dashboard'] },
  {
    id: 'escalapp',
    titulo: 'EscalApp',
    rutas: [
      '/admin/whatsapp',
      '/admin/promociones',
      '/admin/facturacion',
      '/admin/contador',
      '/admin/cartera',
      '/admin/terceros',
      '/admin/numeros',
    ],
  },
  {
    id: 'clientes',
    titulo: 'Clientes',
    rutas: [
      '/admin/negocios',
      '/admin/usuarios',
      '/admin/registrar',
      '/admin/cobranza',
      '/admin/pagos-verificados',
      '/admin/embudo',
      '/admin/auditoria',
    ],
  },
  {
    id: 'plataforma',
    titulo: 'Plataforma',
    rutas: ['/admin/estadisticas', '/admin/intelligence', '/admin/ayuda'],
  },
];

/** Cómo se llama cada entrada en el menú del super admin, cuando cambia (ver `GRUPOS_MENU_SUPER`). */
const ROTULOS_SUPER: Record<string, { label: string; corto?: string }> = {
  '/admin/contador': { label: 'Contabilidad', corto: 'Contab.' },
  '/admin/registrar': { label: 'Tipos de negocio', corto: 'Tipos' },
};

export const RUTA_CONFIGURACION = '/admin/configuracion';

/** Espera antes del primer rótulo del menú contraído (con ratón). Los siguientes salen sin espera. */
const ROTULO_ESPERA_MS = 300;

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
        Megaphone,
        Smartphone,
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
        Menu,
        PanelLeft,
        PanelLeftClose,
        TriangleAlert,
        X,
        CircleHelp,
        Briefcase,
        UserCheck,
        ShieldCheck,
        Coins,
        ChevronRight,
        ChevronDown,
        ChevronLeft,
        ArrowLeft,
      }),
    },
  ],
  host: {
    '(document:pointerdown)': 'clicFueraCuenta($event)',
  },
  templateUrl: './admin-layout.component.html',
  styleUrl: './admin-layout.component.scss',
})
export class AdminLayoutComponent {
  private readonly auth = inject(AuthService);
  protected readonly assets = inject(AssetService);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly pantallaAncha = inject(PantallaAnchaService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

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
    // Los WhatsApp de la empresa: agregarlos sin entrar a Meta y a qué agente atienden.
    {
      label: 'Números de EscalApp',
      corto: 'Números',
      icon: 'smartphone',
      route: '/admin/numeros',
      superAdmin: true,
    },
    // Promociones de EscalApp a sus clientes registrados (2026-12-06): antes una pestaña de
    // WhatsApp, ahora su propia entrada, junto a ella y con «Nuevo» hasta que se visite.
    {
      label: 'Promociones',
      corto: 'Promos',
      icon: 'megaphone',
      route: '/admin/promociones',
      superAdmin: true,
      nuevo: { clave: 'promociones-escalapp', hasta: '2027-01-31' },
    },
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
      miContador: true,
    },
    // `coins` y no `wallet`: Mis pagos ya usa la billetera y el menú no repite ningún ícono.
    { label: 'Cobranza', icon: 'coins', route: '/admin/cobranza', superAdmin: true },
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
  private puedeVer(item: NavItem): boolean {
    if (item.superAdmin && !this.isSuperAdmin()) return false;
    if (item.soloAdministrador && !this.esAdmin()) return false;
    if (item.facturacion && !veFacturacion(this.user())) return false;
    if (item.whatsapp && !veWhatsapp(this.user())) return false;
    if (item.contador && !vePortalContador(this.user())) return false;
    if (item.miContador && !veMiContador(this.user())) return false;
    return true;
  }

  private readonly configuracion = this.navItems.find((i) => i.route === RUTA_CONFIGURACION)!;

  /**
   * El menú lateral por grupos. Un grupo sin ítems visibles para este rol no se pinta: ni su
   * título ni su divisor (al cajero le quedan Inicio y, en el pie, Configuración).
   */
  protected readonly visibleGrupos = computed<NavGrupo[]>(() => {
    // Quien SOLO es contador ve «Mis empresas» (su portada, primero) y «Facturación», sin título
    // de grupo, y Configuración en el pie. Ni Inicio ni nada más: el resto del panel le
    // contestaría 403 (`candadoAdmin` en el backend), y el Inicio lo devolvería a su portada.
    if (this.soloContador()) {
      const portal = this.navItems.find((i) => i.contador);
      return [
        {
          id: 'contador',
          titulo: null,
          items: [
            ...(portal ? [{ ...portal, label: 'Mis empresas' }] : []),
            ...this.navItems.filter((i) => i.paraContador && i !== this.configuracion),
          ],
        },
      ];
    }
    const superAdmin = this.isSuperAdmin();
    return (superAdmin ? GRUPOS_MENU_SUPER : GRUPOS_MENU).map((g) => {
      const items = g.rutas
        .map((r) => this.navItems.find((i) => i.route === r))
        .filter((i): i is NavItem => !!i && this.puedeVer(i))
        .map((i) => (superAdmin && ROTULOS_SUPER[i.route] ? { ...i, ...ROTULOS_SUPER[i.route] } : i));
      const conWhatsapp = items.some((i) => i.whatsapp);
      return {
        id: g.id,
        titulo: g.tituloSinWhatsapp && !conWhatsapp ? g.tituloSinWhatsapp : g.titulo,
        items,
      };
    }).filter((g) => g.items.length > 0);
  });

  /** Configuración, en el pie del menú. Hoy la ve todo el mundo. */
  protected readonly configVisible = computed(() =>
    this.soloContador() ? true : this.puedeVer(this.configuracion),
  );

  /**
   * Ítems de navegación visibles según el rol, en el orden del menú (Configuración al final).
   *
   * Quien no es administrador solo ve «Inicio» y «Configuración»: WhatsApp, Facturación y Mis pagos
   * llevan `soloAdministrador` y las rutas están cerradas con el mismo criterio (`adminGuard`), así
   * que ocultarlas aquí no es lo único que las protege. El backend decide además qué datos entrega.
   */
  protected readonly visibleNavItems = computed<NavItem[]>(() => [
    ...this.visibleGrupos().flatMap((g) => g.items),
    ...(this.configVisible() ? [this.configuracion] : []),
  ]);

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

  /** La hoja «Más» con los mismos grupos del lateral, sin lo que ya está en la barra inferior. */
  protected readonly gruposMas = computed<NavGrupo[]>(() => {
    const enBarra = new Set(this.principalesMovil().map((i) => i.route));
    return this.visibleGrupos()
      .map((g) => ({ ...g, items: g.items.filter((i) => !enBarra.has(i.route)) }))
      .filter((g) => g.items.length > 0);
  });
  protected readonly configEnMas = computed(() =>
    this.secundariosMovil().some((i) => i.route === RUTA_CONFIGURACION),
  );
  protected readonly masAbierto = signal(false);

  /**
   * ¿La pantalla actual vive dentro de la hoja «Más»? Entonces «Más» se marca activo en la barra:
   * sin esto, en Facturación o Cartera ningún botón de abajo decía dónde se está.
   */
  protected readonly rutaEnMas = computed(() => {
    const url = this.currentUrl().split('?')[0].split('#')[0];
    const enRuta = (r: string) => url === r || url.startsWith(r + '/');
    if (this.principalesMovil().some((i) => enRuta(i.route))) return false;
    return (
      this.gruposMas().some((g) => g.items.some((i) => enRuta(i.route))) ||
      (this.configEnMas() && enRuta(RUTA_CONFIGURACION))
    );
  });

  protected alternarMas(): void {
    if (this.masAbierto()) this.cerrarMas();
    else this.abrirMas();
  }

  private abrirMas(): void {
    this.masAbierto.set(true);
    // Es un diálogo: el foco entra en él (primer ítem) para que el teclado y el lector lo sigan.
    if (!isPlatformBrowser(this.platformId)) return;
    setTimeout(() => {
      const raiz = this.host.nativeElement;
      raiz.querySelector<HTMLElement>('.adm__mas-item')?.focus();
      // Si la pantalla actual está al fondo de la hoja (Cartera, Análisis), se trae a la vista:
      // abrir «Más» y no ver dónde se está era lo que la hacía parecer apagada.
      raiz
        .querySelector<HTMLElement>('.adm__mas-item.is-active')
        ?.scrollIntoView({ block: 'nearest' });
    });
  }

  protected cerrarMas(devolverFoco = false): void {
    if (!this.masAbierto()) return;
    this.masAbierto.set(false);
    if (devolverFoco && isPlatformBrowser(this.platformId)) {
      this.host.nativeElement.querySelector<HTMLElement>('.adm__inferior-mas')?.focus();
    }
  }

  /** Teclado dentro de la hoja «Más»: Escape la cierra y Tab no se sale de ella. */
  protected teclaMas(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      this.cerrarMas(true);
      return;
    }
    if (ev.key !== 'Tab') return;
    const enfocables = [
      ...(ev.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('a[href], button'),
    ];
    if (!enfocables.length) return;
    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];
    if (ev.shiftKey && document.activeElement === primero) {
      ev.preventDefault();
      ultimo.focus();
    } else if (!ev.shiftKey && document.activeElement === ultimo) {
      ev.preventDefault();
      primero.focus();
    }
  }

  // ── Rótulo flotante del menú contraído ──────────────────────
  /**
   * Con el menú contraído solo se ven los íconos: el nombre sale en un rótulo junto al ítem.
   * Reemplaza al `title` nativo (lento, feo y mudo en táctil). El primero espera 300 ms para no
   * saltar al pasar el ratón de camino; con uno ya visible, el siguiente sale enseguida. Con
   * teclado sale al enfocar, sin espera. El nombre accesible lo da el `aria-label` del enlace,
   * por eso el rótulo va `aria-hidden`.
   */
  protected readonly rotulo = signal<{ texto: string; y: number } | null>(null);
  private rotuloTimer: ReturnType<typeof setTimeout> | null = null;

  private rotuloAplica(): boolean {
    return this.collapsed() && isPlatformBrowser(this.platformId) && window.innerWidth > 1024;
  }

  protected pedirRotulo(texto: string, ev: Event): void {
    if (!this.rotuloAplica()) return;
    const el = ev.currentTarget as HTMLElement;
    if (this.rotuloTimer) clearTimeout(this.rotuloTimer);
    if (this.rotulo()) {
      this.mostrarRotulo(texto, el);
      return;
    }
    this.rotuloTimer = setTimeout(() => this.mostrarRotulo(texto, el), ROTULO_ESPERA_MS);
  }

  protected enfocarRotulo(texto: string, ev: Event): void {
    if (!this.rotuloAplica()) return;
    // Solo con teclado: un clic también enfoca, y ahí el rótulo ya lo decide el ratón.
    const el = ev.currentTarget as HTMLElement;
    if (!el.matches(':focus-visible')) return;
    this.mostrarRotulo(texto, el);
  }

  private mostrarRotulo(texto: string, el: HTMLElement): void {
    this.rotuloTimer = null;
    if (!this.rotuloAplica()) return;
    const r = el.getBoundingClientRect();
    this.rotulo.set({ texto, y: r.top + r.height / 2 });
  }

  protected ocultarRotulo(): void {
    if (this.rotuloTimer) clearTimeout(this.rotuloTimer);
    this.rotuloTimer = null;
    this.rotulo.set(null);
  }

  // ── ¿La lista del menú sigue por debajo? ────────────────────
  /**
   * Si el menú cabe, el pie va justo debajo del último ítem; si no cabe, la lista se desplaza y,
   * MIENTRAS quede algo por bajar, su borde inferior se desvanece y el pie proyecta sombra. Es una
   * medida de la ventana, no un dato: depende del alto de la pantalla, del rol y de si está
   * contraído, así que se mide después de pintar y cada vez que la lista cambia de tamaño.
   */
  private readonly navLista = viewChild<ElementRef<HTMLElement>>('navLista');
  protected readonly navHayMas = signal(false);
  private navObservador: ResizeObserver | null = null;
  private navObservada: HTMLElement | null = null;
  private ultimaRutaVista = '';

  private medirNav(): void {
    const nav = this.navLista()?.nativeElement;
    if (!nav) return;
    this.navHayMas.set(nav.scrollHeight - nav.scrollTop - nav.clientHeight > 1);
  }

  protected alDesplazarNav(): void {
    this.ocultarRotulo();
    this.medirNav();
  }

  private readonly medirTrasPintar = afterRenderEffect(() => {
    const nav = this.navLista()?.nativeElement;
    // Dependencias: lo que cambia el alto de la lista o la pantalla activa.
    this.visibleGrupos();
    this.collapsed();
    const ruta = this.currentUrl();
    if (!nav) return;
    // La lista puede volver a crearse (la hidratación reemplaza el DOM del servidor): se observa
    // la de ahora y se vuelve a buscar su ítem.
    if (nav !== this.navObservada && typeof ResizeObserver !== 'undefined') {
      this.navObservador?.disconnect();
      this.navObservador = new ResizeObserver(() => this.medirNav());
      this.navObservador.observe(nav);
      this.navObservada = nav;
      this.ultimaRutaVista = '';
    }
    // Al cambiar de pantalla, si su ítem quedó escondido bajo el pliegue, se trae a la vista
    // (en un portátil de 768 px, Análisis entero queda abajo).
    if (ruta !== this.ultimaRutaVista) {
      // Por la ruta y no por `.is-active`: routerLinkActive pone la clase un instante después.
      // El enlace más largo que sea prefijo de la ruta es el de esta pantalla.
      const camino = ruta.split(/[?#]/)[0];
      const activo = [...nav.querySelectorAll<HTMLAnchorElement>('a.adm__nav-item[href]')]
        .map((el) => ({ el, href: el.getAttribute('href') ?? '#' }))
        .filter((x) => camino.startsWith(x.href))
        .sort((x, y) => y.href.length - x.href.length)[0]?.el;
      // Si la lista aún no está pintada (primera vuelta), se intenta en la siguiente.
      if (activo || this.visibleGrupos().length) this.ultimaRutaVista = ruta;
      if (activo) {
        const n = nav.getBoundingClientRect();
        const a = activo.getBoundingClientRect();
        if (a.bottom > n.bottom - 24 || a.top < n.top) {
          nav.scrollTop += a.top - n.top - (nav.clientHeight - a.height) / 2;
        }
      }
    }
    this.medirNav();
  });

  private readonly limpiarObservador = inject(DestroyRef).onDestroy(() =>
    this.navObservador?.disconnect(),
  );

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
  // El super admin no paga planes: el aviso de «tu plan venció» es de la cuenta del dueño
  // (2026-12-11, comentario 2 del dueño).
  protected readonly mostrarAvisoPlan = computed(
    () => !this.isSuperAdmin() && !!this.negocioEnGracia() && !this.planAvisoCerrado(),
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

  // ── Pastillas «Nuevo» ───────────────────────────────────────
  /** Las claves ya vistas en este navegador (vacío en el servidor: allí no hay localStorage). */
  private readonly nuevosVistos = signal<ReadonlySet<string>>(this.leerNuevosVistos());

  private leerNuevosVistos(): ReadonlySet<string> {
    if (!isPlatformBrowser(this.platformId)) return new Set();
    try {
      const guardado = JSON.parse(localStorage.getItem(CLAVE_NUEVOS_VISTOS) || '[]');
      return new Set(Array.isArray(guardado) ? guardado.map(String) : []);
    } catch {
      return new Set();
    }
  }

  /** ¿Lleva la pastilla «Nuevo» este ítem ahora mismo? */
  protected esNuevo(item: NavItem): boolean {
    if (!item.nuevo || this.nuevosVistos().has(item.nuevo.clave)) return false;
    // Hasta el final de ese día, en la hora del navegador.
    return new Date() <= new Date(`${item.nuevo.hasta}T23:59:59`);
  }

  /** Al entrar a una pantalla con «Nuevo», se da por vista y la pastilla se apaga. */
  private readonly marcarNuevoVisto = effect(() => {
    const camino = this.currentUrl().split(/[?#]/)[0];
    const item = this.navItems.find(
      (i) => i.nuevo && (camino === i.route || camino.startsWith(i.route + '/')),
    );
    if (!item?.nuevo || !isPlatformBrowser(this.platformId)) return;
    const clave = item.nuevo.clave;
    if (untracked(() => this.nuevosVistos()).has(clave)) return;
    const vistos = new Set(untracked(() => this.nuevosVistos()));
    vistos.add(clave);
    this.nuevosVistos.set(vistos);
    try {
      localStorage.setItem(CLAVE_NUEVOS_VISTOS, JSON.stringify([...vistos]));
    } catch {
      // Navegador sin almacenamiento (modo privado estricto): la pastilla se apaga en esta visita.
    }
  });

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
   * El botón flotante de WhatsApp solo en el inicio (y en la portada de quien SOLO es contador,
   * que no tiene otro inicio). En el Portal del contador del super admin o del dueño tapaba el
   * «Abrir» de la tarjeta de abajo.
   *
   * Es un enlace de soporte —«¿necesitas ayuda?»— y estaba fijo en TODAS las pantallas, pegado
   * a la esquina inferior derecha. En la Bandeja se sentaba justo encima del cuadro de escribir
   * y tapaba el botón de enviar: un botón de ayuda estorbando el trabajo real.
   *
   * Va por lista blanca y no por lista negra: la siguiente pantalla con algo en esa esquina no
   * tendría por qué acordarse de este archivo.
   */
  protected readonly mostrarWaFab = computed(() => {
    // El super admin no pide ayuda a EscalApp: ES EscalApp (2026-12-11, pedido del dueño). A los
    // clientes que entran a /admin se les deja.
    if (this.isSuperAdmin()) return false;
    const url = this.currentUrl().split('?')[0].replace(/\/$/, '');
    return (
      url === '/admin' ||
      url.endsWith('/admin/dashboard') ||
      (url.endsWith('/admin/contador') && this.soloContador())
    );
  });

  /** `/ayuda/ir` con la ruta actual (sin query ni fragmento): el backend la resuelve por prefijo. */
  protected readonly enlaceAyuda = computed(() => {
    const ruta = this.currentUrl().split('?')[0].split('#')[0];
    return `/ayuda/ir?app=consola&ruta=${encodeURIComponent(ruta)}`;
  });

  /**
   * El grupo del menú donde vive la pantalla actual («Cobros», «Mi cuenta»…). En escritorio la
   * barra superior dice esto y no el nombre de la pantalla, que ya es el h1 de la página: repetirlo
   * no orientaba, y en el Portal del contador contradecía al h1 («Mis empresas»). Null en las
   * pantallas sin grupo (Inicio, Configuración, las que no están en el menú).
   */
  protected readonly grupoActual = computed<string | null>(() => {
    const camino = this.currentUrl().split(/[?#]/)[0];
    let mejor: { titulo: string | null; largo: number } | null = null;
    for (const g of this.visibleGrupos()) {
      for (const i of g.items) {
        const coincide = camino === i.route || camino.startsWith(i.route + '/');
        if (coincide && (!mejor || i.route.length > mejor.largo)) {
          mejor = { titulo: g.titulo, largo: i.route.length };
        }
      }
    }
    return mejor?.titulo ?? null;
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
    if (url.includes('/promociones')) return 'Promociones';
    if (url.includes('/numeros')) return 'Números de EscalApp';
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

  /**
   * Subrutas con su propia miga: «WhatsApp › Tu número», «Mis empresas › Ficha de la empresa».
   * El padre es la pantalla de primer nivel (`pageTitle`) y va como enlace. Null en las de primer
   * nivel, donde la miga dice solo el nombre.
   */
  protected readonly subruta = computed<{ ruta: string; titulo: string } | null>(() => {
    const camino = this.currentUrl().split(/[?#]/)[0];
    if (camino.includes('/admin/whatsapp/numero')) {
      return { ruta: '/admin/whatsapp', titulo: 'Tu número' };
    }
    // El super admin no tiene «Mis empresas» (2026-12-11): «Contabilidad» ES la ficha de EscalApp,
    // y la de un cliente se abre desde Negocios, con su propio «←». Sin miga de padre.
    if (camino.includes('/admin/contador/empresa/') && !this.isSuperAdmin()) {
      return { ruta: '/admin/contador', titulo: 'Ficha de la empresa' };
    }
    return null;
  });

  /** El rol que se lee bajo el nombre: el más alto que tenga, con mayúscula solo al inicio. */
  protected readonly rolTexto = computed(() => {
    const u = this.user();
    if (!u) return '';
    if (esSuperAdmin(u)) return 'Super administrador';
    if (this.soloContador()) return 'Contador';
    const roles = [
      ...(u.roles_globales ?? []),
      ...(u.negocios ?? []).flatMap((n) => n.roles ?? []),
    ].map((r) => r.descripcion.trim().toUpperCase());
    if (roles.includes('ADMINISTRADOR')) return 'Administrador';
    const primero = roles[0];
    if (!primero) return 'Usuario';
    const bajo = primero.toLowerCase();
    return bajo.charAt(0).toUpperCase() + bajo.slice(1);
  });

  /**
   * La segunda línea del menú de la cuenta: el rol y, si la persona lleva un solo negocio, cuál
   * («Administrador · Restaurante Demo»). Con varios negocios o sin ninguno (super admin), solo el
   * rol: una lista larga no cabe ahí y el selector de cada pantalla ya la tiene.
   */
  protected readonly rolYNegocio = computed(() => {
    const rol = this.rolTexto();
    const negocios = this.user()?.negocios ?? [];
    const uno = negocios.length === 1 ? negocios[0].nombre?.trim() : '';
    return uno ? `${rol} · ${uno}` : rol;
  });

  // ── Menú de la cuenta (avatar) ──────────────────────────────
  private readonly cuentaBoton = viewChild<ElementRef<HTMLButtonElement>>('cuentaBoton');
  protected readonly cuentaAbierta = signal(false);

  protected alternarCuenta(foco: 'primero' | 'ultimo' = 'primero'): void {
    if (this.cuentaAbierta()) {
      this.cerrarCuenta(true);
      return;
    }
    this.cuentaAbierta.set(true);
    setTimeout(() => {
      const lista = this.itemsCuenta();
      (foco === 'ultimo' ? lista[lista.length - 1] : lista[0])?.focus();
    });
  }

  protected cerrarCuenta(devolverFoco: boolean): void {
    if (!this.cuentaAbierta()) return;
    this.cuentaAbierta.set(false);
    if (devolverFoco) this.cuentaBoton()?.nativeElement.focus();
  }

  /** Flecha abajo / arriba en el botón abre el menú en la primera / última opción. */
  protected teclaBotonCuenta(ev: KeyboardEvent): void {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    ev.preventDefault();
    if (!this.cuentaAbierta()) this.alternarCuenta(ev.key === 'ArrowUp' ? 'ultimo' : 'primero');
  }

  /**
   * Teclado dentro del menú: flechas, Inicio y Fin recorren; Escape y Tab cierran y devuelven el
   * foco al avatar (Tab no debe mandar a quien navega con teclado al principio del documento).
   */
  protected teclaCuenta(ev: KeyboardEvent): void {
    const lista = this.itemsCuenta();
    const i = lista.indexOf(document.activeElement as HTMLElement);
    let destino: number;
    switch (ev.key) {
      case 'ArrowDown':
        destino = (i + 1) % lista.length;
        break;
      case 'ArrowUp':
        destino = i <= 0 ? lista.length - 1 : i - 1;
        break;
      case 'Home':
        destino = 0;
        break;
      case 'End':
        destino = lista.length - 1;
        break;
      case 'Escape':
      case 'Tab':
        ev.preventDefault();
        this.cerrarCuenta(true);
        return;
      default:
        return;
    }
    ev.preventDefault();
    lista[destino]?.focus();
  }

  protected clicFueraCuenta(ev: Event): void {
    if (!this.cuentaAbierta()) return;
    const zona = this.host.nativeElement.querySelector('.adm__cuenta');
    if (zona?.contains(ev.target as Node)) return;
    this.cerrarCuenta(false);
  }

  private itemsCuenta(): HTMLElement[] {
    return Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>('#adm-cuenta-menu [role="menuitem"]'),
    );
  }

  // ── Acciones ────────────────────────────────────────────────
  protected toggleCollapsed(): void {
    this.ocultarRotulo();
    // Es un solo botón y no cambia de sitio: el foco se queda en él sin hacer nada.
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
