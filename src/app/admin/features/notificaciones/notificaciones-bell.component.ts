import {
  Component,
  computed,
  inject,
  signal,
  OnInit,
  OnDestroy,
  ChangeDetectionStrategy,
  ElementRef,
} from '@angular/core';
import { Router } from '@angular/router';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Bell,
  BellOff,
  CheckCheck,
  AlertTriangle,
  Clock,
  X,
  MessageCircle,
  User,
  ChevronRight,
} from '../../../core/icons/phosphor';
import { NotificacionService } from '../../data-access/notificacion.service';
import { ConversacionEsperando, Notificacion } from '../../models/notificacion.models';

/**
 * Qué notificaciones llevan a algún sitio, y a cuál.
 *
 * Una notificación que solo se marca como leída es un recordatorio de que hay trabajo en otra
 * pantalla; la de un escalado es lo contrario — el cliente ya tiene prometido que le contesta una
 * persona, así que el único gesto útil es abrir la conversación. La tabla vive aquí y no en un
 * `switch` dentro del manejador para que añadir un tipo sea una línea.
 */
const DESTINO: Record<string, string> = {
  CONVERSACION_ESCALADA: '/admin/whatsapp',
  // Meta desconectó el número propio del negocio (p. ej. 14 días sin abrir WhatsApp Business):
  // se lleva directo a la pantalla desde la que se reconecta.
  WHATSAPP_DESCONECTADO: '/admin/whatsapp/numero',
  // El asistente chocó con algo que el cliente no debería haber leído (2026-10-26): quien está
  // esperando está en una conversación, y es ahí donde se atiende mientras se arregla la causa.
  ASISTENTE_MAL_CONFIGURADO: '/admin/whatsapp',
};

