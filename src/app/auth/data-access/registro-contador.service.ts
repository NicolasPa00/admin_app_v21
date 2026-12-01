import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.models';

export interface RegistroContadorDatos {
  email: string;
  nombres: string;
  apellidos: string;
  num_identificacion: string;
  tarjeta_profesional?: string | null;
  captcha_token?: string | null;
}

export interface RegistroContadorVerificar {
  email: string;
  code: string;
  password: string;
  acepta_terminos: true;
  version_legales: string;
  token_invitacion?: string | null;
  captcha_token?: string | null;
}

export interface RegistroContadorResultado {
  id_usuario: number;
  vinculo: { id_vinculo: number; estado: string } | null;
}

/**
 * Registro del contador PROPIO y activación de la cuenta LIGADA (ADR-034 Enmienda 1). Rutas
 * públicas, sin token:
 *   POST /admin/auth/registro-contador/enviar-codigo → { enviado: true } (siempre igual)
 *   POST /admin/auth/registro-contador/verificar     → { id_usuario, vinculo | null }
 *   POST /admin/auth/activar-cuenta                  → { activada: true }
 */
@Injectable({ providedIn: 'root' })
export class RegistroContadorService {
  private readonly http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/auth`;

  enviarCodigo(datos: RegistroContadorDatos): Observable<{ enviado: boolean }> {
    return this.http
      .post<ApiResponse<{ enviado: boolean }>>(`${this.API}/registro-contador/enviar-codigo`, datos)
      .pipe(map((r) => r.data ?? { enviado: true }));
  }

  verificar(datos: RegistroContadorVerificar): Observable<RegistroContadorResultado> {
    return this.http
      .post<
        ApiResponse<RegistroContadorResultado>
      >(`${this.API}/registro-contador/verificar`, datos)
      .pipe(map((r) => r.data as RegistroContadorResultado));
  }

  activarCuenta(token: string, password: string): Observable<{ activada: boolean }> {
    return this.http
      .post<ApiResponse<{ activada: boolean }>>(`${this.API}/activar-cuenta`, { token, password })
      .pipe(map((r) => r.data ?? { activada: true }));
  }
}

/** Mismas reglas que el backend (`claveSegura` en routes/index.js). */
export function errorDeClave(clave: string): string | null {
  if (clave.length < 8) return 'Mínimo 8 caracteres';
  if (clave.length > 72) return 'Máximo 72 caracteres';
  if (!/[A-Z]/.test(clave)) return 'Al menos una mayúscula';
  if (!/\d/.test(clave)) return 'Al menos un número';
  return null;
}

/** El mensaje del servidor, o uno llano. */
export function mensajeServidor(err: unknown, porDefecto: string): string {
  const e = err as { status?: number; error?: { message?: string; errors?: { msg?: string }[] } };
  if (e?.status === 0)
    return 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.';
  if (e?.status === 429) return 'Hiciste muchos intentos. Espera unos minutos y vuelve a intentar.';
  const primero = e?.error?.errors?.[0]?.msg;
  return primero || e?.error?.message || porDefecto;
}
