import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Subscription, distinctUntilChanged, map } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  ArrowRight,
  Briefcase,
  CircleCheck,
  Info,
  RefreshCw,
  Search,
  TriangleAlert,
  XCircle,
  CircleAlert,
  Building2,
  UtensilsCrossed,
  CalendarCheck,
  Smartphone,
  Dumbbell,
  Car,
  Store,
  Trophy,
} from '../../../../core/icons/phosphor';

import { ContadorService } from '../../../data-access/contador.service';
import { InvitacionesContadorComponent } from './invitaciones/invitaciones.component';
import { AuthService } from '../../../../auth/data-access/auth.service';
import { esSuperAdmin } from '../../../../auth/models/roles';
import { EmpresaEscalappService } from '../../../data-access/empresa-escalapp.service';
import { LogoNegocioComponent } from '../logo-negocio/logo-negocio.component';
import { AlertaEmpresa, Empresa, NivelAlerta } from '../../../models/contador.models';
import {
  NIVEL_ALERTA,
  SEMAFORO,
  dinero,
  etiquetaCorta,
  etiquetaFe,
  etiquetaPeriodo,
  etiquetaRegimen,
  mensajeDeError,
  ordenarAlertas,
  periodoValido,
  periodosDisponibles,
} from '../contador-utils';

type FiltroEmpresas = 'todas' | 'alertas';

/** El ícono de cada módulo (el mismo mapa que las tarjetas de negocio del Inicio). */
const ICONO_MODULO: Record<string, string> = {
  RESTAURANTE: 'utensils-crossed',
  RESERVA: 'calendar-check',
  CELULARES: 'smartphone',
  GIMNASIO: 'dumbbell',
  PARQUEADERO: 'car',
  TIENDA: 'store',
  EVENTOS: 'trophy',
};

/** Cuántas alertas se enseñan en la tarjeta; el resto está en la ficha. */
const ALERTAS_EN_TARJETA = 3;

/**
 * Mis empresas — la portada del Portal del contador (F0, solo lectura).
 *
 * Una tarjeta por empresa con su semáforo (texto + ícono, nunca solo color), las cifras del mes y
 * sus primeras alertas. El periodo vive en la URL (`?periodo=2026-11`), así que un enlace copiado
 * abre el mismo mes. Qué empresas aparecen lo decide el servidor (`GET /contador/empresas`).
 */
