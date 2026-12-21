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
import { Loader2 } from '../../../core/icons/phosphor';

import { CobranzaService } from '../../data-access/cobranza.service';
import { CicloCobro } from '../../models/cobranza.models';
import { ToastService } from '../../../shared/toast/toast.service';

/** Meses que se pagan por un año (12 − 2 de regalo): la misma regla que `MESES_PAGADOS_ANUAL`. */
export const MESES_PAGADOS_ANUAL = 10;

/** Lo que se muestra en cada opción, derivado del total del cobro pendiente. */
export interface PreciosCiclo {
  mensual: number;
  anual: number;
  ahorro: number;
}

/**
 * Los montos de las dos opciones a partir del total del cobro PENDIENTE (que ya viene en el ciclo
 * actual). El año vale 10 meses en todo el catálogo, así que del uno sale el otro. Sin cobro
 * pendiente no hay montos: la tarjeta dice la regla sin cifras.
 */
export function preciosDeCiclo(
  total: number | null | undefined,
  ciclo: CicloCobro | null | undefined,
): PreciosCiclo | null {
  const t = Number(total);
  if (!Number.isFinite(t) || t <= 0) return null;
  const mensual = ciclo === 'anual' ? Math.round(t / MESES_PAGADOS_ANUAL) : t;
  const anual = ciclo === 'anual' ? t : mensual * MESES_PAGADOS_ANUAL;
  return { mensual, anual, ahorro: mensual * 12 - anual };
}

/**
 * «¿Cómo quieres pagar?» — mensual o anual con 2 meses gratis (2026-11-22), en «Pagar mi plan».
 * Desde 2026-12-06 va ARRIBA del pago (encima del panel Bre-B) como dos opciones con su monto:
 * antes era una línea con un enlace debajo del pago automático y nadie la veía.
 *
 * El cambio entra en el cobro pendiente si ya lo hay (el panel Bre-B prepara otro con el monto
 * nuevo), o en la próxima renovación: nunca a mitad de un período pagado. Quien manda en el monto
 * es el backend (`POST /cobranza/mi-ciclo`); las cifras de aquí se derivan del total pendiente
 * solo para mostrar el ahorro, y elegir la otra opción pide confirmación antes de cambiar.
 */
