import { Injectable, computed, signal } from '@angular/core';

import { EmpresaResumen } from '../../../models/contador.models';

/**
 * Estado de UNA ficha abierta: qué empresa, qué periodo y su resumen.
 *
 * Lo provee `FichaEmpresaComponent` (no es `providedIn: 'root'`), así que nace y muere con la
 * ficha, y las pestañas que se pintan en su `<router-outlet>` lo comparten sin volver a pedir el
 * resumen. El periodo lo escribe solo la ficha, a partir de la URL (`?periodo=`).
 */
@Injectable()
export class FichaEstado {
  private readonly _idNegocio = signal<number | null>(null);
  private readonly _periodo = signal<string>('');
  private readonly _resumen = signal<EmpresaResumen | null>(null);

  readonly idNegocio = this._idNegocio.asReadonly();
  readonly periodo = this._periodo.asReadonly();
  readonly resumen = this._resumen.asReadonly();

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
  /** La pestaña Documentos solo existe si el negocio emite con EscalApp. */
  readonly feConfigurada = computed(() => !!this._resumen()?.fe?.configurada);

  fijar(idNegocio: number, periodo: string): void {
    if (this._idNegocio() !== idNegocio) this._resumen.set(null);
    this._idNegocio.set(idNegocio);
    this._periodo.set(periodo);
  }

  ponerResumen(resumen: EmpresaResumen | null): void {
    this._resumen.set(resumen);
  }
}
