import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * «Descarga nuestra app» de la landing (2026-12-17).
 *
 * La app móvil (`cloud.escalapp.movil`) trae SOLO el restaurante: por eso este bloque va en la
 * portada y en `/restaurantes`, y no en `/reservas` ni en `/celulares` (ahí prometería algo que
 * la app no abre).
 *
 * Toma los colores de la página que lo usa: cada página define las `--da-*` en el `:host` del
 * componente (la portada es Magma, restaurantes es Vino y uchuva). Sin definirlas cae en Magma.
 *
 * El computador: «EscalApp Caja» (repo `escalapp_escritorio`, Electron). Windows baja un
 * instalador .exe de doble clic (`npm run empaquetar:win:exe`); Ubuntu el .tar.gz con
 * `instalar.sh`. Los dos los sirve el backend desde `/var/www/admin_ws/movil/escritorio/` (el
 * repo es privado: sus releases de GitHub no se pueden bajar sin sesión). Una versión nueva =
 * subir el archivo y cambiar la URL aquí. Si `DESCARGA_ESCRITORIO` vuelve a `null`, la tarjeta
 * ofrece pedirla por WhatsApp.
 */

/** Ficha pública de la app en Google Play (aprobada; responde 200 desde 2026-11). */
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=cloud.escalapp.movil';

/** Instaladores del computador de la caja. `null` = se entrega por WhatsApp. */
export const DESCARGA_ESCRITORIO: {
  windows: string;
  linux: string;
  version: string;
} | null = {
  windows: 'https://api.escalapp.cloud/movil/escritorio/EscalApp-Caja-Setup-1.1.2.exe',
  linux: 'https://api.escalapp.cloud/movil/escritorio/escalapp-caja-1.1.2-linux-x64.tar.gz',
  version: '1.1.2',
};

