import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, forkJoin, tap } from 'rxjs';

import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { ContabilidadService } from './contabilidad.service';
import { CentroCosto, Cuenta, TerceroContable, TipoComprobante } from './contabilidad.models';
import { OpcionBuscable } from './buscador/buscador.component';

/**
 * Catálogos de la contabilidad de UNA empresa (plan de cuentas, terceros, centros de costo, tipos
 * de comprobante), compartidos por las cuatro secciones de la pestaña «Contabilidad».
 *
 * Lo provee `ContabilidadComponent`, así que vive mientras la pestaña está abierta: pasar de
 * Comprobantes a Reportes no vuelve a pedir el PUC. Cada sección que cambia un catálogo lo
 * recarga con `recargar…()`.
 */
@Injectable()
export class ContabilidadEstado {
  private readonly api = inject(ContabilidadService);
  private readonly ficha = inject(FichaEstado);

  readonly idNegocio = this.ficha.idNegocio;
  readonly periodo = this.ficha.periodo;

  private readonly _cuentas = signal<Cuenta[] | null>(null);
  private readonly _terceros = signal<TerceroContable[] | null>(null);
  private readonly _centros = signal<CentroCosto[] | null>(null);
  private readonly _tipos = signal<TipoComprobante[] | null>(null);
  private cargadoPara: number | null = null;

  readonly cuentas = this._cuentas.asReadonly();
  readonly terceros = this._terceros.asReadonly();
  readonly centros = this._centros.asReadonly();
  readonly tipos = this._tipos.asReadonly();

  readonly cuentasPorId = computed(
    () => new Map((this._cuentas() ?? []).map((c) => [c.id_cuenta, c] as const)),
  );

  /** Solo las que reciben movimientos (hojas activas): las únicas que van en un comprobante. */
  readonly opcionesCuentaMovimiento = computed<OpcionBuscable[]>(() =>
    (this._cuentas() ?? [])
      .filter((c) => c.es_movimiento && c.estado === 'A')
      .map((c) => ({ id: c.id_cuenta, clave: c.codigo, texto: c.nombre })),
  );

  /** Todas las activas, para el auxiliar (una cuenta mayor suma sus hijas). */
  readonly opcionesCuenta = computed<OpcionBuscable[]>(() =>
    (this._cuentas() ?? []).map((c) => ({ id: c.id_cuenta, clave: c.codigo, texto: c.nombre })),
  );

  readonly opcionesTercero = computed<OpcionBuscable[]>(() =>
    (this._terceros() ?? [])
      .filter((t) => t.estado === 'A')
      .map((t) => ({
        id: t.id_tercero,
        clave: t.dv ? `${t.numero_documento}-${t.dv}` : t.numero_documento,
        texto: t.nombre,
      })),
  );

  readonly opcionesCentro = computed<OpcionBuscable[]>(() =>
    (this._centros() ?? [])
      .filter((c) => c.estado === 'A')
      .map((c) => ({ id: c.id_centro_costo, clave: c.codigo, texto: c.nombre })),
  );

  readonly tiposActivos = computed(() => (this._tipos() ?? []).filter((t) => t.estado === 'A'));

  /** Pide los cuatro catálogos si aún no están (o si cambió la empresa). */
  asegurar(): Observable<unknown> | null {
    const id = this.idNegocio();
    if (!id) return null;
    if (this.cargadoPara === id && this._cuentas() && this._terceros() && this._centros()) {
      return null;
    }
    if (this.cargadoPara !== id) {
      this._cuentas.set(null);
      this._terceros.set(null);
      this._centros.set(null);
      this._tipos.set(null);
    }
    this.cargadoPara = id;
    return forkJoin({
      cuentas: this.api.cuentas(id),
      terceros: this.api.terceros(id),
      centros: this.api.centros(id),
      tipos: this.api.tipos(id),
    }).pipe(
      tap((r) => {
        this._cuentas.set(r.cuentas);
        this._terceros.set(r.terceros);
        this._centros.set(r.centros);
        this._tipos.set(r.tipos);
      }),
    );
  }

  recargarCuentas(): Observable<Cuenta[]> {
    return this.api.cuentas(this.idNegocio()!).pipe(tap((c) => this._cuentas.set(c)));
  }

  recargarTerceros(): Observable<TerceroContable[]> {
    return this.api.terceros(this.idNegocio()!).pipe(tap((t) => this._terceros.set(t)));
  }

  recargarCentros(): Observable<CentroCosto[]> {
    return this.api.centros(this.idNegocio()!).pipe(tap((c) => this._centros.set(c)));
  }

  recargarTipos(): Observable<TipoComprobante[]> {
    return this.api.tipos(this.idNegocio()!).pipe(tap((t) => this._tipos.set(t)));
  }

  /** Tras crear o editar sin volver a pedir toda la lista. */
  ponerTercero(t: TerceroContable): void {
    this._terceros.update((lista) => {
      const otros = (lista ?? []).filter((x) => x.id_tercero !== t.id_tercero);
      return [...otros, t].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    });
  }

  ponerCentro(c: CentroCosto): void {
    this._centros.update((lista) => {
      const otros = (lista ?? []).filter((x) => x.id_centro_costo !== c.id_centro_costo);
      return [...otros, c].sort((a, b) => a.codigo.localeCompare(b.codigo, 'es'));
    });
  }
}
