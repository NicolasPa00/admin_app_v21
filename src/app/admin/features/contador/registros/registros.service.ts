import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ApiResponse } from '../../../../auth/models/auth.models';
import { RegistroPeticion, RegistroPortal } from './registros.models';

/**
 * Registro de compras y gastos del libro propio del portal. Como toda escritura del portal, cada una
 * lleva `Idempotency-Key`: el diálogo crea UNA llave al abrirse y la reutiliza en sus reintentos.
 *
 *   POST /contador/empresas/:id/registros
 *   PUT  /contador/empresas/:id/registros/:id_registro
 *   POST /contador/empresas/:id/registros/:id_registro/anular
 */
@Injectable({ providedIn: 'root' })
export class RegistrosContadorService {
  private readonly http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/contador/empresas`;

  crear(idNegocio: number, datos: RegistroPeticion, llave: string): Observable<RegistroPortal> {
    return this.http
      .post<
        ApiResponse<RegistroPortal>
      >(`${this.API}/${idNegocio}/registros`, datos, { headers: this.cabecera(llave) })
      .pipe(map((r) => r.data as RegistroPortal));
  }

  corregir(
    idNegocio: number,
    idRegistro: number,
    datos: RegistroPeticion,
    llave: string,
  ): Observable<RegistroPortal> {
    return this.http
      .put<
        ApiResponse<RegistroPortal>
      >(`${this.API}/${idNegocio}/registros/${idRegistro}`, datos, { headers: this.cabecera(llave) })
      .pipe(map((r) => r.data as RegistroPortal));
  }

  anular(
    idNegocio: number,
    idRegistro: number,
    motivo: string,
    llave: string,
  ): Observable<RegistroPortal> {
    return this.http
      .post<
        ApiResponse<RegistroPortal>
      >(`${this.API}/${idNegocio}/registros/${idRegistro}/anular`, { motivo }, { headers: this.cabecera(llave) })
      .pipe(map((r) => r.data as RegistroPortal));
  }

  private cabecera(llave: string): HttpHeaders {
    return new HttpHeaders({ 'Idempotency-Key': llave });
  }
}
