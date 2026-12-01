import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../auth/models/auth.models';

export type EstadoVinculo =
  | 'PENDIENTE'
  | 'INVITADO'
  | 'ACTIVO'
  | 'SUSPENDIDO'
  | 'RECHAZADO'
  | 'REVOCADO'
  | 'RENUNCIADO';

export type OrigenVinculo = 'CREADO' | 'INVITACION' | 'SOLICITUD' | 'MIGRADO';

/** Un contador visto por el negocio («Mi contador»). */
export interface ContadorDelNegocio {
  id_vinculo: number;
  modo: 'LIGADO' | 'PROPIO' | null;
  origen: OrigenVinculo;
  estado: EstadoVinculo;
  nombre: string | null;
  correo: string | null;
  num_identificacion: string | null;
  tarjeta_profesional: string | null;
  tp_verificada: false;
  desde: string;
  invitacion_vence_en: string | null;
  motivo: string | null;
  emitidos_mes: number;
}

/** Un vínculo visto por la contadora («Mis empresas»). */
export interface MiVinculo {
  id_vinculo: number;
  id_negocio: number | null;
  /** Null en una SOLICITUD sin responder: el servidor no revela el nombre hasta que acepten. */
  negocio: string | null;
  nit: string | null;
  origen: OrigenVinculo;
  estado: EstadoVinculo;
  desde: string;
  invitacion_vence_en: string | null;
}

export interface ActividadContador {
  fecha: string;
  accion: string;
  tipo: string | null;
  numero: string | null;
  total: number | null;
}

export interface NuevoContadorLigado {
  nombres: string;
  apellidos: string;
  num_identificacion: string;
  email: string;
  tarjeta_profesional?: string | null;
  version_encargo?: string;
}

/** Versión del texto del encargo de tratamiento que acepta el negocio (Ley 1581). */
export const VERSION_ENCARGO = 'ENCARGO-2026-11';

/**
 * Vínculos contador ↔ negocio (ADR-034 Enmienda 1).
 *
 * Lado del negocio («Mi contador», solo el ADMINISTRADOR de ESE negocio):
 *   GET  /admin/negocios/:id/contadores
 *   POST /admin/negocios/:id/contadores                      (crear LIGADO, con enlace de activación)
 *   POST /admin/negocios/:id/contadores/invitar              (202 siempre)
 *   POST /admin/negocios/:id/contadores/:v/aceptar           ({ password, acepta_encargo, version_encargo })
 *   POST /admin/negocios/:id/contadores/:v/(rechazar|revocar|suspender|reactivar|restablecer-clave)
 *   GET  /admin/negocios/:id/contadores/:v/actividad?periodo
 *
 * Lado de la contadora:
 *   GET  /admin/contador/vinculos
 *   POST /admin/contador/vinculos/solicitar                  ({ nit }, 202 siempre)
 *   POST /admin/contador/vinculos/:v/(aceptar|rechazar|renunciar)
 */
@Injectable({ providedIn: 'root' })
export class VinculosContadorService {
  private readonly http = inject(HttpClient);
  private readonly API = environment.apiUrl;

  // ── negocio ───────────────────────────────────────────────
  listarDelNegocio(idNegocio: number): Observable<ContadorDelNegocio[]> {
    return this.http
      .get<
        ApiResponse<{ vinculos: ContadorDelNegocio[] }>
      >(`${this.API}/negocios/${idNegocio}/contadores`)
      .pipe(map((r) => r.data?.vinculos ?? []));
  }

  crearLigado(idNegocio: number, datos: NuevoContadorLigado): Observable<unknown> {
    return this.http.post(`${this.API}/negocios/${idNegocio}/contadores`, {
      ...datos,
      version_encargo: datos.version_encargo ?? VERSION_ENCARGO,
    });
  }

  invitar(idNegocio: number, email: string): Observable<unknown> {
    return this.http.post(`${this.API}/negocios/${idNegocio}/contadores/invitar`, {
      email,
      acepta_encargo: true,
      version_encargo: VERSION_ENCARGO,
    });
  }

  aceptarSolicitud(idNegocio: number, idVinculo: number, password: string): Observable<unknown> {
    return this.http.post(`${this.API}/negocios/${idNegocio}/contadores/${idVinculo}/aceptar`, {
      password,
      acepta_encargo: true,
      version_encargo: VERSION_ENCARGO,
    });
  }

  accion(
    idNegocio: number,
    idVinculo: number,
    accion: 'rechazar' | 'revocar' | 'suspender' | 'reactivar' | 'restablecer-clave',
    motivo?: string | null,
  ): Observable<unknown> {
    return this.http.post(
      `${this.API}/negocios/${idNegocio}/contadores/${idVinculo}/${accion}`,
      motivo ? { motivo } : {},
    );
  }

  actividad(
    idNegocio: number,
    idVinculo: number,
    periodo?: string | null,
  ): Observable<ActividadContador[]> {
    let params = new HttpParams();
    if (periodo) params = params.set('periodo', periodo);
    return this.http
      .get<
        ApiResponse<ActividadContador[]>
      >(`${this.API}/negocios/${idNegocio}/contadores/${idVinculo}/actividad`, { params })
      .pipe(map((r) => r.data ?? []));
  }

  // ── contadora ─────────────────────────────────────────────
  misVinculos(): Observable<MiVinculo[]> {
    return this.http
      .get<ApiResponse<MiVinculo[]>>(`${this.API}/contador/vinculos`)
      .pipe(map((r) => r.data ?? []));
  }

  solicitar(nit: string): Observable<unknown> {
    return this.http.post(`${this.API}/contador/vinculos/solicitar`, { nit });
  }

  responderInvitacion(idVinculo: number, accion: 'aceptar' | 'rechazar'): Observable<unknown> {
    return this.http.post(`${this.API}/contador/vinculos/${idVinculo}/${accion}`, {});
  }

  renunciar(idVinculo: number, motivo?: string | null): Observable<unknown> {
    return this.http.post(
      `${this.API}/contador/vinculos/${idVinculo}/renunciar`,
      motivo ? { motivo } : {},
    );
  }
}

/** Texto llano de cada estado, para pantallas y lectores de pantalla. */
export const ESTADO_VINCULO: Record<
  EstadoVinculo,
  { texto: string; tono: 'ok' | 'aviso' | 'neutro' | 'error' }
> = {
  PENDIENTE: { texto: 'Pide acceso', tono: 'aviso' },
  INVITADO: { texto: 'Invitación enviada', tono: 'neutro' },
  ACTIVO: { texto: 'Con acceso', tono: 'ok' },
  SUSPENDIDO: { texto: 'Suspendido', tono: 'aviso' },
  RECHAZADO: { texto: 'Rechazado', tono: 'neutro' },
  REVOCADO: { texto: 'Sin acceso', tono: 'error' },
  RENUNCIADO: { texto: 'Se desligó', tono: 'neutro' },
};
