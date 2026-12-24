import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  PLATFORM_ID,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NumeroBase } from '@escalapp/whatsapp/bandeja';
import { LUCIDE_ICONS, LucideAngularModule, LucideIconProvider } from 'lucide-angular';
import { map, of, switchMap } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../auth/data-access/auth.service';
import { AssetService } from '../../../core/services/asset.service';
import {
  AlertCircle,
  CircleCheck,
  History,
  Loader2,
  MessageCircle,
  RefreshCw,
  Smartphone,
  Store,
  Unlink,
} from '../../../core/icons/phosphor';
import {
  NegocioSelector,
  SelectorNegocioComponent,
} from '../../../shared/selector-negocio/selector-negocio.component';
import { AdminService } from '../../data-access/admin.service';
import { esSuperAdmin } from '../../guards/admin.guard';
import { Negocio, TipoNegocio } from '../../models/admin.models';

/**
 * El aplicativo donde el dueño contesta las conversaciones de ese tipo de negocio.
 *
 * «Ver conversaciones» llevaba a `/admin/whatsapp`, que desde el 2026-10-08 es solo del super
 * admin: al dueño el guard lo devolvía al Dashboard. Sus conversaciones viven en la app de su
 * negocio. Se decide por el APLICATIVO del tipo y no por su nombre: «Repuestos de moto» es otro
 * tipo atendido por la app de celulares (ADR-030). `null` = sin app con Bandeja (el panel sigue).
 */
export function appDeConversaciones(
  tipo: Pick<TipoNegocio, 'nombre' | 'aplicativo'> | undefined,
): { modulo: 'restaurante' | 'celulares'; url: string } | null {
  const clave = String(tipo?.aplicativo ?? tipo?.nombre ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (clave === 'CELULARES') return { modulo: 'celulares', url: environment.celularesAppUrl };
  if (clave === 'RESTAURANTE') return { modulo: 'restaurante', url: environment.negocioAppUrl };
  return null;
}

/**
 * Conectar el número de WhatsApp de un negocio (F8-D), en la consola.
 *
 * Toda la conexión con Meta (los dos caminos, el SDK, la coexistencia, desconectar) es `NumeroBase`
 * de `@escalapp/whatsapp`, la misma de Tiendas y Restaurante. Aquí solo va lo de la consola: escoger
 * entre varios negocios y a qué app se abren sus conversaciones.
 */
@Component({
  selector: 'app-canal-whatsapp',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, SelectorNegocioComponent],
  templateUrl: './canal-whatsapp.component.html',
  styleUrl: './canal-whatsapp.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        AlertCircle,
        CircleCheck,
        History,
        Loader2,
        MessageCircle,
        RefreshCw,
        Smartphone,
        Store,
        Unlink,
      }),
    },
  ],
})
export class CanalWhatsappComponent extends NumeroBase {
  protected readonly pulpo = inject(AssetService).getAssetPath(
    'marca/magma/pulpo-descanso-480-magma.webp',
  );
  private readonly adminService = inject(AdminService);
  private readonly plataforma = inject(PLATFORM_ID);
  private readonly router = inject(Router);
  /** `AuthService` se pide al pulsar «Ver conversaciones», no al montar (ver ese método). */
  private readonly injector = inject(Injector);

  readonly negocios = signal<Negocio[]>([]);

  /** La vista WhatsApp tiene su propio selector: aquí se esconde para no tener dos. */
  readonly ocultarSelector = input(false);
  /**
   * Un negocio concreto, sin pasar por «mis negocios». Lo usa el panel del WhatsApp de EscalApp
   * (2026-10-29): el negocio EscalApp no tiene usuarios vinculados —vincular a los super admins lo
   * haría aparecer en sus listas y en `negocio_app`—, y el backend ya deja al super admin operar
   * sobre cualquier negocio.
   */
  readonly negocioFijo = input<{ id_negocio: number; nombre: string } | null>(null);

  /**
   * Chips de la pantalla suelta. Solo del negocio abierto se sabe si está conectado (una consulta
   * por negocio serían N llamadas); los demás van en neutro.
   */
  readonly opcionesNegocio = computed<NegocioSelector[]>(() =>
    this.negocios().map((n) => {
      if (n.id_negocio !== this.idNegocio() || this.estadoCanal() === null) {
        return { id: n.id_negocio, nombre: n.nombre };
      }
      const ok = this.conectado();
      return {
        id: n.id_negocio,
        nombre: n.nombre,
        estado: ok ? 'ok' : 'aviso',
        titulo: ok ? 'WhatsApp activo' : 'Aún sin WhatsApp',
      } satisfies NegocioSelector;
    }),
  );

  readonly negocioElegido = computed(() =>
    this.negocios().find((n) => n.id_negocio === this.idNegocio()),
  );

  /**
   * «Ver conversaciones». Al super admin, la Bandeja del panel. Al dueño, la de la app de su
   * negocio, con un código de un solo uso (como el Dashboard al entrar a un negocio) y
   * `destino=/conversaciones` para el callback.
   *
   * Todo se resuelve al pulsar —el tipo del negocio y la sesión— y no al montar: esta pantalla se
   * monta también dentro de la vista WhatsApp del super admin, y así no paga una consulta de tipos
   * que casi nunca se usa.
   */
  abrirConversaciones(): void {
    const auth = this.injector.get(AuthService);
    const token = auth.getAccessToken();
    const idNegocio = this.idNegocio();
    const negocio = this.negocioElegido();
    const alPanel = () => void this.router.navigate(['/admin/whatsapp']);
    if (esSuperAdmin(auth.currentUser()) || !token || !idNegocio || !negocio) {
      alPanel();
      return;
    }
    const fallo = () =>
      this.error.set('No se pudieron abrir las conversaciones. Entra a tu negocio desde el Dashboard.');

    this.adminService
      .getTiposNegocio()
      .pipe(
        map((tipos) => appDeConversaciones(tipos.find((t) => t.id_tipo_negocio === negocio.id_tipo_negocio))),
        switchMap((destino) =>
          destino
            ? this.adminService
                .generarCodigoAcceso(destino.modulo, { token, id_negocio: idNegocio })
                .pipe(map((code) => ({ destino, code })))
            : of(null),
        ),
      )
      .subscribe({
        next: (r) => {
          if (!r) return alPanel();
          if (!r.code || !isPlatformBrowser(this.plataforma)) return fallo();
          window.location.href =
            `${r.destino.url}/auth/callback?code=${encodeURIComponent(r.code)}` +
            `&destino=${encodeURIComponent('/conversaciones')}`;
        },
        error: fallo,
      });
  }

  protected override elegirNegocio(): void {
    const fijo = this.negocioFijo();
    if (fijo) {
      this.negocios.set([{ ...fijo, estado: 'A' } as Negocio]);
      this.seleccionar(fijo.id_negocio);
      return;
    }

    this.adminService.getMisNegociosUsuario().subscribe({
      next: (negocios) => {
        this.negocios.set(negocios);
        if (negocios.length > 0) {
          const inicial = this.negocioInicial();
          const existe = negocios.some((n) => n.id_negocio === inicial);
          this.seleccionar(existe && inicial !== null ? inicial : negocios[0].id_negocio);
        } else {
          this.cargando.set(false);
        }
      },
      error: () => {
        this.error.set('No se pudieron cargar tus negocios.');
        this.cargando.set(false);
      },
    });
  }
}