@Component({
  selector: 'app-notificaciones-bell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Bell,
        BellOff,
        CheckCheck,
        AlertTriangle,
        Clock,
        X,
        MessageCircle,
        User,
        ChevronRight,
      }),
    },
  ],
  host: {
    '(document:pointerdown)': 'clicFuera($event)',
    '(keydown.escape)': 'cerrarConEscape()',
  },
  template: `
    <div class="notif-wrapper" (click)="$event.stopPropagation()">
      <button
        type="button"
        class="topbar-icon-btn notif-bell"
        (click)="toggleDropdown()"
        [attr.aria-expanded]="isOpen()"
        aria-controls="notif-panel"
        [attr.aria-label]="
          totalPendiente() > 0
            ? 'Notificaciones, ' + totalPendiente() + ' pendientes'
            : 'Notificaciones'
        "
      >
        <lucide-icon name="bell" [size]="20" aria-hidden="true" />
        @if (totalPendiente() > 0) {
          <span
            class="notif-badge"
            aria-hidden="true"
            [class.notif-badge--espera]="notificacionService.totalEsperando() > 0"
            >{{ totalPendiente() > 99 ? '99+' : totalPendiente() }}</span
          >
        }
      </button>

      @if (isOpen()) {
        <div class="notif-dropdown" id="notif-panel" role="dialog" aria-label="Notificaciones">
          <header class="notif-dropdown__header">
            <h3 class="notif-dropdown__title">Notificaciones</h3>
            @if (notificacionService.totalNoLeidas() > 0) {
              <button type="button" class="notif-dropdown__mark-all" (click)="marcarTodasLeidas()">
                <lucide-icon name="check-check" [size]="14" aria-hidden="true" />
                Marcar todas
              </button>
            }
            <button
              type="button"
              class="notif-dropdown__close"
              aria-label="Cerrar notificaciones"
              (click)="toggleDropdown()"
            >
              <lucide-icon name="x" [size]="16" aria-hidden="true" />
            </button>
          </header>

          <div class="notif-dropdown__body">
            @if (loading()) {
              <div class="notif-empty">
                <lucide-icon name="clock" [size]="24" aria-hidden="true" />
                <p>Cargando...</p>
              </div>
            } @else if (
              notificacionService.notificaciones().length === 0 &&
              notificacionService.esperando().length === 0
            ) {
              <div class="notif-empty">
                <lucide-icon name="bell-off" [size]="24" aria-hidden="true" />
                <p>Sin notificaciones</p>
              </div>
            } @else {
              <!--
                Las conversaciones que esperan a una persona, en vivo. Van primero: es lo único de
                la campana con un cliente al otro lado esperando. Se derivan al leer, no son filas.
              -->
              @if (notificacionService.esperando().length > 0) {
                <p class="notif-seccion">
                  Esperan respuesta
                  <span class="es-sello es-sello--warning es-sello--accion notif-seccion__n">{{
                    notificacionService.totalEsperando()
                  }}</span>
                </p>
                @for (c of notificacionService.esperando(); track c.id_conversacion) {
                  <button
                    type="button"
                    class="notif-item notif-item--espera"
                    (click)="abrirConversacion(c)"
                  >
                    <div class="notif-item__content">
                      <p class="notif-item__title notif-item__title--quien">{{ quien(c) }}</p>
                      <p class="notif-item__msg">{{ c.ultimo_texto || 'Espera una respuesta' }}</p>
                      <span class="notif-item__time">
                        {{ c.negocio }} · {{ formatTime(c.ultimo_mensaje_en) }}
                      </span>
                    </div>
                    <span
                      class="notif-item__dot notif-item__dot--espera"
                      aria-label="Espera respuesta"
                    ></span>
                  </button>
                }
              }
              @for (notif of notificacionService.notificaciones(); track notif.id_notificacion) {
                <button
                  type="button"
                  class="notif-item"
                  [class.notif-item--unread]="!notif.leida"
                  (click)="onItemClick(notif)"
                >
                  <div class="notif-item__icon">
                    <lucide-icon [name]="getIcon(notif.tipo)" [size]="16" aria-hidden="true" />
                  </div>
                  <div class="notif-item__content">
                    <p class="notif-item__title">{{ notif.titulo }}</p>
                    <p class="notif-item__msg">{{ notif.mensaje }}</p>
                    <span class="notif-item__time">{{ formatTime(notif.fecha_creacion) }}</span>
                  </div>
                  @if (!notif.leida) {
                    <span class="notif-item__dot" aria-label="No leída"></span>
                  }
                </button>
              }
            }
          </div>

          <!-- Pie fijo: la lista no se corta en seco, y siempre hay a dónde ir con lo que espera. -->
          @if (!loading() && notificacionService.esperando().length > 0) {
            <footer class="notif-dropdown__pie">
              <button type="button" class="notif-mas" (click)="abrirBandeja()">
                @if (
                  notificacionService.totalEsperando() > notificacionService.esperando().length
                ) {
                  Ver las {{ notificacionService.totalEsperando() }} en WhatsApp
                } @else {
                  Ver todo en WhatsApp
                }
                <lucide-icon name="chevron-right" [size]="14" aria-hidden="true" />
              </button>
            </footer>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .notif-wrapper {
        position: relative;
      }

      .notif-bell {
        position: relative;
      }

      /* Rojo de la plataforma con un anillo blanco que la separa del botón (que ya no tiene borde). */
      .notif-badge {
        position: absolute;
        top: 2px;
        right: 2px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 9999px;
        background: var(--color-error);
        color: var(--color-on-primary);
        box-shadow: 0 0 0 2px var(--color-surface);
        font-size: 10px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        display: flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        pointer-events: none;
      }

      /* La insignia es SIEMPRE roja, también cuando lo pendiente son conversaciones que esperan
       respuesta (--espera queda solo como marca para las pruebas): el ámbar de la plataforma es
       oscuro para pasar contraste en texto y, como relleno de 16 px, se leía café. El ámbar vive
       dentro del panel, en el contador de la sección y en el punto de cada fila. */

      /* Flota de verdad: --shadow-flotante, sin borde, radio de tarjeta. Entra corto desde la
       campana. */
      .notif-dropdown {
        position: absolute;
        top: calc(100% + 8px);
        right: 0;
        width: 360px;
        max-height: 480px;
        background: var(--color-surface);
        border-radius: var(--radius-tarjeta);
        box-shadow: var(--shadow-flotante);
        /* Por encima del botón flotante de WhatsApp (z 900): la barra ya no apila. */
        z-index: 950;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        transform-origin: top right;
        animation: notif-entra 160ms var(--ease-out);

        /* En el celular, a lo ancho con 12 px a cada lado y por encima de la barra inferior. */
        @media (max-width: 480px) {
          position: fixed;
          top: 64px;
          left: 12px;
          right: 12px;
          width: auto;
          max-height: calc(100dvh - 64px - 62px - 16px - env(safe-area-inset-bottom, 0px));
        }
      }

      @keyframes notif-entra {
        from {
          opacity: 0;
          transform: translateY(-4px) scale(0.98);
        }
      }

      .notif-dropdown__header {
        display: flex;
        align-items: center;
        gap: var(--spacing-sm);
        padding: 12px 12px 12px 16px;
        border-bottom: 1px solid var(--color-border);
      }

      .notif-dropdown__title {
        font-size: var(--font-size-base);
        font-weight: 700;
        color: var(--color-text-primary);
        margin: 0;
        flex: 1;
      }

      .notif-dropdown__mark-all {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-height: 32px;
        background: none;
        border: none;
        color: var(--color-primary);
        font-family: var(--font-family);
        font-size: var(--font-size-xs);
        font-weight: 600;
        cursor: pointer;
        padding: 0 8px;
        border-radius: var(--radius-pieza);
        transition: background-color 150ms ease;

        @media (hover: hover) and (pointer: fine) {
          &:hover {
            background: var(--color-surface-sunken);
          }
        }
      }

      .notif-dropdown__close {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        background: none;
        border: none;
        color: var(--color-text-muted);
        cursor: pointer;
        padding: 0;
        border-radius: var(--radius-pieza);
        transition:
          background-color 150ms ease,
          color 150ms ease;

        @media (hover: hover) and (pointer: fine) {
          &:hover {
            background: var(--color-surface-sunken);
            color: var(--color-text-primary);
          }
        }
      }

      .notif-dropdown__mark-all:focus-visible,
      .notif-dropdown__close:focus-visible,
      .notif-item:focus-visible,
      .notif-mas:focus-visible {
        outline: 2px solid var(--color-primary);
        outline-offset: -2px;
      }

      /* La lista se lleva el alto que dejan cabecera y pie (el tope lo pone el panel): así el pie
       nunca queda recortado. */
      .notif-dropdown__body {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      .notif-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--spacing-sm);
        padding: 40px 20px;
        color: var(--color-text-muted);

        p {
          margin: 0;
          font-size: var(--font-size-sm);
          color: var(--color-text-secondary);
        }
      }

      .notif-item {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        width: 100%;
        padding: 12px 16px;
        background: transparent;
        border: none;
        border-bottom: 1px solid var(--color-border);
        cursor: pointer;
        text-align: left;
        font-family: var(--font-family);
        transition: background-color 150ms ease;

        @media (hover: hover) and (pointer: fine) {
          &:hover {
            background: var(--color-surface-sunken);
          }
        }
        &:last-child {
          border-bottom: none;
        }

        &--unread {
          background: color-mix(in srgb, var(--color-primary) 4%, transparent);
        }
      }

      /* El ícono suelto, sin recuadro tintado: el color basta para decir de qué va. */
      .notif-item__icon {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 20px;
        height: 20px;
        color: var(--color-text-secondary);
        flex-shrink: 0;
        margin-top: 1px;
      }

      .notif-item__content {
        flex: 1;
        min-width: 0;
      }

      .notif-item__title {
        font-size: var(--font-size-sm);
        font-weight: 600;
        color: var(--color-text-primary);
        margin: 0 0 2px;
        line-height: 1.3;
        overflow-wrap: anywhere;
      }

      .notif-item__msg {
        font-size: var(--font-size-xs);
        color: var(--color-text-secondary);
        margin: 0 0 4px;
        line-height: 1.4;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .notif-item__time {
        font-size: 12px;
        color: var(--color-text-muted);
      }

      /* Título de sección en minúscula normal, 12/600; el número es un sello ámbar relleno (es lo
       urgente: un cliente al otro lado esperando). */
      .notif-seccion {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        padding: 12px 16px 6px;
        font-size: 12px;
        font-weight: 600;
        color: var(--color-text-primary);
      }

      /* Sin fondo ámbar ni ícono por fila: con 9 filas iguales era una pared naranja y el ícono
       repetido no decía nada que el título de la sección no dijera. El ámbar queda en el contador
       de la sección (sello relleno: es lo urgente) y en el punto de cada fila. */
      .notif-seccion__n {
        font-variant-numeric: tabular-nums;
      }

      .notif-item__title--quien {
        font-variant-numeric: tabular-nums;
      }

      .notif-item__dot.notif-item__dot--espera {
        background: var(--color-warning);
      }

      .notif-dropdown__pie {
        flex-shrink: 0;
        border-top: 1px solid var(--color-border);
      }

      .notif-mas {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        min-height: 44px;
        padding: 8px 16px;
        border: 0;
        background: transparent;
        color: var(--color-primary);
        font: inherit;
        font-size: var(--font-size-sm);
        font-weight: 600;
        text-align: left;
        cursor: pointer;
        transition: background-color 150ms ease;

        lucide-icon {
          display: flex;
          line-height: 0;
          transition: transform 160ms var(--ease-out);
        }

        @media (hover: hover) and (pointer: fine) {
          &:hover {
            background: var(--color-surface-sunken);

            lucide-icon {
              transform: translateX(2px);
            }
          }
        }
      }

      .notif-item__dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--color-primary);
        flex-shrink: 0;
        margin-top: 6px;
      }
    `,
  ],
})
export class NotificacionesBellComponent implements OnInit, OnDestroy {
  readonly notificacionService = inject(NotificacionService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Lo que reclama atención: notificaciones sin leer + conversaciones que esperan respuesta. */
  protected readonly totalPendiente = computed(
    () => this.notificacionService.totalNoLeidas() + this.notificacionService.totalEsperando(),
  );

  protected readonly isOpen = signal(false);
  protected readonly loading = signal(false);

  private pollInterval: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.cargarNotificaciones();
    this.pollInterval = setInterval(() => {
      this.notificacionService.contarMisNoLeidas().subscribe({ error: () => {} });
      this.notificacionService.getEsperandoRespuesta().subscribe({ error: () => {} });
    }, 60000);
  }

