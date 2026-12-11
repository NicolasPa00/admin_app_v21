import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ApiResponse } from '../../../../auth/models/auth.models';
import {
  CandidatosSemanales,
  LineasSoporte,
  OrigenGastoSoporte,
  SoporteSemanalPeticion,
  ClaseSoporte,
  ListaSoporte,
  NotaAjustePeticion,
  ResumenSoporte,
  SoporteCompraPeticion,
  SoporteDeCompras,
  SoporteSueltoPeticion,
  TerceroFiscal,
  TerceroPeticion,
  VerticalCompra,
} from './soporte.models';

/**
 * Documento soporte desde el Portal del contador (ADR-034 Enmienda 1 §6).
 *
 * Como toda emisión del portal, cada escritura lleva `Idempotency-Key`: el diálogo crea UNA llave al
 * abrirse (`nuevaLlave()` de `emitir/emision.service`) y la reutiliza en sus reintentos.
 *
 *   GET  /contador/empresas/:id/soporte?periodo=
 *   GET  /contador/empresas/:id/soporte/:doc/lineas
 *   GET  /contador/empresas/:id/terceros?q=
 *   POST /contador/empresas/:id/terceros · PUT .../terceros/:id_tercero
 *   POST /contador/empresas/:id/soporte
 *   POST /contador/empresas/:id/compras/:vertical/:id_compra/soporte
 *   GET  /contador/empresas/:id/compras/:vertical/soporte?ids=
 *   POST /contador/empresas/:id/soporte/:doc/nota-ajuste
 *   POST /contador/empresas/:id/gastos/:origen/:id_gasto/soporte
 *   POST /contador/empresas/:id/registros/:id_registro/soporte
 *   GET  /contador/empresas/:id/gastos/:origen/soporte?ids=
 *   GET  /contador/empresas/:id/soporte/semanal/candidatos?id_tercero=&semana=
 *   POST /contador/empresas/:id/soporte/semanal
 *   PUT  /contador/empresas/:id/soporte/:doc/clasificacion   (compra o gasto de un DS suelto)
 *   GET  /contador/empresas/:id/soporte/:doc/pdf
 */
