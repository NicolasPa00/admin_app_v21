import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable, finalize, map, tap } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../auth/models/auth.models';
import {
  ArchivoDescargado,
  ComprasContador,
  ComprasGastosContador,
  EsProveedor,
  FiltrosComprasGastos,
  DocumentosContador,
  Empresa,
  EmpresaResumen,
  EmpresasRespuesta,
  FiltrosCompras,
  FiltrosGastos,
  GastosContador,
  InformeEfectivo,
  ReportesContador,
  FiltrosDocumentos,
  FiltrosVentasSinDocumento,
  RangoDias,
  VentasContador,
  VentasSinDocumentoContador,
  PedidoBorrado,
  PedidosBorrados,
} from '../models/contador.models';

/**
 * ContadorService — el Portal del contador (F0, solo lectura).
 *
 * Endpoints (admin_ws · plan del portal §5.4), todos con el Bearer que pone el interceptor:
 *   GET /admin/contador/empresas?periodo
 *   GET /admin/contador/empresas/:id_negocio/resumen?periodo
 *   GET /admin/contador/empresas/:id_negocio/ventas?periodo
 *   GET /admin/contador/empresas/:id_negocio/ventas/sin-documento?periodo&dia&pagina&por_pagina
 *   POST /admin/contador/empresas/:id_negocio/ventas/:id_orden/borrar   (Idempotency-Key)
 *   POST /admin/contador/empresas/:id_negocio/ventas/borrar             (Idempotency-Key; { ids }, hasta 100)
 *
 * Desde 2026-12-09 casi todos aceptan además `desde` y `hasta` ('AAAA-MM-DD'): si vienen, mandan sobre
 * `periodo` (el mes). Informe 771-5 (por año) y Nómina (por mes) no los usan.
 *   GET /admin/contador/empresas/:id_negocio/ventas.xlsx?periodo
 *   GET /admin/contador/empresas/:id_negocio/documentos?periodo&tipo&estado&q&pagina&por_pagina
 *   GET /admin/contador/empresas/:id_negocio/documentos/:id_documento/xml
 *   GET /admin/contador/empresas/:id_negocio/reporte.xlsx?periodo
 *   GET /admin/contador/empresas/:id_negocio/compras?periodo&filtro&q&pagina&por_pagina
 *   GET /admin/contador/empresas/:id_negocio/compras.xlsx?periodo
 *   GET /admin/contador/empresas/:id_negocio/compras/efectivo(.xlsx)?anio
 *   GET /admin/contador/empresas/:id_negocio/gastos(.xlsx)?periodo&origen&q&pagina&por_pagina
 *
 * El servidor decide a qué negocios llega (`exigirAccesoContador`): aquí nunca se manda una lista
 * de negocios, solo el `id_negocio` de la ruta, y un 403 `CONTADOR_SIN_ACCESO` se muestra tal cual.
 */
