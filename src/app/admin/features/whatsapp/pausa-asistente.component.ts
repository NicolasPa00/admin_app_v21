import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { Pause, Play } from '../../../core/icons/phosphor';

import { BandejaService } from '../../data-access/bandeja.service';
import { ConfiguracionReactivacion } from '../../models/bandeja.models';
import { ToastService } from '../../../shared/toast/toast.service';

/**
 * La pausa de emergencia del asistente, dentro de la configuración de WhatsApp (ronda 6,
 * 2026-12-11). Es el mismo interruptor del botón «Pausar» de la barra del chat: llama al mismo
 * endpoint (`BandejaService.pausarAsistente`) y el estado vive en el servidor, así que los dos
 * sitios se leen siempre iguales —al volver al chat, la Bandeja lo trae de nuevo.
 */
@Component({
  selector: 'app-pausa-asistente',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, DatePipe],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ Pause, Play }),
    },
  ],
  template: `
    @if (config(); as cfg) {
      <section class="pau" [class.pau--on]="pausado()" aria-label="Pausa del asistente">
        <span class="pau__icono" aria-hidden="true">
          <lucide-icon [name]="pausado() ? 'pause' : 'play'" [size]="18" />
        </span>
        <div class="pau__texto" role="status">
          <strong>{{ pausado() ? 'El asistente está en pausa' : 'El asistente está atendiendo' }}</strong>
          <span>
            @if (pausado()) {
              @if (cfg.asistente_pausado_en; as desde) {
                Desde las {{ desde | date: 'h:mm a' }} ·
              }
              No le contesta a nadie; lo nuevo queda en «Esperan respuesta».
            } @else {
              Contesta solo. Si hay una emergencia, pausarlo deja los mensajes para una persona.
            }
          </span>
        </div>
        <button
          type="button"
          class="btn btn--sm"
          [class.btn--primary]="pausado()"
          [class.btn--secondary]="!pausado()"
          [disabled]="!cfg.puede_editar || cambiando()"
          [title]="cfg.puede_editar ? '' : 'Solo un administrador del negocio puede cambiarlo'"
          (click)="alternar()"
        >
          <lucide-icon [name]="pausado() ? 'play' : 'pause'" [size]="16" aria-hidden="true" />
          {{ pausado() ? 'Reanudar' : 'Pausar asistente' }}
        </button>
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: 16px;
    }
    .pau {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 14px;
      border: 1px solid var(--color-border);
      border-radius: 12px;
      background: var(--color-surface, #fff);
      transition:
        background-color 160ms ease-out,
        border-color 160ms ease-out;
    }
    .pau--on {
      background: var(--color-warning-bg);
      border-color: color-mix(in srgb, var(--color-warning) 35%, transparent);
    }
    .pau__icono {
      flex: none;
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      color: var(--color-success);
      background: var(--color-success-bg);
    }
    .pau--on .pau__icono {
      color: var(--color-warning);
      background: #fff;
    }
    .pau__texto {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: var(--font-size-sm);
      line-height: 1.4;
      color: var(--color-text-secondary);
      strong {
        color: var(--color-text-primary);
        font-weight: 600;
      }
    }
    .btn {
      flex: none;
    }
    @media (max-width: 560px) {
      .pau {
        flex-wrap: wrap;
      }
      .pau__texto {
        flex-basis: calc(100% - 50px);
      }
      .btn {
        width: 100%;
        justify-content: center;
      }
    }
  `,
})
export class PausaAsistenteComponent {
  private readonly service = inject(BandejaService);
  private readonly toast = inject(ToastService);
  private readonly platformId = inject(PLATFORM_ID);

  readonly idNegocio = input.required<number>();

  readonly config = signal<ConfiguracionReactivacion | null>(null);
  readonly cambiando = signal(false);
  readonly pausado = computed(() => this.config()?.asistente_pausado === true);

  constructor() {
    effect(() => {
      const id = this.idNegocio();
      if (!isPlatformBrowser(this.platformId)) return;
      untracked(() =>
        this.service.getConfiguracion(id).subscribe({
          next: (c) => this.config.set(c),
          error: () => this.config.set(null),
        }),
      );
    });
  }

  alternar(): void {
    const c = this.config();
    if (!c || !c.puede_editar || this.cambiando()) return;
    const pausar = !this.pausado();
    this.cambiando.set(true);
    this.service.pausarAsistente(c.id_negocio, pausar).subscribe({
      next: (r) => {
        this.cambiando.set(false);
        this.config.set({
          ...c,
          asistente_pausado: r?.asistente_pausado ?? pausar,
          asistente_pausado_en: r?.asistente_pausado_en ?? null,
        });
        this.toast.exito(
          pausar
            ? 'Asistente en pausa: no le contesta a nadie. Los mensajes te llegan en las conversaciones.'
            : 'El asistente volvió a contestar.',
        );
      },
      error: (err) => {
        this.cambiando.set(false);
        this.toast.errorHttp(err, 'No se pudo cambiar la pausa del asistente.');
      },
    });
  }
}
