import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { NegocioEntrada, claveModulo } from './entrada';

/** Dónde se recuerda el último negocio elegido (solo el id; nada personal). */
const CLAVE_ULTIMO = 'escalapp_ultimo_negocio';

/** Prefijo de API → URL de la app, para los siete módulos que el panel conoce. */
type ModuloPath =
  | 'restaurante'
  | 'parqueadero'
  | 'gym'
  | 'tienda'
  | 'reserva'
  | 'celulares'
  | 'eventos';

const APPS: Readonly<Record<string, { path: ModuloPath; url: string }>> = {
  RESTAURANTE: { path: 'restaurante', url: environment.negocioAppUrl },
  CELULARES: { path: 'celulares', url: environment.celularesAppUrl },
  RESERVA: { path: 'reserva', url: environment.reservaAppUrl },
  GIMNASIO: { path: 'gym', url: environment.gymAppUrl },
  PARQUEADERO: { path: 'parqueadero', url: environment.parqueaderoAppUrl },
  TIENDA: { path: 'tienda', url: environment.tiendaAppUrl },
  EVENTOS: { path: 'eventos', url: environment.eventosAppUrl },
};

interface RespuestaNegocios {
  success: boolean;
  data?: (NegocioEntrada & { estado?: string })[];
}

/**
 * Entrar a un negocio desde el panel (ADR-037, fase 1).
 *
 * Es la lógica que vivía dentro de `entrarAlNegocio()` del Inicio, sacada aquí para que la usen el
 * Inicio, la pantalla «¿A qué negocio entras?» y el salto directo tras el login: pedir un código de
 * un solo uso (30 s) a `/<modulo>/auth/generar-codigo` y llevar al usuario a
 * `<app>/auth/callback?code=…`, donde la app lo canjea por su sesión.
 */
@Injectable({ providedIn: 'root' })
export class EntradaNegocioService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly platformId = inject(PLATFORM_ID);

  /** Los negocios activos del usuario, con `modulo` y `oficio` (GET /admin/mis-negocios). */
  misNegocios(): Observable<NegocioEntrada[]> {
    return this.http
      .get<RespuestaNegocios>(`${environment.apiUrl}/mis-negocios`)
      .pipe(map((r) => (r.data ?? []).filter((n) => !n.estado || n.estado === 'A')));
  }

  /** La app de un módulo, o `undefined` si no tiene. */
  appDe(modulo: string | null | undefined): { path: ModuloPath; url: string } | undefined {
    return APPS[claveModulo(modulo)];
  }

  /** El último negocio elegido en este navegador, o `null`. */
  ultimo(): number | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    const v = Number(localStorage.getItem(CLAVE_ULTIMO));
    return Number.isInteger(v) && v > 0 ? v : null;
  }

  recordar(idNegocio: number): void {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(CLAVE_ULTIMO, String(idNegocio));
    }
  }

  /**
   * Pide el código y salta a la app del negocio. Devuelve `false` si el módulo no tiene app (quien
   * llama decide qué hacer). Sin token o sin código no se puede pasar la sesión: se cierra la
   * sesión para que entre de nuevo, como hacía el Inicio.
   */
  entrar(negocio: { id_negocio: number; modulo?: string | null }): boolean {
    const app = this.appDe(negocio.modulo);
    if (!app) return false;

    const token = this.auth.getAccessToken();
    if (!token) {
      this.auth.logout();
      return true;
    }

    this.recordar(negocio.id_negocio);
    const raiz = environment.apiUrl.replace(/\/admin\/?$/, '');
    this.http
      .post<{ success: boolean; data?: { code: string } }>(
        `${raiz}/${app.path}/auth/generar-codigo`,
        { token, id_negocio: negocio.id_negocio },
      )
      .pipe(map((r) => r.data?.code ?? ''))
      .subscribe({
        next: (code) => {
          if (!code) {
            this.auth.logout();
            return;
          }
          window.location.href = `${app.url}/auth/callback?code=${encodeURIComponent(code)}`;
        },
        error: () => this.auth.logout(),
      });
    return true;
  }
}
