import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';

import { AuthService } from '../../data-access/auth.service';
import { destinoCuenta } from '../../data-access/entrada';

/**
 * Ruta neutral `escalapp.cloud/cuenta/<seccion>` (ADR-037, decisión 3).
 *
 * Los enlaces que salen de EscalApp (correos de cobranza y de factura, retorno de Wompi, Meta,
 * avisos) apuntan aquí y no a una app concreta: así, cuando «Mis pagos» se mude a la app del
 * oficio (fase 3), el enlace ya enviado sigue sirviendo y solo cambia `destinoCuenta`.
 *
 * Hoy todo resuelve a `/admin/...`. Sin sesión, guarda el destino y manda al login, que lo cumple
 * al terminar. Se renderiza solo en el navegador (`app.routes.server.ts`): sin sesión en el
 * servidor no hay nada que decidir.
 */
@Component({
  selector: 'app-cuenta',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p class="cuenta-espera" role="status">Abriendo tu cuenta…</p>`,
  styles: [
    `
      .cuenta-espera {
        min-height: 100dvh;
        display: grid;
        place-items: center;
        margin: 0;
        font-size: 14px;
        color: var(--color-text-secondary);
        background: var(--color-bg);
      }
    `,
  ],
})
export class CuentaComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly platformId = inject(PLATFORM_ID);

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const destino = destinoCuenta(this.route.snapshot.paramMap.get('seccion'));
    const url = this.router.serializeUrl(
      this.router.createUrlTree([destino], { queryParams: this.route.snapshot.queryParams }),
    );

    if (!this.auth.isAuthenticated()) {
      this.auth.guardarDestinoPendiente(url);
      void this.router.navigateByUrl('/login', { replaceUrl: true });
      return;
    }
    void this.router.navigateByUrl(url, { replaceUrl: true });
  }
}
