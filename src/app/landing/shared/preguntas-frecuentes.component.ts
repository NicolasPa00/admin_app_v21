import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, input } from '@angular/core';

import { SeoService } from '../../core/services/seo.service';

/** Una pregunta con su respuesta. La respuesta es TEXTO plano: es lo mismo que lee Google. */
export interface PreguntaFrecuente {
  pregunta: string;
  respuesta: string;
}

/**
 * Las preguntas frecuentes de una landing, con su `FAQPage` en JSON-LD.
 *
 * ## Por qué existe (2026-11-13)
 *
 * La auditoría SEO encontró que ninguna landing respondía a las preguntas que un dueño escribe
 * en Google antes de comprar («¿cuánto cuesta?», «¿tengo que cambiar de número?», «¿sirve sin
 * internet?»). Las respuestas estaban repartidas por la página en tarjetas y calculadoras, que
 * es lo que convence a una persona, pero no son la frase que Google empareja con la búsqueda.
 *
 * ## Una sola lista para lo visible y lo estructurado
 *
 * Google exige que el contenido de un `FAQPage` **se vea en la página**; un JSON-LD con
 * preguntas que el visitante no puede leer es motivo de acción manual. Por eso el componente
 * pinta y declara desde el mismo arreglo: es imposible que digan cosas distintas.
 *
 * Va en `<details>` y no en un acordeón con JavaScript: funciona en el HTML prerenderizado,
 * sin hidratar, y Google indexa el contenido plegado igual que el abierto.
 *
 * El JSON-LD lleva un id FIJO (`faq`) y se retira al salir: navegando dentro de la app, la
 * página siguiente no puede heredar las preguntas de la anterior.
 */
@Component({
  selector: 'app-preguntas-frecuentes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="faq" aria-labelledby="faq-titulo">
      <div class="faq__marco">
        <h2 class="faq__titulo" id="faq-titulo">{{ titulo() }}</h2>
        <div class="faq__lista">
          @for (p of preguntas(); track p.pregunta; let primera = $first) {
            <details class="faq__item" [open]="primera">
              <summary class="faq__pregunta">
                <h3 class="faq__texto-pregunta">{{ p.pregunta }}</h3>
                <span class="faq__signo" aria-hidden="true"></span>
              </summary>
              <p class="faq__respuesta">{{ p.respuesta }}</p>
            </details>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    /* Sección CLARA también en el modo oscuro de la landing: es texto para leer, y ahí el tema
       oscuro deja lo claro a propósito (ver shared/_oscuro.scss). Los --r-* llegan heredados
       del :host de la página; los valores de respaldo son los mismos por si se usa fuera. */
    :host {
      display: block;
    }

    .faq {
      padding-block: clamp(3.5rem, 2rem + 5vw, 6.5rem);
      background: var(--r-blanco, #ffffff);
      color: var(--r-tinta, #212142);
    }

    .faq__marco {
      width: 100%;
      max-width: 880px;
      margin-inline: auto;
      padding-inline: var(--r-gutter, 16px);
    }

    .faq__titulo {
      margin: 0 0 clamp(1.75rem, 1rem + 2vw, 2.75rem);
      font-size: clamp(1.75rem, 1.15rem + 2.1vw, 2.6rem);
      font-weight: 800;
      line-height: 1.1;
      letter-spacing: -0.03em;
      text-wrap: balance;
    }

    .faq__lista {
      border-top: 1px solid var(--r-borde-marcado, #cbc4de);
    }

    .faq__item {
      border-bottom: 1px solid var(--r-borde-marcado, #cbc4de);
    }

    .faq__pregunta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding-block: 1.15rem;
      cursor: pointer;
      list-style: none;
    }

    .faq__pregunta::-webkit-details-marker {
      display: none;
    }

    .faq__pregunta:focus-visible {
      outline: 2px solid var(--r-violeta, #5d5497);
      outline-offset: 4px;
      border-radius: 4px;
    }

    .faq__texto-pregunta {
      margin: 0;
      font-size: clamp(1.02rem, 0.95rem + 0.3vw, 1.15rem);
      font-weight: 700;
      line-height: 1.35;
    }

    /* Un «+» que gira a «×» al abrir. Dibujado con dos barras para no depender de un icono. */
    .faq__signo {
      position: relative;
      flex: none;
      width: 1.1rem;
      height: 1.1rem;
      color: var(--r-violeta, #5d5497);
    }

    .faq__signo::before,
    .faq__signo::after {
      content: '';
      position: absolute;
      inset: 50% 0 auto;
      height: 2px;
      margin-top: -1px;
      border-radius: 2px;
      background: currentColor;
      transition: transform 220ms var(--r-paso, ease);
    }

    .faq__signo::after {
      transform: rotate(90deg);
    }

    .faq__item[open] .faq__signo::before {
      transform: rotate(45deg);
    }

    .faq__item[open] .faq__signo::after {
      transform: rotate(135deg);
    }

    .faq__respuesta {
      margin: 0;
      padding-bottom: 1.35rem;
      max-width: 68ch;
      color: var(--r-mudo, #4f4c68);
      font-size: 1rem;
      line-height: 1.65;
    }

    @media (prefers-reduced-motion: reduce) {
      .faq__signo::before,
      .faq__signo::after {
        transition: none;
      }
    }
  `,
})
export class PreguntasFrecuentesComponent implements OnInit, OnDestroy {
  private readonly seo = inject(SeoService);

  readonly preguntas = input.required<PreguntaFrecuente[]>();
  readonly titulo = input('Preguntas frecuentes');

  // En `ngOnInit` y no en `afterNextRender`: las landings son `Prerender` y el JSON-LD tiene que
  // quedar horneado en el HTML que recibe el rastreador.
  ngOnInit(): void {
    this.seo.datosEstructurados('faq', {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: this.preguntas().map((p) => ({
        '@type': 'Question',
        name: p.pregunta,
        acceptedAnswer: { '@type': 'Answer', text: p.respuesta },
      })),
    });
  }

  ngOnDestroy(): void {
    this.seo.quitarDatosEstructurados('faq');
  }
}
