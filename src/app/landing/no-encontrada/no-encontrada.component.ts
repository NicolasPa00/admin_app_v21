import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SeoService } from '../../core/services/seo.service';

/**
 * La página de una URL que no existe (2026-11-13).
 *
 * ## Por qué no se redirige a la portada
 *
 * Hasta hoy el `**` del router mandaba cualquier ruta desconocida a `/`. Para una persona es
 * cómodo; para Google es un problema doble: `/lo-que-sea` respondía 200 con el contenido de la
 * portada, así que cada enlace roto que circulase era una copia más de la portada compitiendo
 * con ella, y Search Console lo marca como «soft 404».
 *
 * Caddy sigue respondiendo 200 a una ruta desconocida (cae al shell CSR, que es lo que necesitan
 * `/adquirir`, `/auth/callback` y la consola), así que la señal para Google es el `noindex` que
 * pone `SeoService`: Googlebot ejecuta el JavaScript, lo lee y no la indexa. A la persona se le
 * dice qué pasó y se le dan las cuatro puertas de entrada.
 */
@Component({
  selector: 'app-no-encontrada',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="nf">
      <div class="nf__caja">
        <a routerLink="/" class="nf__marca" aria-label="EscalApp, ir a la portada">
          <img src="images/marca/logo-horizontal-color.svg" width="146" height="40" alt="EscalApp" />
        </a>
        <p class="nf__codigo">Error 404</p>
        <h1 class="nf__titulo">Esta página no existe.</h1>
        <p class="nf__texto">
          Puede que el enlace esté mal escrito o que la página se haya movido. Desde aquí llegas a
          todo lo de EscalApp:
        </p>
        <ul class="nf__enlaces">
          <li><a routerLink="/">Portada</a></li>
          <li><a routerLink="/restaurantes">Software para restaurantes</a></li>
          <li><a routerLink="/reservas">Agenda para negocios de citas</a></li>
          <li><a routerLink="/celulares">Software para tiendas de celulares</a></li>
          <li><a routerLink="/login">Iniciar sesión</a></li>
        </ul>
      </div>
    </main>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: #f4f3f8;
      color: #212142;
      font-family: var(--es-font-sans, 'Inter', system-ui, sans-serif);
    }

    .nf {
      display: grid;
      place-items: center;
      min-height: 100dvh;
      padding: 2rem 16px;
    }

    .nf__caja {
      width: 100%;
      max-width: 560px;
    }

    .nf__marca img {
      display: block;
      height: 36px;
      width: auto;
    }

    .nf__codigo {
      margin: 2.5rem 0 0.5rem;
      color: #5d5497;
      font-size: 0.875rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .nf__titulo {
      margin: 0;
      font-size: clamp(2rem, 1.4rem + 2.6vw, 3rem);
      font-weight: 800;
      line-height: 1.05;
      letter-spacing: -0.03em;
    }

    .nf__texto {
      margin: 1rem 0 1.5rem;
      color: #4f4c68;
      line-height: 1.6;
    }

    .nf__enlaces {
      display: grid;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .nf__enlaces a {
      display: block;
      padding: 0.85rem 1rem;
      border: 1px solid #cbc4de;
      border-radius: 12px;
      background: #ffffff;
      color: #212142;
      font-weight: 600;
      text-decoration: none;
      transition: border-color 160ms ease, transform 160ms ease;
    }

    .nf__enlaces a:hover {
      border-color: #5d5497;
    }

    .nf__enlaces a:focus-visible {
      outline: 2px solid #5d5497;
      outline-offset: 2px;
    }

    @media (prefers-reduced-motion: no-preference) {
      .nf__enlaces a:active {
        transform: scale(0.99);
      }
    }
  `,
})
export class NoEncontradaComponent {
  constructor() {
    inject(SeoService).aplicar({
      titulo: 'Página no encontrada | EscalApp',
      descripcion: 'La página que buscas no existe en EscalApp.',
      ruta: '/',
      noIndexar: true,
    });
  }
}
