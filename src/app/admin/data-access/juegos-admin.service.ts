import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../auth/models/auth.models';
import {
  AliadoCampana,
  CampanaForm,
  JuegoAdmin,
  NegocioAliable,
  PartidaDetalle,
  TopFila,
} from '../models/juegos.models';

/**
 * JuegosAdminService — el panel de los minijuegos (super admin).
 *
 * Es el API propio del juego (`app.use('/juego', ...)` en admin_ws), no un bloque de `/admin`:
 * sus rutas públicas las usa el juego sin sesión. El panel va por `/juego/admin/*`, con la
 * sesión de la consola y `requireSuperAdmin`. Ver `admin_ws/docs/juegos/plataforma.md` §8.
 */
@Injectable({ providedIn: 'root' })
export class JuegosAdminService {
  private readonly http = inject(HttpClient);
  private readonly API = `${environment.juegoApiUrl}/admin`;

  private dato<T>(o: Observable<ApiResponse<T>>): Observable<T> {
    return o.pipe(map((r) => r.data as T));
  }

  resumen(): Observable<JuegoAdmin[]> {
    return this.dato(this.http.get<ApiResponse<JuegoAdmin[]>>(`${this.API}/resumen`));
  }

  guardarCampana(form: CampanaForm, idCampana: number | null): Observable<unknown> {
    return idCampana
      ? this.http.put(`${this.API}/campanas/${idCampana}`, form)
      : this.http.post(`${this.API}/campanas`, form);
  }

  aliados(idCampana: number): Observable<AliadoCampana[]> {
    return this.dato(
      this.http.get<ApiResponse<AliadoCampana[]>>(`${this.API}/campanas/${idCampana}/aliados`),
    );
  }

  guardarAliados(idCampana: number, aliados: AliadoCampana[]): Observable<AliadoCampana[]> {
    const cuerpo = {
      aliados: aliados.map((a, i) => ({
        id_negocio: a.id_negocio,
        rol: a.rol,
        texto: a.texto || null,
        orden: i + 1,
      })),
    };
    return this.dato(
      this.http.put<ApiResponse<AliadoCampana[]>>(
        `${this.API}/campanas/${idCampana}/aliados`,
        cuerpo,
      ),
    );
  }

  buscarNegocios(q: string): Observable<NegocioAliable[]> {
    const params = new HttpParams().set('q', q);
    return this.dato(
      this.http.get<ApiResponse<NegocioAliable[]>>(`${this.API}/negocios`, { params }),
    );
  }

  top(idCampana: number, limite = 30): Observable<TopFila[]> {
    const params = new HttpParams().set('limite', limite);
    return this.dato(
      this.http.get<ApiResponse<TopFila[]>>(`${this.API}/campanas/${idCampana}/top`, { params }),
    );
  }

  partida(idPartida: string): Observable<PartidaDetalle> {
    return this.dato(
      this.http.get<ApiResponse<PartidaDetalle>>(`${this.API}/partidas/${idPartida}`),
    );
  }

  anular(idPartida: string, motivo: string): Observable<unknown> {
    return this.http.post(`${this.API}/partidas/${idPartida}/anular`, { motivo });
  }

  aprobar(idPartida: string): Observable<unknown> {
    return this.http.post(`${this.API}/partidas/${idPartida}/aprobar`, {});
  }

  bloquear(
    idJugador: number,
    bloquear: boolean,
    motivo: string | null = null,
  ): Observable<unknown> {
    return this.http.post(`${this.API}/jugadores/${idJugador}/bloquear`, { bloquear, motivo });
  }
}
