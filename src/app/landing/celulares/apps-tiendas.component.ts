import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * «Descarga nuestra app» de la landing de Tiendas (2026-12-20), en «Próximamente».
 *
 * Las apps de Tiendas existen (EscalApp Tiendas de escritorio en `escalapp_escritorio`, producto
 * `tiendas`; la de Android en `escalapp_movil`, flavor `tiendas`) pero aún no están publicadas: no
 * hay ficha en Google Play ni instaladores en el servidor. Por eso las tarjetas cuentan qué harán y
 * no llevan botón de descarga. No se usa `shared/descargas-apps`: esa trae la app del RESTAURANTE
 * (Play Store `cloud.escalapp.movil` y EscalApp Caja), que dentro abre el restaurante, no la tienda.
 *
 * Al publicarlas: cambiar `.app__pronto` por los botones (Google Play y el .exe / .tar.gz que sirve
 * el backend desde `/movil/escritorio-tiendas/`).
 *
 * Toma los colores de la página (`--r-*`, `--s-titulo`, `--t-*`, `--f-titulo`), que se heredan,
 * así que sigue al tema claro y oscuro sin reglas propias.
 */
@Component({
  selector: 'es-apps-tiendas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="apps" id="apps" aria-labelledby="apps-titulo">
      <div class="apps__marco">
        <div class="apps__texto">
          <h2 class="apps__titulo" id="apps-titulo">
            Muy pronto, en tu celular y en tu computador.
          </h2>
          <p class="apps__bajada">
            Estamos terminando las apps de EscalApp Tiendas: las mismas pantallas de la web, con la
            cámara para leer IMEI y la impresora del mostrador conectada directo.
          </p>
        </div>

        <ul class="apps__lista">
          <li class="app">
            <svg class="app__icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
              <path d="M10.5 18.5h3" />
            </svg>
            <h3 class="app__nombre">
              Celular Android <span class="app__pronto">Próximamente</span>
            </h3>
            <p class="app__texto">
              Lee los IMEI de una caja tras otra con la cámara, avisa si uno ya está en el
              inventario e imprime por Bluetooth.
            </p>
          </li>

          <li class="app">
            <svg class="app__icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="2.5" y="4" width="19" height="12.5" rx="1.5" />
              <path d="M9 20h6M12 16.5V20" />
            </svg>
            <h3 class="app__nombre">
              Computador de la tienda <span class="app__pronto">Próximamente</span>
            </h3>
            <p class="app__texto">
              Para Windows y Linux. Imprime el tiquete y la garantía sin ventanas, abre el cajón y
              recibe el lector de códigos aunque estés en otra pantalla.
            </p>
          </li>

          <li class="app">
            <svg class="app__icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="6.5" y="2.5" width="11" height="19" rx="3" />
              <path d="M10.5 5h3" />
            </svg>
            <h3 class="app__nombre">iPhone y iPad <span class="app__pronto">Próximamente</span></h3>
            <p class="app__texto">
              Mientras tanto, abre <b>escalapp.cloud/celulares</b> en Safari, toca Compartir y luego
              «Agregar a inicio»: queda como una app más.
            </p>
          </li>
        </ul>

        <p class="apps__aviso">
          ¿Quieres que te avisemos cuando salgan?
          <a [href]="whatsapp()" target="_blank" rel="noopener">Escríbenos por WhatsApp</a>.
        </p>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }

    .apps {
      padding-block: clamp(4rem, 3rem + 4vw, 7rem);
      scroll-margin-top: calc(var(--r-cabecera, 64px) + 1rem);
    }

    .apps__marco {
      width: 100%;
      max-width: var(--r-marco, 1280px);
      margin-inline: auto;
      padding-inline: var(--r-gutter, 16px);
      display: grid;
      gap: clamp(2rem, 1.5rem + 2vw, 3rem);
    }

    .apps__titulo {
      margin: 0;
      max-width: 22ch;
      font-family: var(--f-titulo, inherit);
      font-size: clamp(1.75rem, 1.3rem + 1.5vw, 2.625rem);
      font-weight: 700;
      line-height: 1.08;
      letter-spacing: -0.025em;
      color: var(--s-titulo);
      text-wrap: balance;
    }

    .apps__bajada {
      margin: 0.9rem 0 0;
      max-width: 58ch;
      font-size: clamp(1.125rem, 1.05rem + 0.3vw, 1.3125rem);
      line-height: 1.55;
      color: var(--r-mudo);
    }

    .apps__lista {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(17rem, 100%), 1fr));
      gap: 1rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .app {
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
      min-width: 0;
      padding: 1.75rem;
      border: 1px solid var(--r-borde);
      border-radius: 18px;
      background: var(--r-blanco);
    }

    .app__icono {
      width: 2.25rem;
      height: 2.25rem;
      fill: none;
      stroke: var(--r-violeta);
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    /* La etiqueta va siempre debajo del nombre: así cae igual en las tres tarjetas. */
    .app__nombre {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5rem;
      margin: 0.25rem 0 0;
      font-family: var(--f-titulo, inherit);
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--s-titulo);
    }

    .app__pronto {
      padding: 0.2rem 0.65rem;
      border-radius: 999px;
      background: var(--r-superficie);
      color: var(--r-violeta);
      font-family: var(--es-font-sans, 'Inter', system-ui, sans-serif);
      font-size: 0.8125rem;
      font-weight: 600;
      letter-spacing: 0;
    }

    .app__texto {
      margin: 0;
      font-size: 1.0625rem;
      line-height: 1.55;
      color: var(--r-mudo);
    }

    .app__texto b {
      color: var(--r-tinta);
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    .apps__aviso {
      margin: 0;
      font-size: 1.0625rem;
      color: var(--r-mudo);
    }

    .apps__aviso a {
      display: inline-block;
      padding-block: 0.6rem; /* 44 px de toque en el celular */
      color: var(--r-violeta);
      font-weight: 600;
      text-underline-offset: 3px;
    }

    .apps__aviso a:focus-visible {
      outline: 3px solid var(--r-violeta);
      outline-offset: 2px;
      border-radius: 4px;
    }
  `,
})
export class AppsTiendasComponent {
  /** Enlace de WhatsApp de EscalApp, el mismo del cierre. */
  readonly whatsapp = input.required<string>();
}
