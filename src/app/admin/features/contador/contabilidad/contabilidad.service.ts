import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ApiResponse } from '../../../../auth/models/auth.models';
import { nombreDeDisposicion } from '../../../data-access/contador.service';
import { ArchivoDescargado } from '../../../models/contador.models';
import {
  ArchivoPuc,
  ArchivoSaldos,
  NombrePlantilla,
  ResultadoImportarTerceros,
  ResultadoSaldos,
  VistaPreviaSaldos,
  VistaPreviaTerceros,
  Auxiliar,
  BalancePrueba,
  CentroCosto,
  CentroCostoPeticion,
  Comprobante,
  ComprobantePeticion,
  Cuenta,
  CuentaPeticion,
  EstadoActivo,
  FiltrosComprobantes,
  LibroDiario,
  ListaComprobantes,
  RangoFechas,
  ResultadoEliminarCuenta,
  ResultadoImportar,
  ResultadoSembrar,
  TerceroContable,
  TerceroContablePeticion,
  TipoComprobante,
  VistaPreviaPuc,
} from './contabilidad.models';

/**
 * Contabilidad nativa · C0 y C1 (ADR-036) desde el Portal del contador.
 * Base: `/admin/contador/empresas/:id_negocio/contabilidad`.
 *
 * Toda escritura lleva `Idempotency-Key` (la crea quien llama con `nuevaLlave()` y la reutiliza
 * en los reintentos de la MISMA acción; un 4xx la libera en el servidor). Las únicas que no la
 * llevan son las vistas previas de los importadores, que no escriben. No hay DELETE: borrar es `POST …/eliminar`.
 */