@Injectable({ providedIn: 'root' })
export class SoporteContadorService {
  private readonly http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/contador/empresas`;

  listar(
    idNegocio: number,
    periodo: string,
    rango: { desde: string; hasta: string } | null = null,
  ): Observable<ListaSoporte> {
    let params = new HttpParams().set('periodo', periodo);
    // Un rango de días a mano manda sobre el mes (2026-12-09).
    if (rango) params = params.set('desde', rango.desde).set('hasta', rango.hasta);
    return this.http
      .get<ApiResponse<ListaSoporte>>(`${this.API}/${idNegocio}/soporte`, { params })
      .pipe(map((r) => r.data as ListaSoporte));
  }

  lineas(idNegocio: number, idDocumento: string): Observable<LineasSoporte> {
    return this.http
      .get<
        ApiResponse<LineasSoporte>
      >(`${this.API}/${idNegocio}/soporte/${encodeURIComponent(idDocumento)}/lineas`)
      .pipe(map((r) => r.data as LineasSoporte));
  }

  terceros(idNegocio: number, q = ''): Observable<TerceroFiscal[]> {
    let params = new HttpParams();
    if (q.trim()) params = params.set('q', q.trim().slice(0, 80));
    return this.http
      .get<ApiResponse<TerceroFiscal[]>>(`${this.API}/${idNegocio}/terceros`, { params })
      .pipe(map((r) => r.data ?? []));
  }

  crearTercero(
    idNegocio: number,
    datos: TerceroPeticion,
    llave: string,
  ): Observable<TerceroFiscal> {
    return this.escribir('POST', `${this.API}/${idNegocio}/terceros`, datos, llave);
  }

  actualizarTercero(
    idNegocio: number,
    idTercero: number,
    datos: TerceroPeticion,
    llave: string,
  ): Observable<TerceroFiscal> {
    return this.escribir('PUT', `${this.API}/${idNegocio}/terceros/${idTercero}`, datos, llave);
  }

  emitirSuelto(
    idNegocio: number,
    datos: SoporteSueltoPeticion,
    llave: string,
  ): Observable<ResumenSoporte> {
    return this.escribir('POST', `${this.API}/${idNegocio}/soporte`, datos, llave);
  }

  emitirDesdeCompra(
    idNegocio: number,
    vertical: VerticalCompra,
    idCompra: number,
    datos: SoporteCompraPeticion,
    llave: string,
  ): Observable<ResumenSoporte> {
    return this.escribir(
      'POST',
      `${this.API}/${idNegocio}/compras/${vertical}/${idCompra}/soporte`,
      datos,
      llave,
    );
  }

  dsDeCompras(
    idNegocio: number,
    vertical: VerticalCompra,
    ids: number[],
  ): Observable<SoporteDeCompras> {
    const params = new HttpParams().set('ids', ids.slice(0, 200).join(','));
    return this.http
      .get<
        ApiResponse<SoporteDeCompras>
      >(`${this.API}/${idNegocio}/compras/${vertical}/soporte`, { params })
      .pipe(map((r) => r.data ?? { habilitado: false, documentos: {} }));
  }

  /** DS de un gasto de caja o de EscalApp (el tercero se elige en el diálogo). */
  emitirDesdeGasto(
    idNegocio: number,
    origen: OrigenGastoSoporte,
    idGasto: number,
    datos: SoporteCompraPeticion,
    llave: string,
  ): Observable<ResumenSoporte> {
    return this.escribir(
      'POST',
      `${this.API}/${idNegocio}/gastos/${origen}/${idGasto}/soporte`,
      datos,
      llave,
    );
  }

  /**
   * DS de un registro del libro propio del portal. El vendedor es el proveedor del registro (si
   * tiene); un gasto sin proveedor lleva el `id_tercero` que se elija.
   */
  emitirDesdeRegistro(
    idNegocio: number,
    idRegistro: number,
    datos: SoporteCompraPeticion,
    llave: string,
  ): Observable<ResumenSoporte> {
    return this.escribir(
      'POST',
      `${this.API}/${idNegocio}/registros/${idRegistro}/soporte`,
      datos,
      llave,
    );
  }

  dsDeGastos(
    idNegocio: number,
    origen: OrigenGastoSoporte,
    ids: number[],
  ): Observable<SoporteDeCompras> {
    const params = new HttpParams().set('ids', ids.slice(0, 200).join(','));
    return this.http
      .get<
        ApiResponse<SoporteDeCompras>
      >(`${this.API}/${idNegocio}/gastos/${origen}/soporte`, { params })
      .pipe(map((r) => r.data ?? { habilitado: false, documentos: {} }));
  }

  /** Operaciones elegibles de la semana de `semana` para un tercero (compras y gastos sin DS). */
  candidatosSemanales(
    idNegocio: number,
    idTercero: number,
    semana: string,
  ): Observable<CandidatosSemanales> {
    const params = new HttpParams().set('id_tercero', idTercero).set('semana', semana);
    return this.http
      .get<
        ApiResponse<CandidatosSemanales | CandidatosSemanales['items']>
      >(`${this.API}/${idNegocio}/soporte/semanal/candidatos`, { params })
      .pipe(
        map((r) => {
          const d = r.data;
          if (Array.isArray(d)) return { items: d };
          return { ...(d ?? {}), items: d?.items ?? [] };
        }),
      );
  }

  emitirSemanal(
    idNegocio: number,
    datos: SoporteSemanalPeticion,
    llave: string,
  ): Observable<ResumenSoporte> {
    return this.escribir('POST', `${this.API}/${idNegocio}/soporte/semanal`, datos, llave);
  }

  notaAjuste(
    idNegocio: number,
    idDocumento: string,
    datos: NotaAjustePeticion,
    llave: string,
  ): Observable<ResumenSoporte> {
    return this.escribir(
      'POST',
      `${this.API}/${idNegocio}/soporte/${encodeURIComponent(idDocumento)}/nota-ajuste`,
      datos,
      llave,
    );
  }

  /** RECHAZADO/ERROR/CONTINGENCIA: se reenvía con el MISMO número. */
  reintentar(idNegocio: number, idDocumento: string, llave: string): Observable<ResumenSoporte> {
    return this.escribir(
      'POST',
      `${this.API}/${idNegocio}/soporte/${encodeURIComponent(idDocumento)}/reintentar`,
      {},
      llave,
    );
  }

  /** Cambia el vendedor de un DS RECHAZADO y lo reenvía con el mismo número. */
  corregirVendedor(
    idNegocio: number,
    idDocumento: string,
    datos: { id_tercero: number; confirmar_obligado_motivo?: string | null },
    llave: string,
  ): Observable<ResumenSoporte> {
    return this.escribir(
      'PUT',
      `${this.API}/${idNegocio}/soporte/${encodeURIComponent(idDocumento)}/vendedor`,
      datos,
      llave,
    );
  }

  /** Compra o gasto (y categoría) de un DS suelto ya emitido. No toca el documento electrónico. */
  clasificar(
    idNegocio: number,
    idDocumento: string,
    datos: { clase: ClaseSoporte; categoria: string | null },
  ): Observable<{ id_documento: string; clase: ClaseSoporte; categoria: string | null }> {
    return this.http
      .put<
        ApiResponse<{ id_documento: string; clase: ClaseSoporte; categoria: string | null }>
      >(`${this.API}/${idNegocio}/soporte/${encodeURIComponent(idDocumento)}/clasificacion`, datos)
      .pipe(map((r) => r.data!));
  }

  /** El PDF (representación gráfica) de un DS o una NAS. */
  pdf(idNegocio: number, idDocumento: string): Observable<Blob> {
    return this.http.get(
      `${this.API}/${idNegocio}/soporte/${encodeURIComponent(idDocumento)}/pdf`,
      { responseType: 'blob' },
    );
  }

  private escribir<T>(
    metodo: 'POST' | 'PUT',
    url: string,
    cuerpo: unknown,
    llave: string,
  ): Observable<T> {
    const headers = new HttpHeaders({ 'Idempotency-Key': llave });
    const peticion =
      metodo === 'PUT'
        ? this.http.put<ApiResponse<T>>(url, cuerpo, { headers })
        : this.http.post<ApiResponse<T>>(url, cuerpo, { headers });
    return peticion.pipe(map((r) => r.data as T));
  }
}
