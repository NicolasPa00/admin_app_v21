import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../auth/models/auth.models';
import {
  AvisoPago,
  AvisoSinNegocio,
  Buzon,
  CambiosBuzon,
  CambiosTotem,
  DiarioCelular,
  QrLeido,
  SaludPagos,
  Totem,
} from '../models/pagos-verificados.models';

/**
 * PagosVerificadosService — el buzón de avisos del banco y los tótems de un negocio (ADR-035).
 *
 * Endpoints (admin_ws, todos `requireSuperAdmin`; contrato en `docs/totem-pagos-api.md` §3):
 *   GET   /admin/pagos/:id/buzon               (lo crea inactivo si no existe)
 *   PUT   /admin/pagos/:id/buzon               (422 BUZON_INVALIDO / BUZON_INCOMPLETO)
 *   POST  /admin/pagos/leer-qr                 { imagen } → { qr_cobro, llave }
 *   POST  /admin/pagos/:id/buzon/rotar         (dirección nueva: hay que cambiar el reenvío)
 *   GET   /admin/pagos/:id/avisos?limite=
 *   GET   /admin/pagos/avisos-sin-negocio?limite=
 *   GET   /admin/pagos/:id/totems
 *   POST  /admin/pagos/:id/totems              { nombre }
 *   PATCH /admin/pagos/:id/totems/:idTotem     { nombre?, activo?, regenerar? }
 *   GET   /admin/pagos/salud                   (celulares lectores, alarmas, pagos sin dueño)
 *   GET   /admin/pagos/celulares/:id/diario?horas=   (diario de diagnóstico, Cobros 1.2.1)
 */
@Injectable({ providedIn: 'root' })
export class PagosVerificadosService {
  private readonly http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/pagos`;

  obtenerBuzon(idNegocio: number): Observable<Buzon> {
    return this.http
      .get<ApiResponse<Buzon>>(`${this.API}/${idNegocio}/buzon`)
      .pipe(map((r) => r.data as Buzon));
  }

  guardarBuzon(idNegocio: number, cambios: CambiosBuzon): Observable<Buzon> {
    return this.http
      .put<ApiResponse<Buzon>>(`${this.API}/${idNegocio}/buzon`, cambios)
      .pipe(map((r) => r.data as Buzon));
  }

  /** Lee el QR Bre-B de una captura (data URL). No guarda: se guarda con «Guardar». */
  leerQr(imagen: string): Observable<QrLeido> {
    return this.http
      .post<ApiResponse<QrLeido>>(`${this.API}/leer-qr`, { imagen })
      .pipe(map((r) => r.data as QrLeido));
  }

  rotarDireccion(idNegocio: number): Observable<Buzon> {
    return this.http
      .post<ApiResponse<Buzon>>(`${this.API}/${idNegocio}/buzon/rotar`, {})
      .pipe(map((r) => r.data as Buzon));
  }

  avisos(idNegocio: number, limite = 100): Observable<AvisoPago[]> {
    const params = new HttpParams().set('limite', limite);
    return this.http
      .get<ApiResponse<AvisoPago[]>>(`${this.API}/${idNegocio}/avisos`, { params })
      .pipe(map((r) => r.data ?? []));
  }

  avisosSinNegocio(limite = 50): Observable<AvisoSinNegocio[]> {
    const params = new HttpParams().set('limite', limite);
    return this.http
      .get<ApiResponse<AvisoSinNegocio[]>>(`${this.API}/avisos-sin-negocio`, { params })
      .pipe(map((r) => r.data ?? []));
  }

  totems(idNegocio: number): Observable<Totem[]> {
    return this.http
      .get<ApiResponse<Totem[]>>(`${this.API}/${idNegocio}/totems`)
      .pipe(map((r) => r.data ?? []));
  }

  crearTotem(idNegocio: number, nombre: string): Observable<Totem> {
    return this.http
      .post<ApiResponse<Totem>>(`${this.API}/${idNegocio}/totems`, { nombre })
      .pipe(map((r) => r.data as Totem));
  }

  actualizarTotem(idNegocio: number, idTotem: number, cambios: CambiosTotem): Observable<Totem> {
    return this.http
      .patch<ApiResponse<Totem>>(`${this.API}/${idNegocio}/totems/${idTotem}`, cambios)
      .pipe(map((r) => r.data as Totem));
  }

  /**
   * Salud de los celulares con EscalApp Cobros y los pagos sin dueño (contrato Cobros 1.2 §2.1).
   * `null` si el backend todavía no tiene el endpoint (404): la pantalla simplemente no lo muestra.
   */
  salud(): Observable<SaludPagos | null> {
    return this.http.get<ApiResponse<SaludPagos>>(`${this.API}/salud`).pipe(
      map((r) => {
        const d = r.data;
        return {
          celulares: d?.celulares ?? [],
          alarmas_abiertas: d?.alarmas_abiertas ?? [],
          sin_dueno: d?.sin_dueno ?? [],
          mensualidades_sin_aplicar: d?.mensualidades_sin_aplicar ?? [],
        };
      }),
      catchError((err: unknown) =>
        err instanceof HttpErrorResponse && err.status === 404 ? of(null) : throwError(() => err),
      ),
    );
  }

  /** El diario de diagnóstico de un celular: eventos traducidos (más nuevos primero) y resumen de 24 h. */
  diario(idLector: number, horas = 48): Observable<DiarioCelular> {
    const params = new HttpParams().set('horas', String(horas));
    return this.http
      .get<ApiResponse<DiarioCelular>>(`${this.API}/celulares/${idLector}/diario`, { params })
      .pipe(map((r) => r.data as DiarioCelular));
  }
}
