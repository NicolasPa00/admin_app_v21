import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ApiResponse } from '../../../../auth/models/auth.models';
import {
  AnotacionEgreso,
  AnotacionEgresoPeticion,
  RegistroPeticion,
  RegistroPortal,
} from './registros.models';

/**
 * Registro de compras y gastos del libro propio del portal. Como toda escritura del portal, cada una
 * lleva `Idempotency-Key`: el diálogo crea UNA llave al abrirse y la reutiliza en sus reintentos.
 *
 *   POST /contador/empresas/:id/registros
 *   PUT  /contador/empresas/:id/registros/:id_registro
 *   POST /contador/empresas/:id/registros/:id_registro/anular
 *   PUT  /contador/empresas/:id/gastos/caja/:id_movimiento/anotacion  (categoría y proveedor de un egreso de caja)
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

  /** Completa un egreso de caja: su categoría y su proveedor (todo vacío quita la anotación). */
  anotarEgreso(
    idNegocio: number,
    idMovimiento: number,
    datos: AnotacionEgresoPeticion,
    llave: string,
  ): Observable<{ id_movimiento: number; anotacion: AnotacionEgreso | null }> {
    return this.http
      .put<
        ApiResponse<{ id_movimiento: number; anotacion: AnotacionEgreso | null }>
      >(`${this.API}/${idNegocio}/gastos/caja/${idMovimiento}/anotacion`, datos, { headers: this.cabecera(llave) })
      .pipe(map((r) => r.data as { id_movimiento: number; anotacion: AnotacionEgreso | null }));
  }

  private cabecera(llave: string): HttpHeaders {
    return new HttpHeaders({ 'Idempotency-Key': llave });
  }
}
