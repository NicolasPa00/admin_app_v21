import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AsistenteEscalappService } from '../../data-access/asistente-escalapp.service';
import { AsistentePromocionesComponent } from '../whatsapp/asistente-promociones.component';

/**
 * Promociones de EscalApp (`/admin/promociones`, solo super administrador), entrada propia del
 * menú desde el 2026-12-06 (plan `admin_ws/docs/plan-promociones-escalapp.md`, D2 y F3).
 *
 * Antes era una pestaña de `/admin/whatsapp`. Lo de dentro es el mismo
 * `AsistentePromocionesComponent`, fijado al negocio de tipo ESCALAPP: EscalApp les escribe
 * promociones a SUS clientes registrados (administradores de los negocios que aceptaron la
 * finalidad comercial, versión legal 1.2), nunca a los clientes de los negocios.
 */
@Component({
  selector: 'app-promociones-escalapp',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AsistentePromocionesComponent, RouterLink],
  template: `
    <header class="pe-cab">
      <h1>Promociones</h1>
      <p>
        Novedades y ofertas de EscalApp por WhatsApp, solo para los administradores de los negocios
        clientes que aceptaron recibirlas. Cada mensaje trae la baja.
      </p>
    </header>

    @switch (estado()) {
      @case ('cargando') {
        <p class="pe-nota" role="status">Cargando…</p>
      }
      @case ('sin-configurar') {
        <div class="es-card pe-nota">
          Falta el negocio de EscalApp en esta base. Configúralo desde
          <a routerLink="/admin/whatsapp">WhatsApp</a>.
        </div>
      }
      @case ('error') {
        <div class="es-card pe-nota">
          No se pudo cargar. <button type="button" class="btn btn--outline btn--sm" (click)="cargar()">Reintentar</button>
        </div>
      }
      @default {
        @if (idNegocio(); as id) {
          <app-asistente-promociones [idNegocio]="id" />
        }
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .pe-cab {
      margin-bottom: 20px;
      h1 {
        margin: 0 0 4px;
        font-size: var(--font-size-xl);
        font-weight: 700;
      }
      p {
        margin: 0;
        font-size: var(--font-size-sm);
        color: var(--color-text-secondary);
      }
    }
    .pe-nota {
      padding: 16px;
      font-size: var(--font-size-sm);
    }
  `,
})
export class PromocionesEscalappComponent implements OnInit {
  private readonly api = inject(AsistenteEscalappService);
  private readonly platformId = inject(PLATFORM_ID);

  readonly estado = signal<'cargando' | 'listo' | 'sin-configurar' | 'error'>('cargando');
  private readonly _idNegocio = signal<number | null>(null);
  readonly idNegocio = computed(() => this._idNegocio());

  ngOnInit(): void {
    // En el servidor no hay sesión: la consulta fallaría y la página saldría con el error pintado.
    if (isPlatformBrowser(this.platformId)) this.cargar();
  }

  cargar(): void {
    this.estado.set('cargando');
    this.api.getResumen().subscribe({
      next: (r) => {
        this._idNegocio.set(r.negocio.id_negocio);
        this.estado.set('listo');
      },
      error: (err: HttpErrorResponse) =>
        this.estado.set(err?.status === 409 ? 'sin-configurar' : 'error'),
    });
  }
}
