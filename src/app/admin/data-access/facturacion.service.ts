import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../auth/models/auth.models';
import {
  CatalogosFiscales,
  DatosFiscalesRespuesta,
  Declaracion,
  EstadoFe,
  FeConfiguracion,
  FeCredencialesPropio,
  FeCertificadoInfo,
  FeContrasenaCertificado,
  FeRango,
  FeRegistroRango,
  FeVista,
  FichaFiscal,
} from '../models/facturacion.models';

/**
 * FacturacionService — los datos fiscales del negocio (FE-1).
 *
 * Endpoints (admin_ws), **sin** `requireSuperAdmin`: es la pantalla del dueño del negocio.
 *
 *   GET  /admin/facturacion/catalogos
 *   GET  /admin/negocios/:id_negocio/datos-fiscales
 *   PUT  /admin/negocios/:id_negocio/datos-fiscales
 *   PUT  /admin/negocios/:id_negocio/datos-fiscales/declaracion
 *
 * El parámetro se llama `id_negocio` y no `id` a propósito: es el nombre que reconoce
 * `exigirPertenenciaNegocio` en el backend, así que la ruta queda cubierta por la comprobación
 * multi-inquilino. Mandar el id de otro negocio no da acceso a nada — el controlador vuelve a
 * comprobar la pertenencia a mano.
 *
 * ## Dos respuestas que esta pantalla trata como información, no como avería
 *
 * · **400 `DV_INVALIDO`** — el dígito de verificación no corresponde al NIT. El mensaje del
 *   backend ya dice cuál debería ser, así que se enseña tal cual.
 * · **409 `REGISTRO_REQUERIDO`** — se intentó activar la facturación de un negocio que no está
 *   registrado. No es un fallo: es la regla, y el backend la aplica también en la base.
 */
@Injectable({ providedIn: 'root' })
export class FacturacionService {
  private readonly http = inject(HttpClient);
  private readonly API = environment.apiUrl;

  getCatalogos(): Observable<CatalogosFiscales> {
    return this.http
      .get<ApiResponse<CatalogosFiscales>>(`${this.API}/facturacion/catalogos`)
      .pipe(map((res) => res.data ?? { departamentos: [], impuestos: [] }));
  }

  getDatosFiscales(idNegocio: number): Observable<DatosFiscalesRespuesta> {
    return this.http
      .get<ApiResponse<DatosFiscalesRespuesta>>(`${this.API}/negocios/${idNegocio}/datos-fiscales`)
      .pipe(map((res) => res.data as DatosFiscalesRespuesta));
  }

  /**
   * Guarda datos. Acepta un subconjunto: la ficha se llena en varias tandas, y esa es la razón
   * de que se le pueda pedir a un cliente sin encerrarlo en un formulario de una sentada.
   */
  guardar(idNegocio: number, campos: Partial<FichaFiscal>): Observable<DatosFiscalesRespuesta> {
    return this.http
      .put<
        ApiResponse<DatosFiscalesRespuesta>
      >(`${this.API}/negocios/${idNegocio}/datos-fiscales`, campos)
      .pipe(map((res) => res.data as DatosFiscalesRespuesta));
  }

  /**
   * Registra lo que el cliente **declara**. Va por su propio endpoint porque no es lo mismo
   * corregir una dirección que declarar la situación legal del negocio: esto queda firmado con
   * quién y cuándo, y es lo único que respalda a EscalApp si la declaración no es cierta.
   */
  declarar(idNegocio: number, declaracion: Declaracion): Observable<DatosFiscalesRespuesta> {
    return this.http
      .put<
        ApiResponse<DatosFiscalesRespuesta>
      >(`${this.API}/negocios/${idNegocio}/datos-fiscales/declaracion`, declaracion)
      .pipe(map((res) => res.data as DatosFiscalesRespuesta));
  }

  // ── Emisión (FE-2) — solo super admin; el backend responde 403 a cualquier otro ──
  //
  //   GET    /admin/negocios/:id_negocio/facturacion-electronica
  //   PUT    …                                  certificado y software, ambiente, impuestos por defecto
  //   GET    …/certificado                      ficha del certificado (sin la clave)
  //   POST   …/certificado/contrasena           la clave, con huella en la auditoría
  //   POST   …/rangos/sincronizar               solo producción: los rangos que autorizó la DIAN
  //   POST   …/rangos/registrar                 el rango que autorizó la DIAN, a mano
  //   PUT    …/rangos/:id_resolucion/usar
  //   PATCH  …/estado
  //
  // Las credenciales solo viajan de aquí hacia el servidor: ninguna respuesta las devuelve.