  ngOnDestroy(): void {
    if (this.pollInterval) clearInterval(this.pollInterval);
  }

  protected toggleDropdown(): void {
    this.isOpen.update((v) => !v);
    if (this.isOpen()) {
      this.cargarNotificaciones();
    }
  }

  /** Un clic fuera de la campana y su panel lo cierra. */
  protected clicFuera(ev: Event): void {
    if (!this.isOpen()) return;
    if (this.host.nativeElement.contains(ev.target as Node)) return;
    this.isOpen.set(false);
  }

  /** Escape cierra el panel y devuelve el foco a la campana. */
  protected cerrarConEscape(): void {
    if (!this.isOpen()) return;
    this.isOpen.set(false);
    this.host.nativeElement.querySelector<HTMLElement>('.notif-bell')?.focus();
  }

  protected cargarNotificaciones(): void {
    this.loading.set(true);
    this.notificacionService.getMisNotificaciones().subscribe({
      next: () => this.loading.set(false),
      error: () => this.loading.set(false),
    });
    this.notificacionService.contarMisNoLeidas().subscribe({ error: () => {} });
    this.notificacionService.getEsperandoRespuesta().subscribe({ error: () => {} });
  }

  /** Cada item lleva a WhatsApp con SU negocio ya seleccionado (`?negocio=`). */
  protected abrirConversacion(c: ConversacionEsperando): void {
    this.isOpen.set(false);
    this.router.navigate(['/admin/whatsapp'], { queryParams: { negocio: c.id_negocio } });
  }