@Injectable({ providedIn: 'root' })
export class ContadorService {
  private readonly http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/contador`;

  // ── Estado de «Mis empresas» ───────────────────────────────
  private readonly _empresas = signal<Empresa[]>([]);
  private readonly _cargando = signal(false);
  private readonly _periodo = signal<string | null>(null);
  private readonly _sinPortal = signal(0);

  readonly empresas = this._empresas.asReadonly();
  readonly cargando = this._cargando.asReadonly();
  /** Cuántas empresas ligadas quedaron fuera de la lista por no tener el portal en su plan. */
  readonly sinPortal = this._sinPortal.asReadonly();
  /** El periodo que devolvió el servidor en la última carga (lo normaliza él, no el cliente). */
  readonly periodo = this._periodo.asReadonly();

  /** Carga «Mis empresas» y deja la lista en `empresas()`. */
  cargarEmpresas(
    periodo?: string | null,
    rango: RangoDias | null = null,
  ): Observable<EmpresasRespuesta> {
    this._cargando.set(true);
    return this.http
      .get<ApiResponse<EmpresasRespuesta>>(`${this.API}/empresas`, {
        params: this.params({ periodo, ...this.rangoParams(rango) }),
      })
      .pipe(
        map((res) => ({
          periodo: res.data?.periodo ?? periodo ?? '',
          empresas: res.data?.empresas ?? [],
          sin_portal: res.data?.sin_portal ?? 0,
        })),
        tap((data) => {
          this._empresas.set(data.empresas);
          this._periodo.set(data.periodo || null);
          this._sinPortal.set(data.sin_portal ?? 0);
        }),
        finalize(() => this._cargando.set(false)),
      );
  }

  resumen(
    idNegocio: number,
    periodo: string,
    rango: RangoDias | null = null,
  ): Observable<EmpresaResumen> {
    return this.http
      .get<ApiResponse<EmpresaResumen>>(`${this.base(idNegocio)}/resumen`, {
        params: this.params({ periodo, ...this.rangoParams(rango) }),
      })
      .pipe(map((res) => res.data as EmpresaResumen));
  }

  ventas(
    idNegocio: number,
    periodo: string,
    rango: RangoDias | null = null,
  ): Observable<VentasContador> {
    return this.http
      .get<ApiResponse<VentasContador>>(`${this.base(idNegocio)}/ventas`, {
        params: this.params({ periodo, ...this.rangoParams(rango) }),
      })
      .pipe(map((res) => res.data ?? { soportado: false }));
  }

  /** Venta por venta, las que no tienen factura ni tiquete POS válido (restaurante). */
  ventasSinDocumento(
    idNegocio: number,
    filtros: FiltrosVentasSinDocumento,
  ): Observable<VentasSinDocumentoContador> {
    return this.http
      .get<ApiResponse<VentasSinDocumentoContador>>(
        `${this.base(idNegocio)}/ventas/sin-documento`,
        {
          params: this.params({ ...filtros }),
        },
      )
      .pipe(
        map((res) => ({
          soportado: false,
          items: [],
          pagina: 1,
          por_pagina: 50,
          total: 0,
          totales: { n: 0, total: 0, propina: 0 },
          ...(res.data ?? {}),
        })),
      );
  }
  /**
   * Borra DEFINITIVAMENTE una venta SIN factura electrónica: el pedido y sus movimientos de caja se
   * eliminan; el inventario no cambia. `llave` = Idempotency-Key (la crea quien llama con
   * `nuevaLlave()` y la reutiliza en el reintento).
   */
  borrarPedido(idNegocio: number, idOrden: number, llave: string): Observable<PedidoBorrado> {
    const headers = new HttpHeaders({ 'Idempotency-Key': llave });
    return this.http
      .post<
        ApiResponse<PedidoBorrado>
      >(`${this.base(idNegocio)}/ventas/${idOrden}/borrar`, {}, { headers })
      .pipe(map((res) => res.data as PedidoBorrado));
  }

  /**
   * «Borrar seleccionados»: hasta 100. Cada uno con las mismas reglas que uno solo; los que no se
   * pueden vuelven en `fallidos` con su motivo y no frenan a los demás. Un solo aviso al negocio.
   */
  borrarPedidos(idNegocio: number, ids: number[], llave: string): Observable<PedidosBorrados> {
    const headers = new HttpHeaders({ 'Idempotency-Key': llave });
    return this.http
      .post<
        ApiResponse<PedidosBorrados>
      >(`${this.base(idNegocio)}/ventas/borrar`, { ids }, { headers })
      .pipe(map((res) => res.data as PedidosBorrados));
  }

  documentos(idNegocio: number, filtros: FiltrosDocumentos): Observable<DocumentosContador> {
    return this.http
      .get<ApiResponse<DocumentosContador>>(`${this.base(idNegocio)}/documentos`, {
        params: this.params({ ...filtros }),
      })
      .pipe(map((res) => ({ items: [], ...(res.data ?? {}) })));
  }

  compras(idNegocio: number, filtros: FiltrosCompras): Observable<ComprasContador> {
    return this.http
      .get<ApiResponse<ComprasContador>>(`${this.base(idNegocio)}/compras`, {
        params: this.params({ ...filtros }),
      })
      .pipe(map((res) => ({ soportado: false, items: [], ...(res.data ?? {}) })));
  }

  /** Informe de pagos en efectivo del año (art. 771-5 ET). */
  comprasEfectivo(idNegocio: number, anio: number): Observable<InformeEfectivo> {
    return this.http
      .get<ApiResponse<InformeEfectivo>>(`${this.base(idNegocio)}/compras/efectivo`, {
        params: this.params({ anio }),
      })
      .pipe(map((res) => res.data as InformeEfectivo));
  }

  gastos(idNegocio: number, filtros: FiltrosGastos): Observable<GastosContador> {
    return this.http
      .get<ApiResponse<GastosContador>>(`${this.base(idNegocio)}/gastos`, {
        params: this.params({ ...filtros }),
      })
      .pipe(map((res) => ({ soportado: false, items: [], ...(res.data ?? {}) })));
  }

  /** Compras y gastos juntos (pestaña única «Compras y gastos»). */
  comprasGastos(
    idNegocio: number,
    filtros: FiltrosComprasGastos,
  ): Observable<ComprasGastosContador> {
    return this.http
      .get<ApiResponse<ComprasGastosContador>>(`${this.base(idNegocio)}/compras-gastos`, {
        params: this.params({ ...filtros }),
      })
      .pipe(map((res) => ({ soportado: false, items: [], ...(res.data ?? {}) })));
  }

  /** Reportes por tercero, por categoría de gasto y compras por proveedor (mes o rango). */
  reportes(
    idNegocio: number,
    periodo: string,
    rango: RangoDias | null = null,
  ): Observable<ReportesContador> {
    return this.http
      .get<ApiResponse<ReportesContador>>(`${this.base(idNegocio)}/reportes`, {
        params: this.params({ periodo, ...this.rangoParams(rango) }),
      })
      .pipe(map((res) => res.data as ReportesContador));
  }

  /** ¿El documento es de un proveedor del negocio? Para avisar antes de facturar una venta. */
  esProveedor(idNegocio: number, documento: string): Observable<EsProveedor> {
    return this.http
      .get<ApiResponse<EsProveedor>>(`${this.base(idNegocio)}/proveedores/es-proveedor`, {
        params: this.params({ documento }),
      })
      .pipe(map((res) => res.data ?? { es_proveedor: false, nombre: null }));
  }

  // ── Descargas (Blob con el Bearer: un <a href> no llevaría el token) ──

  descargarVentas(
    idNegocio: number,
    periodo: string,
    rango: RangoDias | null = null,
  ): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/ventas.xlsx`,
      { periodo, ...this.rangoParams(rango) },
      `ventas-${rango ? `${rango.desde}_${rango.hasta}` : periodo}.xlsx`,
    );
  }

  /** Con `rango` baja los documentos de esos días en vez de los del mes (Documentos, 2026-12-04). */
  descargarReporteFe(
    idNegocio: number,
    periodo: string,
    rango: { desde: string; hasta: string } | null = null,
  ): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/reporte.xlsx`,
      rango ? { periodo, desde: rango.desde, hasta: rango.hasta } : { periodo },
      rango
        ? `documentos-electronicos-${rango.desde}-a-${rango.hasta}.xlsx`
        : `documentos-electronicos-${periodo}.xlsx`,
    );
  }

  descargarCompras(
    idNegocio: number,
    periodo: string,
    rango: RangoDias | null = null,
  ): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/compras.xlsx`,
      { periodo, ...this.rangoParams(rango) },
      `compras-${rango ? `${rango.desde}_${rango.hasta}` : periodo}.xlsx`,
    );
  }

  /** Excel con una hoja de compras y otra de gastos. */
  descargarComprasGastos(
    idNegocio: number,
    periodo: string,
    tipo?: FiltrosComprasGastos['tipo'],
    origen?: FiltrosComprasGastos['origen'],
    rango: RangoDias | null = null,
  ): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/compras-gastos.xlsx`,
      { periodo, tipo, origen, ...this.rangoParams(rango) },
      `compras-y-gastos-${rango ? `${rango.desde}_${rango.hasta}` : periodo}.xlsx`,
    );
  }

  /** Excel con una hoja por reporte. */
  descargarReportes(
    idNegocio: number,
    periodo: string,
    rango: RangoDias | null = null,
  ): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/reportes.xlsx`,
      { periodo, ...this.rangoParams(rango) },
      `reportes-${rango ? `${rango.desde}_${rango.hasta}` : periodo}.xlsx`,
    );
  }

  descargarComprasEfectivo(idNegocio: number, anio: number): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/compras/efectivo.xlsx`,
      { anio },
      `pagos-en-efectivo-${anio}.xlsx`,
    );
  }

  descargarGastos(
    idNegocio: number,
    periodo: string,
    origen?: FiltrosGastos['origen'],
    rango: RangoDias | null = null,
  ): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/gastos.xlsx`,
      { periodo, origen, ...this.rangoParams(rango) },
      `gastos-${rango ? `${rango.desde}_${rango.hasta}` : periodo}.xlsx`,
    );
  }

  descargarXml(
    idNegocio: number,
    idDocumento: string,
    numero?: string | null,
  ): Observable<ArchivoDescargado> {
    return this.archivo(
      `${this.base(idNegocio)}/documentos/${encodeURIComponent(idDocumento)}/xml`,
      {},
      `${numero || idDocumento}.xml`,
    );
  }

  // ── Privados ───────────────────────────────────────────────

  /** `desde`/`hasta` para la query, o nada si no hay rango. */
  private rangoParams(rango: RangoDias | null): Record<string, string> {
    return rango ? { desde: rango.desde, hasta: rango.hasta } : {};
  }

  private base(idNegocio: number): string {
    return `${this.API}/empresas/${idNegocio}`;
  }

  private archivo(
    url: string,
    query: Record<string, unknown>,
    nombrePorDefecto: string,
  ): Observable<ArchivoDescargado> {
    return this.http
      .get(url, { params: this.params(query), responseType: 'blob', observe: 'response' })
      .pipe(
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

/**
 * El nombre del archivo de una cabecera `Content-Disposition`. Entiende `filename*=UTF-8''…`
 * (RFC 5987, nombres con tildes) y `filename="…"`. `null` si no viene o no se entiende.
 */
export function nombreDeDisposicion(cabecera: string | null | undefined): string | null {
  if (!cabecera) return null;
  const extendido = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(cabecera);
  if (extendido) {
    try {
      return decodeURIComponent(extendido[1].trim().replace(/^"|"$/g, ''));
    } catch {
      // Sigue con el nombre simple.
    }
  }
  const simple = /filename\s*=\s*("([^"]*)"|[^;]+)/i.exec(cabecera);
  if (!simple) return null;
  const nombre = (simple[2] ?? simple[1]).trim();
  return nombre || null;
}

/** Guarda un archivo bajado (solo en el navegador). */
export function guardarArchivo(archivo: ArchivoDescargado): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(archivo.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = archivo.nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
