import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ApiResponse } from '../../../../auth/models/auth.models';
import {
  AlertaContador,
  CompradorEncontrado,
  CompradorFe,
  ErrorEmision,
  EstadoEmision,
  FacturaManualPeticion,
  LineasDocumento,
  NotaCreditoPeticion,
  NotaDebitoPeticion,
  ResumenEmision,
  ResumenFacturaManual,
} from './emision.models';

/**
 * Emisión desde el Portal del contador (ADR-034 Enmienda 1).
 *
 * Toda escritura lleva `Idempotency-Key` (el servidor responde 400 sin ella): cada diálogo crea
 * UNA llave al abrirse (`nuevaLlave()`) y la reutiliza en sus reintentos, así un doble clic o una
 * señal que se corta no crean dos documentos. La misma llave con otros datos da 422
 * `IDEMPOTENCIA_OTRO_CUERPO`: si la persona cambia el formulario después de un error, el diálogo
 * sigue con la misma llave, porque un intento fallido (4xx) la libera en el servidor.
 *
 *   GET  /contador/empresas/:id/emision/estado
 *   GET  /contador/empresas/:id/alertas
 *   GET  /contador/empresas/:id/documentos/:doc/lineas
 *   GET  /contador/empresas/:id/comprador?tipo_documento&numero_documento
 *   POST /contador/empresas/:id/facturas
 *   POST /contador/empresas/:id/documentos/:doc/(nota-credito|nota-debito|reintentar|reenviar-correo|anular|descartar)
 *   PUT  /contador/empresas/:id/documentos/:doc/comprador
 */
@Injectable({ providedIn: 'root' })
export class EmisionContadorService {
  private readonly http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/contador/empresas`;

  estado(idNegocio: number): Observable<EstadoEmision> {
    return this.http
      .get<ApiResponse<EstadoEmision>>(`${this.API}/${idNegocio}/emision/estado`)
      .pipe(map((r) => r.data as EstadoEmision));
  }

  alertas(idNegocio: number): Observable<AlertaContador[]> {
    return this.http
      .get<ApiResponse<AlertaContador[]>>(`${this.API}/${idNegocio}/alertas`)
      .pipe(map((r) => r.data ?? []));
  }

  lineas(idNegocio: number, idDocumento: string): Observable<LineasDocumento> {
    return this.http
      .get<ApiResponse<LineasDocumento>>(`${this.doc(idNegocio, idDocumento)}/lineas`)
      .pipe(map((r) => r.data as LineasDocumento));
  }

  buscarComprador(
    idNegocio: number,
    tipoDocumento: string,
    numeroDocumento: string,
  ): Observable<CompradorEncontrado> {
    const params = new HttpParams()
      .set('tipo_documento', tipoDocumento)
      .set('numero_documento', numeroDocumento.trim());
    return this.http
      .get<ApiResponse<CompradorEncontrado>>(`${this.API}/${idNegocio}/comprador`, { params })
      .pipe(map((r) => r.data ?? { encontrado: false }));
  }

  crearFactura(
    idNegocio: number,
    datos: FacturaManualPeticion,
    llave: string,
  ): Observable<ResumenFacturaManual> {
    return this.escribir<ResumenFacturaManual>(
      'POST',
      `${this.API}/${idNegocio}/facturas`,
      datos,
      llave,
    );
  }

  notaCredito(
    idNegocio: number,
    idDocumento: string,
    datos: NotaCreditoPeticion,
    llave: string,
  ): Observable<ResumenEmision> {
    return this.escribir('POST', `${this.doc(idNegocio, idDocumento)}/nota-credito`, datos, llave);
  }

  notaDebito(
    idNegocio: number,
    idDocumento: string,
    datos: NotaDebitoPeticion,
    llave: string,
  ): Observable<ResumenEmision> {
    return this.escribir('POST', `${this.doc(idNegocio, idDocumento)}/nota-debito`, datos, llave);
  }

  reintentar(idNegocio: number, idDocumento: string, llave: string): Observable<ResumenEmision> {
    return this.escribir('POST', `${this.doc(idNegocio, idDocumento)}/reintentar`, {}, llave);
  }

  corregirComprador(
    idNegocio: number,
    idDocumento: string,
    comprador: CompradorFe,
    llave: string,
  ): Observable<ResumenEmision> {
    return this.escribir('PUT', `${this.doc(idNegocio, idDocumento)}/comprador`, comprador, llave);
  }

  reenviarCorreo(
    idNegocio: number,
    idDocumento: string,
    datos: { correo?: string | null; confirmar_otro_correo?: boolean },
    llave: string,
  ): Observable<{ enviado: boolean; email: string; numero: string | null }> {
    return this.escribir(
      'POST',
      `${this.doc(idNegocio, idDocumento)}/reenviar-correo`,
      datos,
      llave,
    );
  }

  anular(
    idNegocio: number,
    idDocumento: string,
    motivo: string,
    llave: string,
  ): Observable<{ documento: ResumenEmision; nota: ResumenEmision | null }> {
    return this.escribir('POST', `${this.doc(idNegocio, idDocumento)}/anular`, { motivo }, llave);
  }

  /**
   * Descarta un documento que nunca llegó a la DIAN (un cobro de $0 en error): pasa a ANULADO y sale
   * de «Error». No se borra. Responde `{ id_documento, estado: 'ANULADO' }`.
   */
  descartar(
    idNegocio: number,
    idDocumento: string,
    llave: string,
  ): Observable<{ id_documento: string; estado: string }> {
    return this.escribir('POST', `${this.doc(idNegocio, idDocumento)}/descartar`, {}, llave);
  }

  // ── Privados ───────────────────────────────────────────────

  private doc(idNegocio: number, idDocumento: string): string {
    return `${this.API}/${idNegocio}/documentos/${encodeURIComponent(idDocumento)}`;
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

/** Una llave nueva por diálogo abierto. `crypto.randomUUID` existe en todo navegador moderno. */
export function nuevaLlave(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return `portal-${c.randomUUID()}`;
  return `portal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** El error tipado del servidor, en una forma que los diálogos pueden leer. */
export function errorDeEmision(err: unknown, porDefecto: string): ErrorEmision {
  if (err instanceof HttpErrorResponse) {
    const cuerpo = err.error as {
      message?: string;
      code?: string;
      data?: ErrorEmision['data'];
      errors?: { msg?: string }[] | null;
    } | null;
    if (cuerpo && typeof cuerpo === 'object') {
      // Un 400 de validación trae el motivo real en `errors[0].msg`; `message` solo dice «Datos
      // inválidos», que no le dice a nadie qué corregir.
      const primero = Array.isArray(cuerpo.errors) ? cuerpo.errors[0]?.msg : undefined;
      let message = primero || cuerpo.message || porDefecto;
      if (cuerpo.code === 'CONTADOR_SIN_ACCESO') {
        message = 'Ya no tienes acceso a esta empresa. Pídele al dueño que te vuelva a dar acceso.';
      } else if (cuerpo.code === 'CONTADOR_EMISION_SOPORTE') {
        message =
          'El soporte de EscalApp no emite documentos a nombre de un negocio sin impersonar.';
      } else if (cuerpo.code === 'IDEMPOTENCIA_EN_PROCESO') {
        message = 'Se está procesando. Espera unos segundos y vuelve a intentar.';
      }
      return { code: cuerpo.code ?? null, message, data: cuerpo.data ?? null };
    }
    if (err.status === 0) {
      return {
        code: null,
        message: 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.',
      };
    }
  }
  return { code: null, message: porDefecto };
}
