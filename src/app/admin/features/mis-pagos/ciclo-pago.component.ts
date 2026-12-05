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
  templateUrl: './ciclo-pago.component.html',
  styles: `
    :host {
      display: block;
      margin: 0 1.125rem 1rem;
    }
    /* Rediseño 2026-12 (ronda 4): ya no es una capa igual a «Pago automático» sino una línea de
       texto bajo ella, con su botón como enlace. Sin capa ni raya: el aire la separa. */
    .cp {
      display: flex;
      align-items: baseline;
      gap: 0.25rem 1rem;
      flex-wrap: wrap;
      padding: 0 1.125rem;
    }
    .cp--anual .cp__titulo {
      color: var(--color-success);
    }
    .cp__texto {
      flex: 1 1 18rem;
      min-width: 0;
    }
    .cp__titulo {
      display: inline;
      margin: 0;
      font-size: var(--font-size-sm, 0.875rem);
      font-weight: 600;
      color: var(--color-text-primary);
    }
    .cp__sub {
      display: inline;
      margin: 0 0 0 0.375rem;
      font-size: 0.8125rem;
      color: var(--color-text-secondary);
    }
    .cp__acciones {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .cp__pregunta {
      line-height: 1.4;
      font-size: var(--font-size-sm, 0.875rem);
      font-weight: 600;
      color: var(--color-text-primary);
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

  /** ¿Ya paga por año? Cambia el título y el texto del botón (que siempre es secundario). */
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