  private fe(idNegocio: number): string {
    return `${this.API}/negocios/${idNegocio}/facturacion-electronica`;
  }

  getEmision(idNegocio: number): Observable<FeVista> {
    return this.http
      .get<ApiResponse<FeVista>>(this.fe(idNegocio))
      .pipe(map((r) => r.data as FeVista));
  }

  guardarEmision(
    idNegocio: number,
    campos: Omit<Partial<FeConfiguracion>, 'software_pos'> & {
      credenciales?: FeCredencialesPropio;
      /** Software del tiquete POS; el PIN vacío = el mismo de la factura. null lo quita. */
      software_pos?: { software_id: string; pin?: string } | null;
    },
  ): Observable<FeVista> {
    return this.http
      .put<ApiResponse<FeVista>>(this.fe(idNegocio), campos)
      .pipe(map((r) => r.data as FeVista));
  }

  /** El logo con el que salen las facturas del negocio (PNG o JPG, hasta 1 MB). */
  subirLogoFactura(idNegocio: number, archivo: File): Observable<FeVista> {
    const datos = new FormData();
    datos.append('logo', archivo);
    return this.http
      .post<ApiResponse<FeVista>>(`${this.fe(idNegocio)}/logo`, datos)
      .pipe(map((r) => r.data as FeVista));
  }

  /** Quita el logo de la factura: vuelve a usarse el de la marca del negocio. */
  quitarLogoFactura(idNegocio: number): Observable<FeVista> {
    return this.http
      .delete<ApiResponse<FeVista>>(`${this.fe(idNegocio)}/logo`)
      .pipe(map((r) => r.data as FeVista));
  }

  /** La ficha del certificado guardado (titular, certificadora, vigencia…), sin la clave. */
  getCertificado(idNegocio: number): Observable<FeCertificadoInfo> {
    return this.http
      .get<ApiResponse<FeCertificadoInfo>>(`${this.fe(idNegocio)}/certificado`)
      .pipe(map((r) => r.data as FeCertificadoInfo));
  }

  /**
   * La clave del certificado. Solo se pide cuando el super admin pulsa el ojo: el servidor deja la
   * huella en la auditoría antes de contestar. No se guarda en ningún servicio ni caché.
   */
  verContrasenaCertificado(idNegocio: number): Observable<FeContrasenaCertificado> {
    return this.http
      .post<
        ApiResponse<FeContrasenaCertificado>
      >(`${this.fe(idNegocio)}/certificado/contrasena`, {})
      .pipe(map((r) => r.data as FeContrasenaCertificado));
  }

  sincronizarRangos(idNegocio: number): Observable<FeRango[]> {
    return this.http
      .post<ApiResponse<{ rangos: FeRango[] }>>(`${this.fe(idNegocio)}/rangos/sincronizar`, {})
      .pipe(map((r) => r.data?.rangos ?? []));
  }

  /** Registra el rango que autorizó la DIAN (o el de notas crédito). */
  registrarRango(idNegocio: number, rango: FeRegistroRango): Observable<FeRango[]> {
    return this.http
      .post<ApiResponse<{ rangos: FeRango[] }>>(`${this.fe(idNegocio)}/rangos/registrar`, rango)
      .pipe(map((r) => r.data?.rangos ?? []));
  }

  usarRango(idNegocio: number, idResolucion: string): Observable<FeRango[]> {
    return this.http
      .put<
        ApiResponse<{ rangos: FeRango[] }>
      >(`${this.fe(idNegocio)}/rangos/${idResolucion}/usar`, {})
      .pipe(map((r) => r.data?.rangos ?? []));
  }

  cambiarEstadoEmision(idNegocio: number, estado: EstadoFe): Observable<FeVista> {
    return this.http
      .patch<ApiResponse<FeVista>>(`${this.fe(idNegocio)}/estado`, { estado })
      .pipe(map((r) => r.data as FeVista));
  }
}