@Injectable({ providedIn: 'root' })
export class ContabilidadService {
  private readonly http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/contador/empresas`;

  // ── Plan de cuentas ──

  cuentas(
    idNegocio: number,
    filtros: { q?: string; estado?: EstadoActivo | null; soloMovimiento?: boolean } = {},
  ): Observable<Cuenta[]> {
    const params = this.params({
      q: filtros.q?.trim().slice(0, 80),
      estado: filtros.estado,
      solo_movimiento: filtros.soloMovimiento ? 'true' : null,
    });
    return this.leer<Cuenta[]>(`${this.base(idNegocio)}/cuentas`, params).pipe(map((d) => d ?? []));
  }

  crearCuenta(idNegocio: number, datos: CuentaPeticion, llave: string): Observable<Cuenta> {
    return this.escribir('POST', `${this.base(idNegocio)}/cuentas`, datos, llave);
  }

  actualizarCuenta(
    idNegocio: number,
    idCuenta: number,
    datos: CuentaPeticion,
    llave: string,
  ): Observable<Cuenta> {
    return this.escribir('PUT', `${this.base(idNegocio)}/cuentas/${idCuenta}`, datos, llave);
  }

  eliminarCuenta(
    idNegocio: number,
    idCuenta: number,
    llave: string,
  ): Observable<ResultadoEliminarCuenta> {
    return this.escribir('POST', `${this.base(idNegocio)}/cuentas/${idCuenta}/eliminar`, {}, llave);
  }

  sembrarPuc(idNegocio: number, llave: string): Observable<ResultadoSembrar> {
    return this.escribir('POST', `${this.base(idNegocio)}/cuentas/sembrar`, {}, llave);
  }

  /** No escribe: sin Idempotency-Key. */
  vistaPreviaPuc(idNegocio: number, archivo: ArchivoPuc): Observable<VistaPreviaPuc> {
    return this.http
      .post<
        ApiResponse<VistaPreviaPuc>
      >(`${this.base(idNegocio)}/cuentas/importar/vista-previa`, archivo)
      .pipe(map((r) => r.data as VistaPreviaPuc));
  }

  importarPuc(
    idNegocio: number,
    archivo: ArchivoPuc,
    llave: string,
  ): Observable<ResultadoImportar> {
    return this.escribir('POST', `${this.base(idNegocio)}/cuentas/importar`, archivo, llave);
  }

  // ── C1: llegar desde otro programa ──

  /** Plantilla .xlsx de un importador (con fila de ejemplo y hoja de instrucciones). */
  plantilla(idNegocio: number, nombre: NombrePlantilla): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/plantillas/${nombre}`,
      new HttpParams(),
      `plantilla-${nombre}`,
    );
  }

  /** No escribe: sin Idempotency-Key. */
  vistaPreviaTerceros(idNegocio: number, archivo: ArchivoPuc): Observable<VistaPreviaTerceros> {
    return this.previa<VistaPreviaTerceros>(
      `${this.base(idNegocio)}/terceros/importar/vista-previa`,
      archivo,
    );
  }

  importarTerceros(
    idNegocio: number,
    archivo: ArchivoPuc,
    llave: string,
  ): Observable<ResultadoImportarTerceros> {
    return this.escribir('POST', `${this.base(idNegocio)}/terceros/importar`, archivo, llave);
  }

  /** No escribe: sin Idempotency-Key. */
  vistaPreviaSaldos(idNegocio: number, archivo: ArchivoSaldos): Observable<VistaPreviaSaldos> {
    return this.previa<VistaPreviaSaldos>(
      `${this.base(idNegocio)}/saldos-iniciales/vista-previa`,
      archivo,
    );
  }

  /** Crea el comprobante AP en BORRADOR; devuelve su id para abrirlo. */
  aplicarSaldos(
    idNegocio: number,
    archivo: ArchivoSaldos,
    llave: string,
  ): Observable<ResultadoSaldos> {
    return this.escribir('POST', `${this.base(idNegocio)}/saldos-iniciales`, archivo, llave);
  }

  // ── Terceros y centros de costo ──

  terceros(idNegocio: number, q = ''): Observable<TerceroContable[]> {
    return this.leer<TerceroContable[]>(
      `${this.base(idNegocio)}/terceros`,
      this.params({ q: q.trim().slice(0, 80) }),
    ).pipe(map((d) => d ?? []));
  }

  crearTercero(
    idNegocio: number,
    datos: TerceroContablePeticion,
    llave: string,
  ): Observable<TerceroContable> {
    return this.escribir('POST', `${this.base(idNegocio)}/terceros`, datos, llave);
  }

  actualizarTercero(
    idNegocio: number,
    idTercero: number,
    datos: TerceroContablePeticion,
    llave: string,
  ): Observable<TerceroContable> {
    return this.escribir('PUT', `${this.base(idNegocio)}/terceros/${idTercero}`, datos, llave);
  }

  centros(idNegocio: number): Observable<CentroCosto[]> {
    return this.leer<CentroCosto[]>(`${this.base(idNegocio)}/centros-costo`).pipe(
      map((d) => d ?? []),
    );
  }

  crearCentro(
    idNegocio: number,
    datos: CentroCostoPeticion,
    llave: string,
  ): Observable<CentroCosto> {
    return this.escribir('POST', `${this.base(idNegocio)}/centros-costo`, datos, llave);
  }

  actualizarCentro(
    idNegocio: number,
    idCentro: number,
    datos: CentroCostoPeticion,
    llave: string,
  ): Observable<CentroCosto> {
    return this.escribir('PUT', `${this.base(idNegocio)}/centros-costo/${idCentro}`, datos, llave);
  }

  tipos(idNegocio: number): Observable<TipoComprobante[]> {
    return this.leer<TipoComprobante[]>(`${this.base(idNegocio)}/tipos-comprobante`).pipe(
      map((d) => d ?? []),
    );
  }

  // ── Comprobantes ──

  comprobantes(
    idNegocio: number,
    filtros: FiltrosComprobantes = {},
  ): Observable<ListaComprobantes> {
    return this.leer<ListaComprobantes>(
      `${this.base(idNegocio)}/comprobantes`,
      this.params({ ...filtros }),
    );
  }

  comprobante(idNegocio: number, idComprobante: number): Observable<Comprobante> {
    return this.leer<Comprobante>(`${this.base(idNegocio)}/comprobantes/${idComprobante}`);
  }

  crearComprobante(
    idNegocio: number,
    datos: ComprobantePeticion,
    llave: string,
  ): Observable<Comprobante> {
    return this.escribir('POST', `${this.base(idNegocio)}/comprobantes`, datos, llave);
  }

  editarComprobante(
    idNegocio: number,
    idComprobante: number,
    datos: ComprobantePeticion,
    llave: string,
  ): Observable<Comprobante> {
    return this.escribir(
      'PUT',
      `${this.base(idNegocio)}/comprobantes/${idComprobante}`,
      datos,
      llave,
    );
  }

  contabilizar(idNegocio: number, idComprobante: number, llave: string): Observable<Comprobante> {
    return this.escribir(
      'POST',
      `${this.base(idNegocio)}/comprobantes/${idComprobante}/contabilizar`,
      {},
      llave,
    );
  }

  anular(
    idNegocio: number,
    idComprobante: number,
    motivo: string,
    llave: string,
  ): Observable<Comprobante> {
    return this.escribir(
      'POST',
      `${this.base(idNegocio)}/comprobantes/${idComprobante}/anular`,
      { motivo },
      llave,
    );
  }

  eliminarComprobante(
    idNegocio: number,
    idComprobante: number,
    llave: string,
  ): Observable<{ id_comprobante: number; eliminado: boolean }> {
    return this.escribir(
      'POST',
      `${this.base(idNegocio)}/comprobantes/${idComprobante}/eliminar`,
      {},
      llave,
    );
  }

  // ── Reportes ──

  balance(
    idNegocio: number,
    rango: RangoFechas,
    nivel: number,
    incluirCeros = false,
  ): Observable<BalancePrueba> {
    return this.leer<BalancePrueba>(
      `${this.base(idNegocio)}/balance-prueba`,
      this.params({ ...rango, nivel, incluir_ceros: incluirCeros ? 'true' : null }),
    );
  }

  balanceXlsx(
    idNegocio: number,
    rango: RangoFechas,
    nivel: number,
    incluirCeros = false,
  ): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/balance-prueba.xlsx`,
      this.params({ ...rango, nivel, incluir_ceros: incluirCeros ? 'true' : null }),
      `balance-de-prueba-${rango.desde}-a-${rango.hasta}.xlsx`,
    );
  }

  libroDiario(
    idNegocio: number,
    rango: RangoFechas,
    pagina = 1,
    porPagina = 100,
  ): Observable<LibroDiario> {
    return this.leer<LibroDiario>(
      `${this.base(idNegocio)}/libro-diario`,
      this.params({ ...rango, pagina, por_pagina: porPagina }),
    );
  }

  libroDiarioXlsx(idNegocio: number, rango: RangoFechas): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/libro-diario.xlsx`,
      this.params({ ...rango }),
      `libro-diario-${rango.desde}-a-${rango.hasta}.xlsx`,
    );
  }

  auxiliar(
    idNegocio: number,
    rango: RangoFechas,
    filtro: { id_cuenta?: number | null; id_tercero?: number | null },
  ): Observable<Auxiliar> {
    return this.leer<Auxiliar>(
      `${this.base(idNegocio)}/auxiliar`,
      this.params({ ...rango, ...filtro }),
    );
  }

  auxiliarXlsx(
    idNegocio: number,
    rango: RangoFechas,
    filtro: { id_cuenta?: number | null; id_tercero?: number | null },
  ): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/auxiliar.xlsx`,
      this.params({ ...rango, ...filtro }),
      `auxiliar-${rango.desde}-a-${rango.hasta}.xlsx`,
    );
  }

  // ── Privados ──

  private base(idNegocio: number): string {
    return `${this.API}/${idNegocio}/contabilidad`;
  }

  private previa<T>(url: string, cuerpo: unknown): Observable<T> {
    return this.http.post<ApiResponse<T>>(url, cuerpo).pipe(map((r) => r.data as T));
  }

  private leer<T>(url: string, params?: HttpParams): Observable<T> {
    return this.http.get<ApiResponse<T>>(url, { params }).pipe(map((r) => r.data as T));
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

  private archivo(
    url: string,
    params: HttpParams,
    nombrePorDefecto: string,
  ): Observable<ArchivoDescargado> {
    return this.http.get(url, { params, responseType: 'blob', observe: 'response' }).pipe(
      map((res: HttpResponse<Blob>) => ({
        blob: res.body ?? new Blob([]),
        nombre: nombreDeDisposicion(res.headers.get('Content-Disposition')) ?? nombrePorDefecto,
      })),
    );
  }

  /** Solo los valores con contenido: un filtro vacío no viaja (el validador lo rechazaría). */
  private params(valores: Record<string, unknown>): HttpParams {
    let p = new HttpParams();
    for (const [clave, valor] of Object.entries(valores)) {
      if (valor === null || valor === undefined || valor === '') continue;
      p = p.set(clave, String(valor));
    }
    return p;
  }
}
