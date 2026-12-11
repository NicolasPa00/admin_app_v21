import { Injectable, computed, signal } from '@angular/core';

import { EmpresaResumen, RangoDias } from '../../../models/contador.models';
import { diaValido, etiquetaPeriodo, etiquetaRango, rangoValido } from '../contador-utils';

/**
 * Estado de UNA ficha abierta: qué empresa, qué periodo (y rango de días) y su resumen.
 *
 * Lo provee `FichaEmpresaComponent` (no es `providedIn: 'root'`), así que nace y muere con la
 * ficha, y las pestañas que se pintan en su `<router-outlet>` lo comparten sin volver a pedir el
 * resumen. El periodo y el rango los escribe solo la ficha, a partir de la URL
 * (`?periodo=` y `?desde=&hasta=`). Desde 2026-12-09 el rango es de TODA la ficha: manda sobre el mes.
 */
@Injectable()
export class FichaEstado {
  private readonly _idNegocio = signal<number | null>(null);
  private readonly _periodo = signal<string>('');
  private readonly _desde = signal<string | null>(null);
  private readonly _hasta = signal<string | null>(null);
  private readonly _resumen = signal<EmpresaResumen | null>(null);

  readonly idNegocio = this._idNegocio.asReadonly();
  readonly periodo = this._periodo.asReadonly();
  readonly resumen = this._resumen.asReadonly();
  /** Los extremos tal como están en la URL (pueden estar a medias). */
  readonly desde = this._desde.asReadonly();
  readonly hasta = this._hasta.asReadonly();
  /** El rango completo y en orden; `null` = se mira el mes entero. */
  readonly rango = computed<RangoDias | null>(() => rangoValido(this._desde(), this._hasta()));
  /** Solo una fecha, o al revés: se avisa en vez de filtrar a medias. */
  readonly rangoIncompleto = computed(() => !this.rango() && (!!this._desde() || !!this._hasta()));
  /** «noviembre de 2026» o «el rango del 01-dic-2026 al 15-dic-2026»: lo que se está mirando (va tras «en»). */
  readonly lapso = computed(() => {
    const r = this.rango();
    return r ? `el rango ${etiquetaRango(r)}` : etiquetaPeriodo(this._periodo());
  });

  /** Ventas y caja solo se leen en RESTAURANTE (F0). Mientras carga se asume que sí. */
  readonly soportado = computed(() => this._resumen()?.cifras?.soportado !== false);
  /**
   * Compras y Gastos existen en CUALQUIER módulo: además de lo que el negocio registra en su caja
   * (restaurante), la contadora anota ahí lo que falta en el libro propio del portal. Con un servidor
   * anterior, que no manda el dato, siguen a `soportado`.
   */
  readonly comprasSoportado = computed(() => {
    const c = this._resumen()?.cifras;
    return (c?.compras_soportado ?? c?.soportado) !== false;
  });
  readonly gastosSoportado = computed(() => {
    const c = this._resumen()?.cifras;
    return (c?.gastos_soportado ?? c?.soportado) !== false;
  });
  /** Registrar compras y gastos: solo quien puede emitir (CONTADOR o ADMINISTRADOR del negocio). */
  readonly puedeRegistrar = computed(() => {
    const rol = this._resumen()?.rol;
    return rol === 'CONTADOR' || rol === 'ADMINISTRADOR';
  });
  /**
   * Gastos «Nómina» y nómina electrónica en el periodo (2026-12-10): el gasto de caja y la nómina
   * electrónica pueden ser el mismo pago. Lo calcula el servidor en el resumen; aquí solo se lee.
   */
  readonly avisoNomina = computed(
    () => this._resumen()?.alertas?.find((a) => a.codigo === 'NOMINA_DOBLE_CONTEO') ?? null,
  );
  /** La pestaña Documentos solo existe si el negocio emite con EscalApp. */
  readonly feConfigurada = computed(() => !!this._resumen()?.fe?.configurada);

  fijar(
    idNegocio: number,
    periodo: string,
    desde: string | null = null,
    hasta: string | null = null,
  ): void {
    if (this._idNegocio() !== idNegocio) this._resumen.set(null);
    this._idNegocio.set(idNegocio);
    this._periodo.set(periodo);
    this._desde.set(diaValido(desde));
    this._hasta.set(diaValido(hasta));
  }

  ponerResumen(resumen: EmpresaResumen | null): void {
    this._resumen.set(resumen);
  }
}
