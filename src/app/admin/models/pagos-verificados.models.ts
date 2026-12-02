/**
 * Pagos verificados (ADR-035) — el buzón de avisos del banco y los tótems de un negocio.
 *
 * Contrato: `admin_ws/docs/totem-pagos-api.md` §3 (rutas `/admin/pagos/...`, solo super admin).
 */

export interface CodigoReenvio {
  codigo: string;
  /** Quién pidió el reenvío (la cuenta de Gmail del dueño), si Gmail lo dice. */
  de: string | null;
  /** Cuándo llegó el correo de Google con el código. */
  en: string;
}

export interface LatenciaBuzon {
  avisos: number;
  p50_seg: number | null;
  p90_seg: number | null;
  max_seg: number | null;
}

export interface Buzon {
  negocio: string;
  id_negocio: number;
  activo: boolean;
  /** Negocio de demostración: el único donde se pueden encender los pagos de prueba. */
  es_demo: boolean;
  /** PRUEBAS: el tótem enseña un QR que aprueba el pago al escanearlo (solo `es_demo`). */
  simular_pagos: boolean;
  /** Los correos del dueño, como el banco los firma en el `To`. */
  correos: string[];
  /** Últimos 4 dígitos de cada cuenta (Bancolombia). */
  cuentas: string[];
  /** El nombre EXACTO del saludo de Nequi («¡Hola, …!»). */
  titulares: string[];
  llave_cobro: string | null;
  titular_cobro: string | null;
  /** `pagos+<token>@escalapp.cloud` */
  direccion_reenvio: string;
  /** `from:(… OR …)` listo para pegar en Gmail. */
  filtro_gmail: string;
  bancos_soportados: string[];
  codigo_reenvio: CodigoReenvio | null;
  latencia: LatenciaBuzon;
}

/** Lo que se puede cambiar del buzón (`PUT /pagos/:id/buzon`). */
export interface CambiosBuzon {
  activo?: boolean;
  simular_pagos?: boolean;
  correos?: string[];
  cuentas?: string[];
  titulares?: string[];
  llave_cobro?: string | null;
  titular_cobro?: string | null;
}

export type EstadoAviso = 'LIBRE' | 'CONCILIADO' | 'DESCARTADO' | 'REVISAR';

export interface AvisoPago {
  id_aviso: number;
  banco: string | null;
  remitente: string | null;
  destinatario: string | null;
  asunto: string | null;
  dkim_dominio: string | null;
  autentico: boolean;
  motivo: string | null;
  /** Postgres `numeric`: puede llegar como texto. */
  monto: number | string | null;
  fecha_hora_banco: string | null;
  pagador: string | null;
  cuenta_destino: string | null;
  llave: string | null;
  canal: string | null;
  fecha_correo: string | null;
  recibido_en: string;
  latencia_seg: number | string | null;
  estado: EstadoAviso | null;
  id_cobro: number | null;
}

/** Un correo que llegó al buzón y no se pudo asignar a ningún negocio. */
export interface AvisoSinNegocio {
  id_aviso: number;
  banco: string | null;
  remitente: string | null;
  destinatario: string | null;
  asunto: string | null;
  dkim_dominio: string | null;
  motivo: string | null;
  recibido_en: string;
}

export interface Totem {
  id_totem: number;
  id_negocio: number;
  nombre: string;
  codigo: string;
  activo: boolean;
  fecha_creacion: string;
  url: string;
}

export interface CambiosTotem {
  nombre?: string;
  activo?: boolean;
  regenerar?: boolean;
}