@Component({
  selector: 'app-mis-empresas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  // CUENTAS-Y-MODOS (ADR-034 Enmienda 1): invitaciones y «Pedir acceso» de la contadora.
  imports: [RouterLink, LucideAngularModule, InvitacionesContadorComponent, LogoNegocioComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        ArrowRight,
        Briefcase,
        CircleCheck,
        CircleAlert,
        Info,
        RefreshCw,
        Search,
        TriangleAlert,
        XCircle,
        Building2,
        UtensilsCrossed,
        CalendarCheck,
        Smartphone,
        Dumbbell,
        Car,
        Store,
        Trophy,
      }),
    },
  ],
  templateUrl: './mis-empresas.component.html',
  styleUrls: ['../contador-comun.scss', './mis-empresas.component.scss'],
})
export class MisEmpresasComponent {
  private readonly contador = inject(ContadorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  /** La petición en vuelo: un cambio de periodo la cancela para que no llegue tarde y pise la nueva. */
  private peticion: Subscription | null = null;

  /** El super admin ve aquí solo su membresía: el estado vacío le dice cómo abrir otra ficha. */
  protected readonly esSuper = computed(() => esSuperAdmin(this.auth.currentUser()));

  /**
   * Para el super admin, «Contabilidad» del menú es la de EscalApp (2026-12-11): la empresa, el
   * negocio de tipo ESCALAPP, va primero y destacada. Las de los clientes siguen debajo, como
   * soporte. Se busca por TIPO, no por id. Para los demás roles no se pide nada.
   */
  protected readonly empresaEscalapp = esSuperAdmin(inject(AuthService).currentUser())
    ? toSignal(inject(EmpresaEscalappService).empresa(), { initialValue: null })
    : signal(null).asReadonly();

  protected readonly SEMAFORO = SEMAFORO;
  protected readonly NIVEL_ALERTA = NIVEL_ALERTA;
  protected readonly dinero = dinero;
  protected readonly etiquetaCorta = etiquetaCorta;
  protected readonly etiquetaRegimen = etiquetaRegimen;
  protected readonly etiquetaFe = etiquetaFe;

  /** El periodo de la URL (o el mes en curso si no viene o no es válido). */
  protected readonly periodo = toSignal(
    this.route.queryParamMap.pipe(map((q) => periodoValido(q.get('periodo')))),
    { initialValue: periodoValido(null) },
  );
  protected readonly periodos = computed(() => periodosDisponibles(this.periodo()));
  protected readonly etiquetaMes = computed(() => etiquetaPeriodo(this.periodo()));

  protected readonly empresas = this.contador.empresas;
  /** Empresas ligadas que no se listan porque su plan no trae el portal. */
  protected readonly sinPortal = this.contador.sinPortal;
  protected readonly cargando = this.contador.cargando;
  protected readonly error = signal<string | null>(null);
  /** Ya contestó el servidor al menos una vez (para no pintar «no hay empresas» mientras carga). */
  protected readonly cargado = signal(false);

  protected readonly filtro = signal<FiltroEmpresas>('todas');
  protected readonly busqueda = signal('');

  /** Las que no están al día (ámbar o rojo): el mismo criterio del semáforo del servidor. */
  protected readonly conAlertas = computed(
    () => this.empresas().filter((e) => e.semaforo !== 'VERDE').length,
  );

  /** Las que, además de lo que tienen todas, tienen algo suyo (para el subtítulo). */
  protected readonly conAlgoPropio = computed(
    () =>
      this.empresas().filter((e) => e.semaforo !== 'VERDE' && this.alertasPropias(e).length > 0)
        .length,
  );

  protected readonly visibles = computed(() => {
    const q = normalizarTexto(this.busqueda());
    return this.empresas()
      .filter((e) => this.filtro() === 'todas' || e.semaforo !== 'VERDE')
      .filter((e) => {
        if (!q) return true;
        const nit = `${e.fiscal?.numero_documento ?? ''}${e.fiscal?.dv ?? ''}`;
        return (
          normalizarTexto(e.nombre ?? '').includes(q) ||
          normalizarTexto(e.fiscal?.razon_social ?? '').includes(q) ||
          nit.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '\u0000')
        );
      })
      .sort(
        (a, b) =>
          pesoSemaforo(a) - pesoSemaforo(b) ||
          // Dentro del mismo color, primero la que tiene algo propio (no solo lo de todas).
          Number(this.alertasPropias(b).length > 0) - Number(this.alertasPropias(a).length > 0) ||
          (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es'),
      );
  });

  constructor() {
    // Cada cambio del periodo en la URL vuelve a pedir la lista.
    this.route.queryParamMap
      .pipe(
        map((q) => periodoValido(q.get('periodo'))),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((periodo) => this.cargar(periodo));
    inject(DestroyRef).onDestroy(() => this.peticion?.unsubscribe());
  }

  protected cargar(periodo = this.periodo()): void {
    this.error.set(null);
    this.peticion?.unsubscribe();
    this.peticion = this.contador.cargarEmpresas(periodo).subscribe({
      next: () => this.cargado.set(true),
      error: (err) => {
        this.cargado.set(true);
        this.error.set(mensajeDeError(err, 'No se pudieron cargar tus empresas.'));
      },
    });
  }

  protected elegirPeriodo(periodo: string): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { periodo },
      queryParamsHandling: 'merge',
    });
  }

  /**
   * Los avisos que tienen TODAS las empresas (con dos o más): se dicen una vez arriba, en una
   * franja, en vez de repetirlos en cada tarjeta. Solo cambia dónde se pintan, no cuáles hay.
   */
  protected readonly alertasComunes = computed<AlertaEmpresa[]>(() => {
    const es = this.empresas();
    if (es.length < 2) return [];
    const [primera, ...resto] = es;
    return ordenarAlertas(primera.alertas).filter((a) =>
      resto.every((e) => (e.alertas ?? []).some((b) => b.texto === a.texto)),
    );
  });

  /** Lo que distingue a la empresa: sus avisos menos los que tienen todas. */
  protected alertasPropias(e: Empresa): AlertaEmpresa[] {
    const comunes = new Set(this.alertasComunes().map((a) => a.texto));
    return ordenarAlertas(e.alertas).filter((a) => !comunes.has(a.texto));
  }

  protected alertasVisibles(e: Empresa): AlertaEmpresa[] {
    return this.alertasPropias(e).slice(0, ALERTAS_EN_TARJETA);
  }

  protected alertasOcultas(e: Empresa): number {
    return Math.max(0, this.alertasPropias(e).length - ALERTAS_EN_TARJETA);
  }

  /**
   * El aviso común en la franja: minúscula solo la primera letra, y solo si la segunda no es
   * mayúscula (así «DIAN», «NIT» o «RUT» al principio no se vuelven «dian»).
   */
  protected enFrase(texto: string): string {
    const t = (texto ?? '').trim().replace(/\.+$/, '');
    const [a, b] = [t.charAt(0), t.charAt(1)];
    const sigla = !!b && b === b.toUpperCase() && b !== b.toLowerCase();
    return sigla ? t : a.toLowerCase() + t.slice(1);
  }

  protected nombre(e: Empresa): string {
    return e.nombre || 'Empresa #' + e.id_negocio;
  }

  /**
   * ¿La empresa no tiene cifras que el portal sepa leer? (su módulo no se lee todavía y no emite
   * con EscalApp). Entonces la tarjeta lleva una sola línea del módulo, nunca un bloque gris.
   */
  protected sinCifras(e: Empresa): boolean {
    const c = e.cifras;
    if (!c) return false;
    const conLibro = (c.compras_n ?? 0) > 0 || (c.gastos_n ?? 0) > 0 || (c.soporte_n ?? 0) > 0;
    return !c.soportado && !e.fe?.configurada && !conLibro;
  }

  /** «RESERVA» → «Reserva»; sin módulo, vacío. */
  protected nombreModulo(e: Empresa): string {
    const t = (e.modulo ?? '').trim().toLocaleLowerCase('es');
    return t ? t.charAt(0).toLocaleUpperCase('es') + t.slice(1) : '';
  }

  /** El ícono del módulo, el mismo que en las tarjetas del Inicio. */
  protected iconoModulo(modulo: string | null | undefined): string {
    return ICONO_MODULO[(modulo ?? '').toUpperCase().replace(/\s+/g, '_')] ?? 'building-2';
  }

  /** Nivel de la alerta → modificador de `.es-negocio__aviso`. */
  protected tonoAlerta(nivel: NivelAlerta): 'error' | 'warning' | 'info' {
    return nivel === 'ROJO' ? 'error' : nivel === 'AMBAR' ? 'warning' : 'info';
  }

  protected nit(e: Empresa): string | null {
    const f = e.fiscal;
    if (!f?.numero_documento) return null;
    return f.dv ? `${f.numero_documento}-${f.dv}` : f.numero_documento;
  }

  /**
   * La segunda línea gris de la tarjeta: régimen, responsabilidades y si emite con EscalApp. Vacía
   * si la empresa no tiene nada de eso registrado.
   */
  protected lineaFiscal(e: Empresa): string {
    const partes = this.responsabilidades(e);
    if (e.fe) {
      partes.push(
        e.fe.configurada
          ? `Factura electrónica: ${etiquetaFe(e.fe.estado, e.fe.ambiente)}`
          : 'No emite con EscalApp',
      );
    }
    return partes.join(' · ');
  }

  protected responsabilidades(e: Empresa): string[] {
    const r: string[] = [];
    const regimen = etiquetaRegimen(e.fiscal?.regimen);
    if (regimen) r.push(regimen);
    if (e.fiscal?.responsable_iva) r.push('Responsable de IVA');
    if (e.fiscal?.responsable_inc) r.push('Responsable de INC');
    return r;
  }
}

function normalizarTexto(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Primero lo urgente: rojo, ámbar, verde. */
function pesoSemaforo(e: Empresa): number {
  return e.semaforo === 'ROJO' ? 0 : e.semaforo === 'AMBAR' ? 1 : 2;
}
