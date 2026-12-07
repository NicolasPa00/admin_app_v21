/**
 * Promociones de WhatsApp — el contrato de `/admin/promociones/*` (backend
 * `app_admin_api/controllers/promocionController.js`). Aquí lo usa la pestaña «Promociones» del
 * WhatsApp de EscalApp, con el negocio fijo de tipo ESCALAPP; son los mismos campos que leen
 * `restaurante_app` y `catalogo_app` (v1), que la v2 conserva.
 */

/** Los códigos los fija el backend (`app_core/promociones/segmentos`). */
export type CodigoSegmento =
  | 'en_riesgo'
  | 'dormido'
  | 'ocasional'
  | 'intermedio'
  | 'frecuente'
  | 'sin_actividad';

export interface Segmento {
  codigo: CodigoSegmento;
  nombre: string;
  descripcion: string;
  recomendado_para: string;
  orden: number;
  recomendado: boolean;
  personas: number;
  /** Cuántos de ellos recibirían la promoción hoy. Es la cifra que manda. */
  contactables: number;
}

export interface ResumenAudiencia {
  personas: number;
  con_telefono: number;
  contactables: number;
  de_baja: number;
  bloqueados: number;
  sin_telefono: number;
}

export interface FiltroPromo {
  codigo: string;
  nombre: string;
  descripcion: string;
  valor: 'ninguno' | 'opcion' | 'dias';
}

export interface Audiencia {
  resumen: ResumenAudiencia;
  vertical: string;
  etiqueta: { uno: string; varios: string };
  segmentos: Segmento[];
  filtros?: FiltroPromo[];
}

/** Un motivo por el que no se puede enviar (o un aviso, si `bloquea` es falso). */
export interface MotivoGate {
  code: string;
  mensaje: string;
  bloquea: boolean;
}

export interface PlantillaPromo {
  nombre: string;
  idioma: string;
  necesita_imagen: boolean;
  /** 'NO_CREADA' | 'PENDIENTE' | 'APPROVED' | 'REJECTED' | … */
  estado: string;
  motivo_rechazo: string | null;
  usable: boolean;
  cuerpo?: string | null;
  pie?: string | null;
  botones?: { tipo: string; texto: string }[];
}

export interface Disponibilidad {
  disponible: boolean;
  vertical: string | null;
  /** `PROMOS_NO_HABILITADO`, `PROMOS_VERTICAL_NO_SOPORTADO` o `null`. */
  motivo: string | null;
  envio_disponible: boolean;
  envio_motivos: MotivoGate[];
  avisos?: MotivoGate[];
  numero?: { telefono: string | null; calidad: string | null; tier_texto: string | null } | null;
}

export interface Simulacion {
  destinatarios: number;
  enviables: number;
  sin_entrega: number;
  meta: { costo_usd: number; costo_estimado_local: number | null; moneda: string };
  asistente: { conversaciones_esperadas: number; mensajes_estimados: number };
}

export type EstadoCampana =
  | 'BORRADOR'
  | 'PENDIENTE_PLANTILLA'
  | 'LISTA'
  | 'PROGRAMADA'
  | 'ENVIANDO'
  | 'PAUSADA'
  | 'ENVIADA'
  | 'CANCELADA'
  | 'FALLIDA';

export interface Campana {
  id_campana: string;
  nombre: string;
  estado: EstadoCampana;
  plantilla: string;
  parametros?: Record<string, string>;
  destinatarios: number;
  programada_para: string | null;
  enviando_desde: string | null;
  terminada_en: string | null;
  creado_en: string;
  costo_usd?: string | null;
  encolados?: number;
  motivo_corte?: string | null;
  prueba_en?: string | null;
}

export interface InformeCampana {
  campana: Campana;
  envio: {
    destinatarios: number;
    encolados: number;
    omitidos: number;
    pendientes: number;
    salieron: number;
    fallidos: number;
  };
  omisiones: { motivo: string | null; n: number }[];
  errores: { codigo: string | null; n: number }[];
  retorno: { respondieron: number; recuperados: number; ventana_dias: number } | null;
}
