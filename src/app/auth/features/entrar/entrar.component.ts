import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';

import { environment } from '../../../../environments/environment';
import { inicialesNegocio } from '../../../core/utils/iniciales-negocio';
import { enFrase, evaluarVencimiento } from '../../../core/utils/estado-plan';
import { AuthService } from '../../data-access/auth.service';
import { EntradaNegocioService } from '../../data-access/entrada-negocio.service';
import {
  NegocioEntrada,
  RUTA_PANEL,
  apiDelModulo,
  decidirEntrada,
  puedeEntrar,
} from '../../data-access/entrada';
import { esSoloContador, esSuperAdmin } from '../../models/roles';

type Estado = 'cargando' | 'saltando' | 'elegir';

/**
 * «¿A qué negocio entras?» — `/entrar` (ADR-037, fase 1).
 *
 * Es la parada después del login para quien tiene negocios. Casi nunca se ve: con un solo módulo
 * salta directo a su app; solo se queda en pantalla cuando los negocios son de apps distintas
 * (un restaurante y una tienda de celulares). Recuerda el último elegido y lo pone primero.
 *
 * El super admin y el contador puro nunca paran aquí (van a `/admin` y `/admin/contador`).
 */
@Component({
  selector: 'app-entrar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './entrar.component.html',
  styleUrl: './entrar.component.scss',
})
export class EntrarComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly entrada = inject(EntradaNegocioService);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly estado = signal<Estado>('cargando');
  protected readonly negocios = signal<NegocioEntrada[]>([]);
  /** El que se está abriendo (deshabilita las tarjetas mientras llega el código). */
  protected readonly abriendo = signal<number | null>(null);
  private readonly ultimo = signal<number | null>(null);
  private readonly logosFallidos = signal<ReadonlySet<number>>(new Set());

  protected readonly nombreUsuario = computed(() => this.auth.currentUser()?.primer_nombre ?? '');

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login'], { replaceUrl: true });
      return;
    }
    const paso = this.auth.pasoObligatorio();
    if (paso) {
      void this.router.navigate([paso], { replaceUrl: true });
      return;
    }
    const user = this.auth.currentUser();
    if (esSuperAdmin(user) || esSoloContador(user)) {
      void this.router.navigateByUrl(this.auth.inicioDelPanel(), { replaceUrl: true });
      return;
    }

    this.ultimo.set(this.entrada.ultimo());
    this.entrada.misNegocios().subscribe({
      next: (negocios) => {
        const decision = decidirEntrada(negocios, this.ultimo());
        if (decision.tipo === 'panel') {
          void this.router.navigateByUrl(RUTA_PANEL, { replaceUrl: true });
        } else if (decision.tipo === 'saltar') {
          this.estado.set('saltando');
          this.entrada.entrar(decision.negocio);
        } else {
          this.negocios.set(decision.negocios);
          this.estado.set('elegir');
        }
      },
      // Sin la lista no hay a qué saltar: el panel de siempre tiene el Inicio con sus negocios.
      error: () => void this.router.navigateByUrl(RUTA_PANEL, { replaceUrl: true }),
    });
  }

  protected elegir(n: NegocioEntrada): void {
    if (this.abriendo() !== null) return;
    // Sin app propia, o con el plan vencido: al Inicio del panel, que avisa y ofrece pagar.
    if (!apiDelModulo(n.modulo) || !puedeEntrar(n)) {
      this.entrada.recordar(n.id_negocio);
      void this.router.navigateByUrl(RUTA_PANEL);
      return;
    }
    this.abriendo.set(n.id_negocio);
    this.entrada.entrar(n);
  }

  protected esUltimo(n: NegocioEntrada): boolean {
    return n.id_negocio === this.ultimo();
  }

  protected oficio(n: NegocioEntrada): string {
    return enFrase(n.oficio ?? n.modulo ?? 'Negocio');
  }

  /** Aviso corto del plan, solo si impide entrar o está en gracia. */
  protected avisoPlan(n: NegocioEntrada): string {
    if (n.plan === undefined) return '';
    const v = evaluarVencimiento(n.plan);
    if (!v.puedeEntrar) return v.etiqueta;
    return v.clave === 'GRACIA' ? v.etiqueta : '';
  }

  protected iniciales(n: NegocioEntrada): string {
    return inicialesNegocio(n.nombre);
  }

  protected urlLogo(n: NegocioEntrada): string | null {
    const ruta = n.logo_url;
    if (!ruta || this.logosFallidos().has(n.id_negocio)) return null;
    if (/^https?:\/\//i.test(ruta)) return ruta;
    const raiz = environment.apiUrl.replace(/\/admin\/?$/, '');
    return `${raiz}${ruta.startsWith('/') ? '' : '/'}${ruta}`;
  }

  protected logoFallido(n: NegocioEntrada): void {
    this.logosFallidos.update((s) => new Set(s).add(n.id_negocio));
  }

  protected irAlPanel(): void {
    void this.router.navigateByUrl(RUTA_PANEL);
  }

  protected salir(): void {
    this.auth.logout();
  }
}
