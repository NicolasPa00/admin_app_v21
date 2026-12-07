import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Lo que ve quien entra al Portal del contador (o a «Mi contador») por URL directa sin que el plan
 * del negocio lo incluya. Una explicación y la salida a «Mis pagos», nunca un error crudo.
 */
@Component({
  selector: 'app-portal-contador-sin-plan',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="sp es-capa">
      <h1 class="sp__titulo">
        El Portal del contador viene con los planes de facturación electrónica
      </h1>
      <p class="sp__desc">
        Con él tu contador lleva tus ventas, documentos electrónicos y compras sin pedirte archivos.
        Tu plan actual no lo incluye. Puedes cambiar de plan cuando quieras.
      </p>
      <a class="btn btn--primary" routerLink="/admin/mis-pagos">Ver mis pagos y cambiar de plan</a>
    </section>
  `,
  styles: [
    `
      .sp {
        display: grid;
        gap: 12px;
        justify-items: start;
        padding: 24px;
      }
      .sp__titulo {
        margin: 0;
        font-size: var(--font-size-xl);
        font-weight: 700;
      }
      .sp__desc {
        margin: 0;
        max-width: 60ch;
        font-size: var(--font-size-sm);
        color: var(--color-text-secondary);
      }
    `,
  ],
})
export class PortalContadorSinPlanComponent {}