@Component({
  selector: 'app-descargas-apps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="apps" id="apps" aria-labelledby="apps-titulo">
      <div class="apps__marco">
        <div class="apps__texto">
          <h2 class="apps__titulo" id="apps-titulo">Descarga nuestra app.</h2>
          <p class="apps__bajada">
            Instala EscalApp en los celulares de tus meseros y en el computador de la caja: las
            mismas pantallas de la web, con impresión directa a tus impresoras y funcionando aunque
            la señal vaya y venga.
          </p>
        </div>

        <ul class="apps__lista">
          <li class="app">
            <svg class="app__icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
              <path d="M10.5 18.5h3" />
            </svg>
            <h3 class="app__nombre">Celular Android</h3>
            <p class="app__texto">
              Para meseros, cocina y caja. Imprime por Bluetooth o por la red y escanea el QR de la
              orden de pago con la cámara.
            </p>
            <a class="app__boton" [href]="playStore" target="_blank" rel="noopener">
              Descargar en Google Play
            </a>
          </li>

          <li class="app">
            <svg class="app__icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="2.5" y="4" width="19" height="12.5" rx="1.5" />
              <path d="M9 20h6M12 16.5V20" />
            </svg>
            <h3 class="app__nombre">Computador de la caja</h3>
            <p class="app__texto">
              La caja en pantalla grande, con atajos de teclado e impresión a las impresoras USB y
              de red del local.
            </p>
            @if (escritorio) {
              <a class="app__boton" [href]="escritorio.windows" download>
                Descargar para Windows
              </a>
              <p class="app__nota">
                Doble clic en el archivo y «Instalar». ¿Tu caja usa Ubuntu?
                <a [href]="escritorio.linux" download>Descárgala para Linux</a>. Versión
                {{ escritorio.version }}.
              </p>
            } @else {
              <a
                class="app__boton app__boton--suave"
                [href]="whatsapp()"
                target="_blank"
                rel="noopener"
              >
                Pídela por WhatsApp
              </a>
            }
          </li>

          <li class="app">
            <svg class="app__icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="6.5" y="2.5" width="11" height="19" rx="3" />
              <path d="M10.5 5h3" />
            </svg>
            <h3 class="app__nombre">iPhone y iPad <span class="app__pronto">Muy pronto</span></h3>
            <p class="app__texto">
              Mientras llega a la App Store, abre <b>escalapp.cloud/restaurante</b> en Safari, toca
              Compartir y luego «Agregar a inicio»: queda como una app más.
            </p>
          </li>
        </ul>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
      --_titulo: var(--da-titulo, #1e2124);
      --_texto: var(--da-texto, #1e2124);
      --_mudo: var(--da-mudo, #5b6167);
      --_fondo: var(--da-fondo, transparent);
      --_tarjeta: var(--da-tarjeta, #ffffff);
      --_borde: var(--da-borde, #dfe1e2);
      --_acento: var(--da-acento, #1e2124);
      --_acento-texto: var(--da-acento-texto, #ffffff);
      --_marca: var(--da-marca, #b02d12);
      --_radio: var(--da-radio, 6px);
      --_radio-boton: var(--da-radio-boton, 6px);
    }

    .apps {
      padding-block: clamp(4rem, 3rem + 4vw, 7rem);
      /* Si la sección siguiente se sube encima (el arco de /restaurantes), la página suma aquí. */
      padding-bottom: calc(clamp(4rem, 3rem + 4vw, 7rem) + var(--da-extra-abajo, 0px));
      background: var(--_fondo);
      color: var(--_texto);
      scroll-margin-top: 5rem;
    }

    .apps__marco {
      width: 100%;
      max-width: var(--da-marco, 72rem);
      margin-inline: auto;
      padding-inline: var(--da-gutter, clamp(1.25rem, 0.8rem + 2vw, 2.5rem));
      display: grid;
      gap: clamp(2rem, 1.5rem + 2vw, 3rem);
    }

    .apps__titulo {
      margin: 0;
      font-family: var(--da-fuente-titulo, inherit);
      font-size: clamp(1.875rem, 1.4rem + 1.8vw, 2.875rem);
      font-weight: 750;
      line-height: 1.06;
      letter-spacing: -0.03em;
      color: var(--_titulo);
      text-wrap: balance;
    }

    .apps__bajada {
      margin: 0.9rem 0 0;
      max-width: 58ch;
      font-size: clamp(1.0625rem, 1rem + 0.25vw, 1.1875rem);
      line-height: 1.55;
      color: var(--_mudo);
    }

    .apps__lista {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr));
      gap: 1rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .app {
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
      min-width: 0;
      padding: 1.5rem;
      border: 1px solid var(--_borde);
      border-radius: var(--_radio);
      background: var(--_tarjeta);
    }

    .app__icono {
      width: 2rem;
      height: 2rem;
      fill: none;
      stroke: var(--_marca);
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .app__nombre {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      margin: 0.25rem 0 0;
      font-size: 1.125rem;
      font-weight: 700;
      color: var(--_titulo);
    }

    .app__pronto {
      padding: 0.15rem 0.55rem;
      border: 1px solid var(--_borde);
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--_mudo);
    }

    .app__texto {
      margin: 0;
      flex: 1;
      font-size: 0.9375rem;
      line-height: 1.5;
      color: var(--_mudo);
    }

    .app__texto b {
      color: var(--_texto);
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    .app__boton {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      margin-top: 0.4rem;
      padding: 0.7rem 1.2rem;
      border: 1px solid var(--_acento);
      border-radius: var(--_radio-boton);
      background: var(--_acento);
      color: var(--_acento-texto);
      font-size: 0.9375rem;
      font-weight: 600;
      text-decoration: none;
      touch-action: manipulation;
      transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
    }

    .app__nota {
      margin: 0;
      font-size: 0.8125rem;
      line-height: 1.45;
      color: var(--_mudo);
    }

    .app__nota a {
      color: var(--_titulo);
      font-weight: 600;
      text-underline-offset: 2px;
    }

    .app__boton--suave {
      background: transparent;
      color: var(--_titulo);
    }

    .app__boton:active {
      transform: scale(0.97);
    }

    .app__boton:focus-visible {
      outline: 3px solid var(--_marca);
      outline-offset: 3px;
    }
  `,
})
export class DescargasAppsComponent {
  /** Enlace de WhatsApp para pedir el instalador del computador. */
  readonly whatsapp = input.required<string>();

  protected readonly playStore = PLAY_STORE_URL;
  protected readonly escritorio = DESCARGA_ESCRITORIO;
}