@Component({
  selector: 'app-ciclo-pago',
  standalone: true,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ Loader2 }),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ciclo-pago.component.html',
  styles: `
    /*
     * Rediseño 2026-12-06: la oferta anual estaba escondida (una línea con un enlace, debajo del
     * pago automático). Ahora es la PRIMERA decisión de «Pagar mi plan», encima del panel Bre-B:
     * dos opciones lado a lado con su monto, y la anual con el ahorro en pesos.
     */
    :host {
      display: block;
      margin: 0 1.125rem 1.125rem;
    }
    .cp {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr);
      align-items: center;
      gap: 0.875rem 1.5rem;
      padding: 1rem 1.25rem;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-tarjeta, 14px);
      box-shadow: var(--shadow-card);
    }
    .cp__cab {
      min-width: 0;
    }
    .cp__titulo {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
      line-height: 1.35;
      color: var(--color-text-primary);
      text-wrap: balance;
    }
    .cp__sub {
      margin: 0.25rem 0 0;
      font-size: 0.8125rem;
      line-height: 1.5;
      color: var(--color-text-secondary);
    }
    .cp__opciones {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.625rem;
      min-width: 0;
    }
    .cp__opcion {
      display: flex;
      align-items: flex-start;
      gap: 0.625rem;
      min-width: 0;
      padding: 0.75rem 0.875rem;
      text-align: left;
      font: inherit;
      color: var(--color-text-primary);
      background: var(--color-surface);
      border: 1px solid var(--color-border-strong);
      border-radius: var(--radius-capa, 10px);
      cursor: pointer;
      transition:
        border-color 160ms ease,
        background-color 160ms ease,
        box-shadow 160ms ease,
        transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
    }
    @media (hover: hover) and (pointer: fine) {
      .cp__opcion:not(.cp__opcion--on):not(:disabled):hover {
        border-color: var(--color-primary-light);
        background: var(--color-surface-hover);
      }
    }
    .cp__opcion:active:not(:disabled) {
      transform: scale(0.98);
    }
    .cp__opcion:focus-visible {
      outline: 2px solid var(--color-focus);
      outline-offset: 2px;
    }
    .cp__opcion:disabled {
      cursor: progress;
    }
    /* La elegida: borde violeta de 2 px (sin mover el contenido) y un velo del mismo violeta. */
    .cp__opcion--on {
      border-color: var(--color-primary);
      box-shadow: inset 0 0 0 1px var(--color-primary);
      background: color-mix(in oklab, var(--color-frailejon) 7%, var(--color-surface));
      cursor: default;
    }
    /* El punto del radio, dibujado: anillo gris; elegido, violeta con el centro lleno. */
    .cp__marca {
      flex: none;
      width: 18px;
      height: 18px;
      margin-top: 1px;
      border-radius: 50%;
      border: 2px solid var(--color-border-strong);
      background: var(--color-surface);
      transition:
        border-color 160ms ease,
        box-shadow 160ms ease;
    }
    /* Radio elegido en frailejón, como las casillas (ronda 4). */
    .cp__opcion--on .cp__marca {
      border-color: var(--color-frailejon-600);
      box-shadow: inset 0 0 0 3px var(--color-surface);
      background: var(--color-frailejon-600);
    }
    .cp__opcion-texto {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      min-width: 0;
    }
    .cp__nombre {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.25rem 0.5rem;
      font-size: 0.9375rem;
      font-weight: 700;
      line-height: 1.35;
    }
    .cp__regalo {
      padding: 0.0625rem 0.5rem;
      font-size: 0.75rem;
      font-weight: 650;
      line-height: 1.5;
      color: var(--color-success);
      background: var(--color-success-bg);
      border-radius: 999px;
      white-space: nowrap;
    }
    .cp__precio {
      text-wrap: pretty;
      font-size: 0.875rem;
      font-weight: 600;
      line-height: 1.4;
      color: var(--color-text-primary);
    }
    .cp__por {
      font-weight: 400;
      color: var(--color-text-secondary);
    }
    .cp__ahorro {
      font-size: 0.8125rem;
      font-weight: 650;
      line-height: 1.4;
      color: var(--color-success);
    }
    .num {
      font-variant-numeric: tabular-nums;
    }
    /* La confirmación ocupa todo el ancho debajo, en una capa hundida. */
    .cp__confirmar {
      grid-column: 1 / -1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.625rem 1rem;
      padding: 0.75rem 0.875rem;
      background: var(--color-surface-sunken);
      border-radius: var(--radius-capa, 10px);
    }
    .cp__pregunta {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      font-size: var(--font-size-sm, 0.875rem);
      font-weight: 600;
      line-height: 1.4;
      color: var(--color-text-primary);
    }
    .cp__pregunta-sub {
      font-weight: 400;
      color: var(--color-text-secondary);
    }
    .cp__acciones {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    /* Celular y columnas estrechas: título arriba y las dos opciones debajo, a lo ancho. */
    @media (max-width: 900px) {
      .cp {
        grid-template-columns: minmax(0, 1fr);
        padding: 0.875rem 1rem;
      }
    }
    /* Celular: una opción por renglón, a lo ancho (dos columnas de 150 px partían «al mes»). */
    @media (max-width: 600px) {
      .cp__opciones {
        grid-template-columns: minmax(0, 1fr);
      }
      .cp__opcion {
        padding: 0.75rem;
        min-height: 44px;
      }
      .cp__acciones .btn {
        min-height: 44px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .cp__opcion {
        transition: none;
      }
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
  /** Total del cobro de renovación pendiente (en el ciclo actual), o null si no hay. */
  readonly total = input<number | null>(null);
  readonly moneda = input('COP');
  /** Tras cambiar: «Mis pagos» recarga para enseñar el cobro con su nuevo total. */
  readonly actualizado = output<void>();

  /** ¿Ya paga por año? Cambia el título y el texto del botón (que siempre es secundario). */
  protected readonly esAnual = computed(() => this.ciclo() === 'anual');
  protected readonly confirmando = signal(false);
  protected readonly precios = computed(() => preciosDeCiclo(this.total(), this.ciclo()));

  /** La regla bajo el título: con cobro pendiente, el cambio se ve ya en ese cobro. */
  protected readonly regla = computed(() =>
    this.precios()
      ? 'Con el anual pagas 10 meses y usas 12. El cambio se aplica a tu cobro pendiente; el certificado digital y los mensajes de Meta van aparte.'
      : 'Con el anual pagas 10 meses y usas 12, en cualquier plan. Empieza en tu próxima renovación; el certificado digital y los mensajes de Meta van aparte.',
  );

  /** Elegir la opción que no está activa abre la confirmación; la activa no hace nada. */
  protected elegir(destino: CicloCobro): void {
    if (this.guardando()) return;
    const actual: CicloCobro = this.esAnual() ? 'anual' : 'mensual';
    this.confirmando.set(destino !== actual);
  }

  protected dinero(valor: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: this.moneda() || 'COP',
      maximumFractionDigits: 0,
    }).format(Number(valor ?? 0));
  }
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
