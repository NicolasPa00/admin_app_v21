import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { CalendarCheck, Loader2 } from '../../../core/icons/phosphor';

import { CobranzaService } from '../../data-access/cobranza.service';
import { CicloCobro } from '../../models/cobranza.models';
import { ToastService } from '../../../shared/toast/toast.service';

/**
 * «Paga el año y te regalamos 2 meses» (2026-11-22), en la pestaña «Pagar mi plan».
 *
 * El cambio entra en la próxima renovación (o en el cobro pendiente, si ya lo hay): nunca a mitad
 * de un período pagado. La cuenta la hace el backend (`POST /cobranza/mi-ciclo`); aquí no se
 * calcula ningún precio, solo se dice la regla y se confirma antes de cambiar.
 */
@Component({
  selector: 'app-ciclo-pago',
  standalone: true,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CalendarCheck, Loader2 }),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="cp" [class.cp--anual]="esAnual()" aria-labelledby="cp-titulo">
      <span class="cp__icono" aria-hidden="true">
        <lucide-icon name="calendar-check" [size]="20" />
      </span>
      <div class="cp__texto">
        @if (esAnual()) {
          <h3 id="cp-titulo" class="cp__titulo">Pagas por año, con 2 meses gratis</h3>
          <p class="cp__sub">
            Cada renovación cubre 12 meses y pagas 10. Puedes volver a pagar mes a mes desde tu
            próxima renovación.
          </p>
        } @else {
          <h3 id="cp-titulo" class="cp__titulo">Paga el año y te regalamos 2 meses</h3>
          <p class="cp__sub">
            Pagas 10 meses y usas 12, en cualquier plan. Empieza en tu próxima renovación. El
            certificado digital y los mensajes que cobra Meta van aparte.
          </p>
        }
      </div>
      <div class="cp__acciones">
        @if (confirmando()) {
          <span class="cp__pregunta">{{ esAnual() ? '¿Volver a mensual?' : '¿Pasar a pago anual?' }}</span>
          <button type="button" class="btn btn-primary" [disabled]="guardando()" (click)="cambiar()">
            @if (guardando()) {
              <lucide-icon name="loader-2" [size]="16" class="girando" aria-hidden="true" />
            }
            Sí, cambiar
          </button>
          <button
            type="button"
            class="btn btn-secondary"
            [disabled]="guardando()"
            (click)="confirmando.set(false)"
          >
            Cancelar
          </button>
        } @else {
          <button
            type="button"
            [class]="esAnual() ? 'btn btn-secondary' : 'btn btn-primary'"
            (click)="confirmando.set(true)"
          >
            {{ esAnual() ? 'Volver a mensual' : 'Pasar a pago anual' }}
          </button>
        }
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
      margin: 0 1.125rem 1rem;
    }
    .cp {
      display: flex;
      align-items: center;
      gap: 0.875rem;
      flex-wrap: wrap;
      padding: 1rem 1.125rem;
      border: 1px solid color-mix(in srgb, var(--color-primary) 30%, var(--color-border));
      border-radius: 0.75rem;
      background: color-mix(in srgb, var(--color-primary) 5%, var(--color-surface));
    }
    .cp--anual {
      border-color: color-mix(in srgb, var(--color-success) 35%, var(--color-border));
      background: color-mix(in srgb, var(--color-success) 5%, var(--color-surface));
    }
    .cp__icono {
      display: grid;
      place-items: center;
      width: 2.5rem;
      height: 2.5rem;
      flex: none;
      border-radius: 0.625rem;
      color: var(--color-primary);
      background: color-mix(in srgb, var(--color-primary) 12%, var(--color-surface));
    }
    .cp--anual .cp__icono {
      color: var(--color-success);
      background: color-mix(in srgb, var(--color-success) 12%, var(--color-surface));
    }
    .cp__texto {
      flex: 1 1 16rem;
      min-width: 0;
    }
    .cp__titulo {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
      color: var(--color-text);
    }
    .cp__sub {
      margin: 0.25rem 0 0;
      font-size: var(--font-size-sm, 0.875rem);
      color: var(--color-text-secondary);
    }
    .cp__acciones {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .cp__pregunta {
      font-size: var(--font-size-sm, 0.875rem);
      font-weight: 600;
      color: var(--color-text);
    }
    .girando {
      animation: girar 0.9s linear infinite;
    }
    @keyframes girar {
      to {
        transform: rotate(360deg);
      }
    }
  `,
})
export class CicloPagoComponent {
  private readonly cobranza = inject(CobranzaService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly idNegocio = input.required<number>();
  readonly ciclo = input<CicloCobro | null | undefined>('mensual');
  /** Tras cambiar: «Mis pagos» recarga para enseñar el cobro con su nuevo total. */
  readonly actualizado = output<void>();

  protected readonly esAnual = computed(() => this.ciclo() === 'anual');
  protected readonly confirmando = signal(false);
  protected readonly guardando = signal(false);

  protected cambiar(): void {
    const destino: CicloCobro = this.esAnual() ? 'mensual' : 'anual';
    this.guardando.set(true);
    this.cobranza
      .cambiarMiCiclo(this.idNegocio(), destino)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.guardando.set(false);
          this.confirmando.set(false);
          this.toast.exito(r?.mensaje ?? 'Listo.');
          this.actualizado.emit();
        },
        error: (err: HttpErrorResponse) => {
          this.guardando.set(false);
          this.toast.error(
            (err.error as { message?: string } | null)?.message ??
              'No pudimos cambiar la forma de pago. Inténtalo de nuevo.',
          );
        },
      });
  }
}
