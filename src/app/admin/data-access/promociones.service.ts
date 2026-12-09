import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../auth/models/auth.models';
import {
  Audiencia,
  Campana,
  CodigoSegmento,
  Disponibilidad,
  InformeCampana,
  PlantillaPromo,
  Simulacion,
} from '../models/promociones.models';

/**
 * PromocionesService — promociones masivas por WhatsApp desde el panel (`/admin/promociones/*`).
 *
 * Hoy la usa solo la pestaña «Promociones» del WhatsApp de EscalApp, con el negocio de tipo
 * ESCALAPP: el backend exige super administrador para ese negocio (`PROMOS_SOLO_SUPER_ADMIN`) y
 * mira además la lista blanca (`permite_promociones`) y la compuerta de envío. Esconder un botón
 * aquí no cierra nada: la API decide.
 *
 * Es el mismo contrato que `restaurante_app`/`catalogo_app` (`core/services/promociones.service`),
 * recortado a lo que usa esta pantalla: sin variantes con opciones ni márgenes por pedido, que no
 * aplican a EscalApp.
 */
@Injectable({ providedIn: 'root' })
export class PromocionesService {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiUrl}/promociones`;

  private negocio(idNegocio: number): HttpParams {
    return new HttpParams().set('id_negocio', String(idNegocio));
  }

  disponible(idNegocio: number): Observable<Disponibilidad> {
    return this.http
      .get<
        ApiResponse<Disponibilidad>
      >(`${this.api}/disponible`, { params: this.negocio(idNegocio) })
      .pipe(map((r) => r.data as Disponibilidad));
  }

  audiencia(idNegocio: number): Observable<Audiencia> {
    return this.http
      .get<ApiResponse<Audiencia>>(`${this.api}/audiencia`, { params: this.negocio(idNegocio) })
      .pipe(map((r) => r.data as Audiencia));
  }

  plantillas(idNegocio: number): Observable<PlantillaPromo[]> {
    return this.http
      .get<ApiResponse<{ plantillas: PlantillaPromo[] }>>(`${this.api}/plantillas`, {
        params: this.negocio(idNegocio),
      })
      .pipe(map((r) => r.data?.plantillas ?? []));
  }

  /** No escribe nada: se puede llamar en cada cambio de la selección. */
  simular(o: {
    idNegocio: number;
    segmentos: CodigoSegmento[];
    filtro: string | null;
  }): Observable<Simulacion> {
    return this.http
      .post<ApiResponse<Simulacion>>(`${this.api}/simular`, {
        id_negocio: o.idNegocio,
        segmentos: o.segmentos.length ? o.segmentos : undefined,
        filtro: o.filtro ? { codigo: o.filtro } : undefined,
      })
      .pipe(map((r) => r.data as Simulacion));
  }

  /** Sube la imagen de la promoción; devuelve la URL ABSOLUTA, que es la que descarga Meta. */
  subirImagen(idNegocio: number, archivo: File): Observable<{ url: string }> {
    const cuerpo = new FormData();
    cuerpo.append('imagen', archivo);
    return this.http
      .post<ApiResponse<{ url: string }>>(`${this.api}/${idNegocio}/imagen`, cuerpo)
      .pipe(map((r) => r.data as { url: string }));
  }

  /** Arma la campaña y congela su lista. No envía nada. */
  crearCampana(o: {
    idNegocio: number;
    nombre: string;
    plantilla: string;
    oferta: string;
    imagenUrl: string | null;
    segmentos: CodigoSegmento[];
    filtro: string | null;
  }): Observable<Campana> {
    return this.http
      .post<ApiResponse<Campana>>(`${this.api}/campanas`, {
        id_negocio: o.idNegocio,
        nombre: o.nombre,
        plantilla: o.plantilla,
        parametros: { oferta: o.oferta },
        imagen_url: o.imagenUrl,
        segmentos: o.segmentos.length ? o.segmentos : undefined,
        filtro: o.filtro ? { codigo: o.filtro } : undefined,
      })
      .pipe(map((r) => r.data as Campana));
  }

  /** El mensaje real a un WhatsApp de verdad (el de quien revisa). Sin él no se puede enviar. */
  prueba(idNegocio: number, idCampana: string, telefono: string): Observable<{ telefono: string }> {
    return this.http
      .post<ApiResponse<{ telefono: string }>>(`${this.api}/campanas/${idCampana}/prueba`, {
        id_negocio: idNegocio,
        telefono,
      })
      .pipe(map((r) => r.data as { telefono: string }));
  }

  /** Da la orden (o reanuda una pausada). Lo manda el despachador, con ritmo. */
  enviar(idNegocio: number, idCampana: string): Observable<Campana> {
    return this.http
      .post<ApiResponse<Campana>>(`${this.api}/campanas/${idCampana}/enviar`, {
        id_negocio: idNegocio,
        programada_para: null,
      })
      .pipe(map((r) => r.data as Campana));
  }

  pausar(idNegocio: number, idCampana: string): Observable<unknown> {
    return this.http.post(`${this.api}/campanas/${idCampana}/pausar`, {
      id_negocio: idNegocio,
      motivo: 'Pausada a mano desde el panel.',
    });
  }

  cancelar(idNegocio: number, idCampana: string): Observable<unknown> {
    return this.http.post(`${this.api}/campanas/${idCampana}/cancelar`, { id_negocio: idNegocio });
  }

  campanas(idNegocio: number): Observable<Campana[]> {
    return this.http
      .get<ApiResponse<{ campanas: Campana[] }>>(`${this.api}/campanas`, {
        params: this.negocio(idNegocio),
      })
      .pipe(map((r) => r.data?.campanas ?? []));
  }

  informe(idNegocio: number, idCampana: string): Observable<InformeCampana> {
    return this.http
      .get<ApiResponse<InformeCampana>>(`${this.api}/campanas/${idCampana}`, {
        params: this.negocio(idNegocio),
      })
      .pipe(map((r) => r.data as InformeCampana));
  }
}
