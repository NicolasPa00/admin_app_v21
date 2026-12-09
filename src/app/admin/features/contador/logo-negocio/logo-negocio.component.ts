import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

import { environment } from '../../../../../environments/environment';
import { inicialesNegocio } from '../../../../core/utils/iniciales-negocio';

/**
 * URL absoluta del logo. La API lo sirve desde su origen (sin `/admin`); una URL completa se deja.
 * Es la misma regla de las tarjetas de «Mis negocios».
 */
export function urlLogoNegocio(ruta: string | null | undefined): string | null {
  if (!ruta) return null;
  if (/^https?:\/\//i.test(ruta)) return ruta;
  return `${environment.apiUrl.replace(/\/admin\/?$/, '')}${ruta.startsWith('/') ? '' : '/'}${ruta}`;
}

/**
 * El cuadro del negocio: su logo, y las iniciales si no hay logo o la imagen falla. Usa los estilos
 * globales `.es-negocio__logo` (`_theme.scss`), los mismos de «Mis negocios».
 */
@Component({
  selector: 'app-logo-negocio',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ln' },
  template: `
    @if (url(); as logo) {
      <span class="es-negocio__logo es-negocio__logo--img">
        <img [src]="logo" [alt]="nombre() ?? ''" loading="lazy" (error)="fallo.set(true)" />
      </span>
    } @else {
      <span class="es-negocio__logo" aria-hidden="true">{{ iniciales() }}</span>
    }
  `,
  styles: [':host { display: contents; }'],
})
export class LogoNegocioComponent {
  readonly logoUrl = input<string | null | undefined>(null);
  readonly nombre = input<string | null | undefined>(null);

  protected readonly fallo = signal(false);
  protected readonly url = computed(() => (this.fallo() ? null : urlLogoNegocio(this.logoUrl())));
  protected readonly iniciales = computed(() => inicialesNegocio(this.nombre()));
}
