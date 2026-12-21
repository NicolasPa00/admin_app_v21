import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';

import { NegociosAdminService } from './negocios-admin.service';

/** El negocio que es EscalApp misma (tipo ESCALAPP): el emisor de sus mensualidades, su WhatsApp. */
export interface EmpresaEscalapp {
  id_negocio: number;
  nombre: string;
}

/** Nombre del MÓDULO (tipo de negocio) de EscalApp como empresa. */
export const MODULO_ESCALAPP = 'ESCALAPP';

/** ¿Este nombre de módulo es el de EscalApp? Sin importar mayúsculas ni espacios. */
export function esModuloEscalapp(modulo: string | null | undefined): boolean {
  return (modulo ?? '').trim().toUpperCase() === MODULO_ESCALAPP;
}

/**
 * EmpresaEscalappService — encuentra el negocio de tipo ESCALAPP para el super admin.
 *
 * Lo que en el panel es «de EscalApp» (su facturación, su contabilidad) se abre por defecto sobre
 * ese negocio. Se reconoce por el TIPO y nunca por el id: en producción es el 30 y en la base
 * compartida otro (`FE_NEGOCIO_ESCALAPP` es la misma idea en el backend).
 *
 * Lee la lista de negocios del super admin (`GET /admin/negocios/admin`) porque el super admin no
 * siempre está asignado a ese negocio, y entonces no sale en «mis negocios». Una sola petición por
 * sesión de la página (`shareReplay`); si falla, `null` y cada pantalla sigue como antes.
 */
@Injectable({ providedIn: 'root' })
export class EmpresaEscalappService {
  private readonly negocios = inject(NegociosAdminService);
  private cache$?: Observable<EmpresaEscalapp | null>;

  empresa(): Observable<EmpresaEscalapp | null> {
    this.cache$ ??= this.negocios.getNegocios().pipe(
      map((lista) => {
        const n = lista.find((x) => esModuloEscalapp(x.modulo_nombre));
        return n ? { id_negocio: n.id_negocio, nombre: n.nombre } : null;
      }),
      catchError(() => of(null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.cache$;
  }
}
