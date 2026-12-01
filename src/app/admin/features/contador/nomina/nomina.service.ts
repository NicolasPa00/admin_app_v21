import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ApiResponse } from '../../../../auth/models/auth.models';
import { guardarArchivo } from '../../../data-access/contador.service';
import {
  AjustePeticion,
  DetalleLiquidacion,
  Empleado,
  EmpleadoPeticion,
  EstadoNomina,
  LiquidacionPeticion,
  Periodo,
  PeriodoNomina,
  ResumenNomina,
  Totales,
} from './nomina.models';

/**
 * Nómina electrónica del Portal del contador (ADR-034 Enmienda 1, diseño §5).
 *
 * Toda escritura lleva `Idempotency-Key`: cada diálogo crea UNA llave al abrirse (`nuevaLlave`
 * de emision.service) y la reutiliza en sus reintentos, así un doble clic no transmite dos veces.
 *
 *   GET  /contador/empresas/:id/nomina/estado
 *   GET  /contador/empresas/:id/nomina/empleados?estado=A|I|TODOS
 *   POST /contador/empresas/:id/nomina/empleados          · PUT .../empleados/:e · POST .../empleados/:e/retirar
 *   GET  /contador/empresas/:id/nomina/periodos/:anio/:mes · POST .../periodos
 *   GET|PUT .../periodos/:p/liquidaciones/:e
 *   POST .../periodos/:p/transmitir
 *   POST .../liquidaciones/:l/ajuste
 *   GET  .../documentos/:doc/(pdf|xml)
 */
@Injectable({ providedIn: 'root' })
export class NominaContadorService {
  private readonly http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/contador/empresas`;

  private base(idNegocio: number): string {
    return `${this.API}/${idNegocio}/nomina`;
  }

  estado(idNegocio: number): Observable<EstadoNomina> {
    return this.http
      .get<ApiResponse<EstadoNomina>>(`${this.base(idNegocio)}/estado`)
      .pipe(map((r) => r.data as EstadoNomina));
  }

  empleados(idNegocio: number, estado: 'A' | 'I' | 'TODOS' = 'A'): Observable<Empleado[]> {
    const params = new HttpParams().set('estado', estado);
    return this.http
      .get<
        ApiResponse<{ habilitada: boolean; empleados: Empleado[] }>
      >(`${this.base(idNegocio)}/empleados`, { params })
      .pipe(map((r) => r.data?.empleados ?? []));
  }

  crearEmpleado(idNegocio: number, datos: EmpleadoPeticion, llave: string): Observable<Empleado> {
    return this.escribir('POST', `${this.base(idNegocio)}/empleados`, datos, llave);
  }

  editarEmpleado(
    idNegocio: number,
    idEmpleado: number,
    datos: EmpleadoPeticion,
    llave: string,
  ): Observable<Empleado> {
    return this.escribir('PUT', `${this.base(idNegocio)}/empleados/${idEmpleado}`, datos, llave);
  }

  retirarEmpleado(
    idNegocio: number,
    idEmpleado: number,
    datos: { fecha_retiro: string; motivo: string },
    llave: string,
  ): Observable<Empleado> {
    return this.escribir(
      'POST',
      `${this.base(idNegocio)}/empleados/${idEmpleado}/retirar`,
      datos,
      llave,
    );
  }

  periodo(idNegocio: number, anio: number, mes: number): Observable<PeriodoNomina> {
    return this.http
      .get<ApiResponse<PeriodoNomina>>(`${this.base(idNegocio)}/periodos/${anio}/${mes}`)
      .pipe(map((r) => r.data as PeriodoNomina));
  }

  crearPeriodo(
    idNegocio: number,
    datos: { anio: number; mes: number; fecha_pago: string },
    llave: string,
  ): Observable<Periodo> {
    return this.escribir('POST', `${this.base(idNegocio)}/periodos`, datos, llave);
  }

  liquidacion(
    idNegocio: number,
    idPeriodo: number,
    idEmpleado: number,
  ): Observable<DetalleLiquidacion> {
    return this.http
      .get<
        ApiResponse<DetalleLiquidacion>
      >(`${this.base(idNegocio)}/periodos/${idPeriodo}/liquidaciones/${idEmpleado}`)
      .pipe(map((r) => r.data as DetalleLiquidacion));
  }

  guardarLiquidacion(
    idNegocio: number,
    idPeriodo: number,
    idEmpleado: number,
    datos: LiquidacionPeticion,
    llave: string,
  ): Observable<{ totales: Totales; reenviado?: boolean }> {
    return this.escribir(
      'PUT',
      `${this.base(idNegocio)}/periodos/${idPeriodo}/liquidaciones/${idEmpleado}`,
      datos,
      llave,
    );
  }

  transmitir(
    idNegocio: number,
    idPeriodo: number,
    llave: string,
  ): Observable<{ documentos: ResumenNomina[]; transmitidas: number }> {
    return this.escribir(
      'POST',
      `${this.base(idNegocio)}/periodos/${idPeriodo}/transmitir`,
      {},
      llave,
    );
  }

  ajustar(
    idNegocio: number,
    idLiquidacion: number,
    datos: AjustePeticion,
    llave: string,
  ): Observable<ResumenNomina> {
    return this.escribir(
      'POST',
      `${this.base(idNegocio)}/liquidaciones/${idLiquidacion}/ajuste`,
      datos,
      llave,
    );
  }

  /** Descarga el PDF o el XML de un documento de nómina y lo guarda en el equipo. */
  descargar(
    idNegocio: number,
    idDocumento: string,
    tipo: 'pdf' | 'xml',
    nombre: string,
  ): Observable<void> {
    return this.http
      .get(`${this.base(idNegocio)}/documentos/${encodeURIComponent(idDocumento)}/${tipo}`, {
        responseType: 'blob',
      })
      .pipe(map((blob) => guardarArchivo({ blob, nombre: `${nombre}.${tipo}` })));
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
