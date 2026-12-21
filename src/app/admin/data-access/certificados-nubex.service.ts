import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../auth/models/auth.models';

/** Tipos de certificado que emite Nubex (Camerfirma). */
export type TipoCertificado = 'persona_natural' | 'persona_juridica' | 'representacion_legal';

/** Una solicitud de certificado a Nubex, como la devuelve el backend (nunca trae el .p12). */
export interface SolicitudCertificado {
  id_solicitud: number;
  referencia: string;
  operacion: 'emision' | 'renovacion' | 'revocatoria';
  id_solicitud_padre: number | null;
  tipo: TipoCertificado;
  vigencia_meses: 12 | 24;
  es_prueba: boolean;
  /** enviando · sin_confirmar · fallida (nuestros) y los de Nubex. */
  estado: string;
  titular_nombre: string | null;
  titular_documento: string | null;
  empresa_nit: string | null;
  empresa_nombre: string | null;
  revision_camara: boolean;
  reemplazo_pendiente: boolean;
  mensaje_error: string | null;
  certificado_desde: string | null;
  certificado_hasta: string | null;
  instalado_en: string | null;
  creado_en: string;
  abierta: boolean;
  certificado_listo: boolean;
  puede_instalar: boolean;
  puede_renovar: boolean;
}

export interface ListadoCertificados {
  solicitudes: SolicitudCertificado[];
  /** Hay NUBEX_API_KEY y NUBEX_HOUSE_CODE en el servidor. */
  configurado: boolean;
  /** NUBEX_SOLO_PRUEBAS: todo sale con is_test=true. */
  solo_pruebas: boolean;
}

/** Un documento que Nubex pide corregir. */
export interface ReemplazoCertificado {
  id: string;
  document: 'camara_comercio' | 'rut' | 'cedula_frente';
  note?: string;
  state: 'solicitado' | 'recibido' | 'subsanado' | 'cancelado';
  created_at: string;
}

export interface NuevaSolicitudCertificado {
  tipo: TipoCertificado;
  vigencia_meses: 12 | 24;
  es_prueba: boolean;
  titular_correo?: string;
  rut: File;
  cedula: File;
  camara_comercio?: File | null;
}

/**
 * Certificados digitales pedidos a Nubex (solo super admin), bajo
 * `/admin/negocios/:id/facturacion-electronica/certificados`. Los PDF viajan una vez al servidor,
 * que los reenvía a Nubex y no los guarda. Ver admin_ws/docs/proveedor-certificados-nubex.md.
 */
@Injectable({ providedIn: 'root' })
export class CertificadosNubexService {
  private readonly http = inject(HttpClient);
  private readonly API = environment.apiUrl;

  private base(idNegocio: number): string {
    return `${this.API}/negocios/${idNegocio}/facturacion-electronica/certificados`;
  }

  listar(idNegocio: number): Observable<ListadoCertificados> {
    return this.http
      .get<ApiResponse<ListadoCertificados>>(this.base(idNegocio))
      .pipe(map((r) => r.data ?? { solicitudes: [], configurado: false, solo_pruebas: true }));
  }

  solicitar(idNegocio: number, s: NuevaSolicitudCertificado): Observable<SolicitudCertificado> {
    const d = new FormData();
    d.append('tipo', s.tipo);
    d.append('vigencia_meses', String(s.vigencia_meses));
    d.append('es_prueba', String(s.es_prueba));
    // Ley 1581: el titular autorizó enviar sus documentos a Nubex y a la entidad certificadora.
    d.append('autorizacion', 'true');
    if (s.titular_correo) d.append('titular_correo', s.titular_correo);
    d.append('rut', s.rut);
    d.append('cedula', s.cedula);
    if (s.camara_comercio) d.append('camara_comercio', s.camara_comercio);
    return this.http
      .post<ApiResponse<{ solicitud: SolicitudCertificado }>>(this.base(idNegocio), d)
      .pipe(map((r) => r.data!.solicitud));
  }

  sincronizar(idNegocio: number, id: number): Observable<SolicitudCertificado> {
    return this.http
      .post<
        ApiResponse<{ solicitud: SolicitudCertificado }>
      >(`${this.base(idNegocio)}/${id}/sincronizar`, {})
      .pipe(map((r) => r.data!.solicitud));
  }

  instalar(
    idNegocio: number,
    id: number,
    software?: { software_id: string; pin: string },
  ): Observable<SolicitudCertificado> {
    return this.http
      .post<
        ApiResponse<{ solicitud: SolicitudCertificado }>
      >(`${this.base(idNegocio)}/${id}/instalar`, software ?? {})
      .pipe(map((r) => r.data!.solicitud));
  }

  renovar(idNegocio: number, id: number, camara?: File | null): Observable<SolicitudCertificado> {
    const d = new FormData();
    if (camara) d.append('camara_comercio', camara);
    return this.http
      .post<
        ApiResponse<{ solicitud: SolicitudCertificado }>
      >(`${this.base(idNegocio)}/${id}/renovar`, d)
      .pipe(map((r) => r.data!.solicitud));
  }

  revocar(idNegocio: number, id: number, motivo: string): Observable<SolicitudCertificado> {
    return this.http
      .post<
        ApiResponse<{ solicitud: SolicitudCertificado }>
      >(`${this.base(idNegocio)}/${id}/revocar`, { motivo })
      .pipe(map((r) => r.data!.solicitud));
  }

  reemplazos(idNegocio: number, id: number): Observable<ReemplazoCertificado[]> {
    return this.http
      .get<
        ApiResponse<{ reemplazos: ReemplazoCertificado[] }>
      >(`${this.base(idNegocio)}/${id}/reemplazos`)
      .pipe(map((r) => r.data?.reemplazos ?? []));
  }

  subirReemplazo(
    idNegocio: number,
    id: number,
    idReemplazo: string,
    archivo: File,
  ): Observable<unknown> {
    const d = new FormData();
    d.append('file', archivo);
    return this.http.post(`${this.base(idNegocio)}/${id}/reemplazos/${idReemplazo}`, d);
  }
}
