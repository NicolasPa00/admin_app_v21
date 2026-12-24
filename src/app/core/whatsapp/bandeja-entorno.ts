import { Provider, inject, signal } from '@angular/core';
import { BANDEJA_ENTORNO, BandejaEntorno, enlacePagina } from '@escalapp/whatsapp';

import { environment } from '../../../environments/environment';
import { ToastService } from '../../shared/toast/toast.service';
import { PantallaAnchaService } from '../services/pantalla-ancha.service';

/** Lo que la consola le pone a los chats de `@escalapp/whatsapp` (avisos, ancho, datos de Meta). */
export function bandejaEntorno(): BandejaEntorno {
  const toast = inject(ToastService);
  return {
    // Aquí no hay un negocio de la sesión: lo elige cada pantalla (`negocioFijo`).
    negocio: () => null,
    avisos: {
      success: (m) => toast.exito(m),
      error: (m) => toast.error(m),
      info: (m) => toast.info(m),
    },
    // El menú de la consola no lleva la burbuja de «Esperan respuesta».
    pendientes: { total: signal(0).asReadonly(), refrescar: () => undefined },
    pantallaAncha: inject(PantallaAnchaService),
    enlacePagina: (slug) => enlacePagina(slug, true, ''),
    numero: {
      metaAppId: environment.metaAppId,
      metaConfigId: environment.metaConfigId,
      metaSdkVersion: environment.metaSdkVersion,
      whatsappUrl: environment.whatsappUrl,
      enApp: () => false,
    },
  };
}

export const BANDEJA_DE_LA_CONSOLA: Provider = {
  provide: BANDEJA_ENTORNO,
  useFactory: bandejaEntorno,
};