  protected abrirBandeja(): void {
    this.isOpen.set(false);
    this.router.navigate(['/admin/whatsapp']);
  }

  /** El nombre del cliente y, sin él, su número. */
  protected quien(c: ConversacionEsperando): string {
    const nombre = (c.persona ?? '').trim();
    if (nombre && !/^\+?[\d\s()-]+$/.test(nombre)) return nombre;
    const crudo = (c.telefono_e164 || c.id_externo || '').trim();
    // `CO.1084…` es un identificador de WhatsApp sin número: sus dígitos no son un teléfono.
    if (crudo && !/^\+?\d{7,15}$/.test(crudo)) {
      return c.telefono_e164 ? this.telefonoLegible(c.telefono_e164) : 'Sin número visible';
    }
    return crudo ? this.telefonoLegible(crudo) : 'Sin identificar';
  }

  /** `573001234567` → `+57 300 123 4567` (como en la Bandeja). Otros países: `+` y los dígitos. */
  private telefonoLegible(valor: string): string {
    const digitos = valor.replace(/\D/g, '');
    const co = /^57(\d{3})(\d{3})(\d{4})$/.exec(digitos);
    return co ? `+57 ${co[1]} ${co[2]} ${co[3]}` : `+${digitos}`;
  }

  protected onItemClick(notif: Notificacion): void {
    if (!notif.leida) {
      this.notificacionService.marcarLeida(notif.id_notificacion, notif.id_negocio).subscribe();
    }
    // Navegar no espera a que la marca de leída viaje: el destino no depende de ella, y hacer que
    // dependiera dejaría el clic sin efecto cuando la red va lenta, que es justo cuando más prisa
    // hay por abrir la conversación.
    const destino = DESTINO[notif.tipo];
    if (destino) {
      this.isOpen.set(false);
      this.router.navigate([destino]);
    }
  }

  protected marcarTodasLeidas(): void {
    const idsNegocio = new Set(this.notificacionService.notificaciones().map((n) => n.id_negocio));
    for (const id of idsNegocio) {
      this.notificacionService.marcarTodasLeidas(id).subscribe();
    }
  }

  protected getIcon(tipo: string): string {
    switch (tipo) {
      case 'VENCIMIENTO_PLAN':
        return 'alert-triangle';
      case 'CONVERSACION_ESCALADA':
        return 'message-circle';
      case 'WHATSAPP_DESCONECTADO':
        return 'alert-triangle';
      case 'ASISTENTE_MAL_CONFIGURADO':
        return 'alert-triangle';
      default:
        return 'bell';
    }
  }

  protected formatTime(fecha: string): string {
    const d = new Date(fecha);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Ahora';
    if (diffMin < 60) return `Hace ${diffMin} min`;
    const diffHrs = Math.floor(diffMin / 60);
    if (diffHrs < 24) return `Hace ${diffHrs}h`;
    const diffDays = Math.floor(diffHrs / 24);
    if (diffDays < 7) return `Hace ${diffDays}d`;
    return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
  }
}
