import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../auth/models/auth.models';

export interface NumeroPropio {
  id: string;
  numero: string | null;
  nombre: string | null;
  estadoNombre: string | null;
  /** El negocio que atiende ese número. Con dueño, desde aquí no se toca. */
  negocio: string | null;
  uso: string | null;
  paso: 'codigo' | 'activar' | 'listo';
}

export interface Autorizado {
  numero: string;
  nombre: string;
  id_usuario: number;
  /** false: esa persona ya no es super administrador y el agente no le contesta. */
  vigente: boolean;
}

export interface NumerosPropios {
  numeros: NumeroPropio[];
  error_meta: string | null;
  usos: { clave: string; nombre: string }[];
  autorizados: Autorizado[];
  administradores: { id_usuario: number; nombre: string }[];
}

/** Los números de WhatsApp de EscalApp (solo super admin). admin_ws · docs/numeros-whatsapp.md */
@Injectable({ providedIn: 'root' })
export class NumerosService {
  private readonly http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/numeros-whatsapp`;

  listar(): Observable<NumerosPropios> {
    return this.http
      .get<ApiResponse<NumerosPropios>>(this.API)
      .pipe(map((r) => r.data as NumerosPropios));
  }

  agregar(numero: string, nombre: string): Observable<string> {
    return this.http
      .post<ApiResponse<{ id: string }>>(this.API, { numero, nombre })
      .pipe(map((r) => r.data!.id));
  }

  pedirCodigo(id: string, medio: 'SMS' | 'VOICE'): Observable<unknown> {
    return this.http.post(`${this.API}/${id}/codigo`, { medio });
  }

  /** Verifica y activa. Devuelve un aviso si algo quedó por comprobar. */
  verificar(id: string, codigo: string): Observable<string | null> {
    return this.conAviso(`${id}/verificar`, { codigo });
  }

  activar(id: string): Observable<string | null> {
    return this.conAviso(`${id}/activar`, {});
  }

  usar(id: string, uso: string | null): Observable<unknown> {
    return this.http.put(`${this.API}/${id}/uso`, { uso });
  }

  autorizar(numero: string, idUsuario: number): Observable<unknown> {
    return this.http.post(`${this.API}/autorizados`, { numero, id_usuario: idUsuario });
  }

  quitarAutorizado(numero: string): Observable<unknown> {
    return this.http.delete(`${this.API}/autorizados/${numero}`);
  }

  private conAviso(ruta: string, cuerpo: object): Observable<string | null> {
    return this.http
      .post<ApiResponse<{ aviso: string | null }>>(`${this.API}/${ruta}`, cuerpo)
      .pipe(map((r) => r.data?.aviso ?? null));
  }
}
