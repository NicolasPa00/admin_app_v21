/**
 * Pagos verificados (ADR-035) — el buzón de avisos del banco y los tótems de un negocio.
 *
 * Contrato: `admin_ws/docs/totem-pagos-api.md` §3 (rutas `/admin/pagos/...`, solo super admin).
 */

export interface CodigoReenvio {
  /** Gmail en inglés manda un código de 9 cifras. */
  codigo: string | null;
  /** Gmail en español manda un ENLACE de confirmación (`https://mail.google.com/mail/vf-…`). */
  enlace: string | null;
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
  /** El POS dice en voz alta los pagos que confirma el banco (2026-12-10). Solo la enciende EscalApp. */
  anunciar_pagos_voz?: boolean;
  /** Transferencias del POS verificadas con el aviso del banco (2026-12-10). Solo la enciende EscalApp. */
  verificar_transferencias_pos?: boolean;
  /** Los correos del dueño, como el banco los firma en el `To`. */
  correos: string[];
  /** Últimos 4 dígitos de cada cuenta (Bancolombia). */
  cuentas: string[];
  /** El nombre EXACTO del saludo de Nequi («¡Hola, …!»). */
  titulares: string[];
  llave_cobro: string | null;
  titular_cobro: string | null;
  /** El QR Bre-B del banco (EMVCo, sin monto) que pinta el tótem. `null` si no se ha subido. */
  qr_cobro: string | null;
  /** La llave que dice ese QR, si la dice. */
  qr_llave: string | null;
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
  anunciar_pagos_voz?: boolean;
  verificar_transferencias_pos?: boolean;
  correos?: string[];
  cuentas?: string[];
  titulares?: string[];
  llave_cobro?: string | null;
  titular_cobro?: string | null;
  qr_cobro?: string | null;
}

/** `POST /pagos/leer-qr`: lo que se leyó de la captura del QR. */
export interface QrLeido {
  qr_cobro: string;
  llave: string | null;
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

// ── Salud de los celulares lectores (`GET /admin/pagos/salud`, contrato Cobros 1.2 §2.1) ─────

/**
 * SMS_OCULTOS: Android 15 oculta a la app los avisos del banco por SMS.
 * BIEN: late y tiene el permiso. MUDO: no late hace más de 40 min (el celular late cada 15).
 * SIN_PERMISO: le quitaron el acceso a las notificaciones. VIEJO: app desactualizada.
 */
export type EstadoCelular = 'BIEN' | 'MUDO' | 'SIN_PERMISO' | 'VIEJO' | 'SMS_OCULTOS';

export interface CelularSalud {
  id_lector: number;
  id_negocio: number;
  negocio: string;
  nombre: string | null;
  banco: string | null;
  version_app: string | null;
  fabricante: string | null;
  modelo: string | null;
  ultimo_contacto: string | null;
  ultimo_aviso: string | null;
  permiso_ok: boolean | null;
  /**
   * Avisos del banco que Android ocultó a la app en las últimas 24 h (Android 15 esconde los SMS
   * con códigos); 0 cuando ya pasó la ventana. Opcionales: un backend anterior no los manda.
   */
  notif_ocultas_24h?: number | null;
  /** Desde cuándo los oculta (el primero de la ventana). */
  notif_ocultas_desde?: string | null;
  /**
   * Veces que Android cerró la app en las últimas 24 h, según el diario del celular (Cobros
   * 1.2.1). Opcional: un backend anterior no lo manda y una app anterior no lleva diario (0).
   */
  cierres_24h?: number | null;
  /** Un estado que esta consola aún no conozca se pinta neutro (ver `estadoCelular`). */
  estado: EstadoCelular | (string & {});
}

/** Una alarma abierta (`platform.pago_alarma`). Forma abierta: el contrato aún no la fija. */
export interface AlarmaAbierta {
  tipo: string;
  id_lector?: number | null;
  id_negocio?: number | null;
  negocio?: string | null;
  abierta_en?: string | null;
}

/** Un aviso auténtico que no casó con ningún cobro: plata que llegó y no sabemos de quién es. */
export interface PagoSinDueno {
  id_aviso: number;
  id_negocio: number | null;
  negocio: string | null;
  monto: number | string | null;
  pagador: string | null;
  recibido_en: string | null;
}

/** Una mensualidad pagada por Bre-B (cobro PAGADO) que no se pudo convertir en días de servicio. */
export interface MensualidadSinAplicar {
  id_cobro: number;
  id_negocio: number | null;
  negocio: string | null;
  monto: number | string | null;
  error: string | null;
  pagado_en: string | null;
}

export interface SaludPagos {
  celulares: CelularSalud[];
  alarmas_abiertas: AlarmaAbierta[];
  sin_dueno: PagoSinDueno[];
  /** Opcional: un backend anterior no lo manda. */
  mensualidades_sin_aplicar?: MensualidadSinAplicar[];
}

// ── Diario de diagnóstico de un celular (Cobros 1.2.1, docs/cobros-1.2.1-diario.md §2.3) ──

/** Para el color de la línea de tiempo: lo decide el backend, que es quien traduce. */
export type NivelEventoDiario = 'bien' | 'info' | 'aviso' | 'malo';

/** Un evento del diario, YA traducido a español llano por el backend (único diccionario). */
export interface EventoDiario {
  id_evento: number;
  /** Hora del celular, en pared de Bogotá ('2026-12-03T08:32:10-05:00'). */
  ocurrido_en: string | null;
  recibido_en: string | null;
  tipo: string;
  titulo: string;
  detalle: string | null;
  /** Lo que mandó el celular tal cual (para soporte; no se pinta salvo en el `title`). */
  detalle_original: string | null;
  nivel: NivelEventoDiario | (string & {});
}

export interface ResumenDiario {
  cierres_24h: number;
  /** BATERIA | MEMORIA | USUARIO | FALLO | ACTUALIZACION | PERMISO | PROPIA | SISTEMA, o null. */
  motivo_cierre_frecuente: string | null;
  motivo_cierre_texto: string | null;
  /** «Android cerró la app 7 veces en 24 h — casi siempre por ahorro de batería.» */
  frase: string;
  desconexiones_24h: number;
  ultimo_inicio: string | null;
}

export interface DiarioCelular {
  celular: {
    id_lector: number;
    id_negocio: number;
    negocio: string | null;
    nombre: string | null;
    activo: boolean;
    fabricante: string | null;
    modelo: string | null;
    version_app: string | null;
  };
  horas: number;
  resumen: ResumenDiario;
  eventos: EventoDiario[];
}
