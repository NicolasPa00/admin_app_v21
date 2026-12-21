/**
 * Bandeja — las conversaciones del asistente vistas por el dueño del negocio.
 *
 * Es deliberadamente **más pobre** que `intelligence.models.ts`: la Consola enseña turnos,
 * pasos, invocaciones, tokens y costo porque su usuario es el desarrollador depurando. Aquí el
 * usuario es el dueño de una barbería, y lo único que necesita saber es quién le escribió, qué
 * dijo, y si puede contestarle ahora.
 */

/** Estado en el que una persona tomó la conversación y el bot dejó de contestar (ADR-023). */
export const ESTADO_ESCALADA = 'handoff_humano';

export interface ConversacionBandeja {
  id_conversacion: string;
  id_negocio: number;
  estado: string;
  /** «Este contacto lo atiendo yo»: el asistente nunca le contesta (salud de clientes, 4.3). */
  solo_persona?: boolean;
  canal: string;
  /** El teléfono en el canal. Es el respaldo cuando la persona no está identificada. */
  id_externo: string;
  creado_en: string;
  ultimo_mensaje_en: string | null;
  negocio: string | null;
  persona: string | null;
  /**
   * De dónde salió `persona` (2026-11-10): `cliente` = el directorio de Clientes, `contacto` = la
   * agenda de la app WhatsApp Business del negocio. Ausente en un backend anterior.
   */
  origen_nombre?: 'cliente' | 'contacto' | null;
  /** El nombre que el cliente puso en SU perfil de WhatsApp. Se enseña «~Nombre», como WhatsApp. */
  perfil_nombre?: string | null;
  /** Último mensaje del cliente en las últimas 48 h: con él la lista pinta la barra de 24 h. */
  ultimo_entrante_en?: string | null;
  /** Quién habló último y qué tipo de mensaje fue (para «📷 Foto» en vez de «[image]»). */
  ultimo_direccion?: 'entrante' | 'saliente' | null;
  ultimo_tipo?: string | null;
  telefono_e164: string | null;
  /**
   * El bot dejó de contestar aquí y espera a una persona. La única urgencia de esta pantalla.
   * Desde 2026-11-20 exige además la ventana de 24 h abierta: pasada, es `ventana_vencida`.
   */
  escalada: boolean;
  /** Quedó esperando y ya pasaron las 24 h: no se le puede contestar con texto libre. */
  ventana_vencida?: boolean;
  /** Espera respuesta y nadie del negocio la ha abierto desde el último mensaje del cliente. */
  sin_ver?: boolean;
  /** Buscando: el mensaje más reciente que tiene lo buscado (2026-11-20). */
  coincidencia?: CoincidenciaBusqueda | null;
  ultimo_texto: string | null;
  /**
   * Solo tiene sentido cuando `estado === 'bloqueada'`. Distingue una baja legal por
   * STOP/BAJA ('cliente', irrevocable salvo por un super admin) de un bloqueo que puso el
   * propio negocio ('negocio', que el negocio puede deshacer él mismo). Puede faltar en
   * listados que no lo seleccionan explícitamente.
   */
  bloqueada_por?: 'cliente' | 'negocio' | null;
  /**
   * Reportes ABIERTOS del contacto, no de esta conversación. Ver `ReportesConversacion`.
   * Llega en 0 cuando el entorno todavía no tiene la tabla migrada.
   */
  reportes: number;
  /**
   * Cuántos mensajes del cliente quedaron SIN contestar: los que entraron después de la última
   * salida nuestra (del asistente o de una persona).
   *
   * No es lo mismo que `escalada`. Una conversación puede estar escalada con un solo mensaje
   * esperando, y otra puede tener tres mensajes seguidos que el asistente sí contestó. Este
   * número contesta «cuánto lleva acumulado esta persona sin respuesta», que es lo que decide a
   * quién se atiende primero.
   */
  sin_responder?: number;
  /** Última vez que una persona del negocio intervino (ADR-023, Enmienda 2). Solo en el detalle. */
  humano_ultimo_en?: string | null;
  /** Minutos tras los cuales el asistente vuelve solo; 0 = nunca. Solo en el detalle. */
  reactivar_asistente_min?: number;
}

export interface MensajeBandeja {
  id_mensaje: string;
  direccion: 'entrante' | 'saliente';
  canal: string;
  contenido: string;
  /**
   * Solo lo traen los salientes. `pendiente` es un mensaje aceptado que **todavía no ha
   * salido**, y `fallido` uno que Meta rechazó: la diferencia importa y por eso se pinta.
   */
  estado_entrega: string | null;
  enviado_en: string | null;
  entregado_en: string | null;
  creado_en: string;
  /**
   * Si el cliente mandó un archivo (foto, sticker, audio, video, documento). El archivo no se
   * guarda: se pide con `BandejaService.archivoDeMensaje` y WhatsApp lo conserva 7 días.
   */
  media?: ArchivoMensaje | null;
  /** Quien lo escribió lo editó desde WhatsApp: se muestra el texto nuevo y la marca «editado». */
  editado?: boolean;
  /** Quien lo escribió lo borró: el contenido ya no se guarda y se muestra «Mensaje eliminado». */
  eliminado?: boolean;
  /**
   * Los botones que salieron con un mensaje del asistente («Completar datos», «Sí, confirmo»).
   * `formulario` dice si ese botón abre el formulario de entrega. Solo los salientes.
   */
  botones?: { etiqueta: string; formulario: boolean }[] | null;
  /** El formulario de entrega que llenó el cliente, campo a campo («entrega», «barrio»…). */
  formulario?: Record<string, string> | null;
  /** El cliente contestó tocando un botón, no escribiendo. */
  de_boton?: boolean;
  /** Lo que decía el botón que tocó («Sistema + WhatsApp»); `contenido` es su id (2026-11-11). */
  texto_boton?: string | null;
  /** Quién escribió un saliente: el asistente, una persona desde la Bandeja o el dueño desde su celular. */
  origen?: 'asistente' | 'humano' | 'app_negocio' | string | null;
  /**
   * El mensaje al que este responde (el cliente deslizó «Responder» en WhatsApp). `encontrado:
   * false` si es anterior a la conexión y no está guardado.
   */
  cita?: CitaMensaje | null;
  /**
   * Se le puede «Responder» desde la Bandeja: ya salió por WhatsApp (tiene su id) y no está
   * borrado (2026-11-20). Opcional: un backend anterior no lo manda y entonces no se ofrece.
   */
  citable?: boolean;
  /** Solo en pantalla: un archivo que se está subiendo y todavía no existe en el servidor. */
  local?: { url: string | null; estado: 'subiendo' | 'error'; error?: string };
}

export interface CitaMensaje {
  encontrado: boolean;
  id_mensaje?: string;
  direccion?: 'entrante' | 'saliente';
  contenido?: string | null;
  /** Si el citado era un archivo: image, sticker, audio, video, document. */
  tipo?: string | null;
  eliminado?: boolean;
}

export interface ArchivoMensaje {
  tipo: 'image' | 'sticker' | 'audio' | 'video' | 'document' | string;
  mime: string | null;
  caption: string | null;
  nombre: string | null;
}

/**
 * La ventana de 24 h de WhatsApp.
 *
 * Es la regla de negocio más restrictiva del sistema y la que más sorprende: pasadas 24 h desde
 * el último mensaje de la persona, Meta **rechaza** el texto libre. La pantalla la enseña antes
 * de que alguien escriba un párrafo, no después.
 */
export interface VentanaBandeja {
  abierta: boolean;
  ultimo_entrante_en: string | null;
  expira_en: string | null;
}

/** Un momento en que el asistente retomó la conversación, y quién lo decidió. */
export interface RetomadaAsistente {
  fecha: string;
  /** `automatico`: lo hizo el plazo del negocio. `manual`: una persona pulsó el botón. */
  origen: 'automatico' | 'manual';
  /** Quién, solo cuando fue manual. */
  quien: string | null;
}

/** Cuándo vuelve solo el asistente, por negocio. GET/PUT /admin/intelligence/bandeja/configuracion */
export interface ConfiguracionReactivacion {
  id_negocio: number;
  /** Nombre del asistente, trato a los clientes, bienvenida y emojis. null = los de siempre. */
  asistente_personalidad?: {
    nombre: string | null;
    trato: string | null;
    bienvenida: string | null;
    emojis: 'normal' | 'pocos' | 'ninguno';
    /** 'tu' = siempre de tú; 'como_cliente' = de usted al formal, de tú al de confianza. */
    registro?: 'tu' | 'como_cliente';
  } | null;
  /** 0 = nunca (el valor de fábrica). */
  reactivar_asistente_min: number;
  /** Lo que el asistente contesta a «¿cuánto se demora?». null = sin configurar. */
  tiempo_estimado_min?: number | null;
  /** Opcional: sin él el asistente dice «unos X minutos». */
  tiempo_estimado_max?: number | null;
  /** Tiempo de un pedido PARA RECOGER, aparte del de entrega. null = vale el de entrega. */
  tiempo_recoger_min?: number | null;
  tiempo_recoger_max?: number | null;
  /** Con mucho trabajo: con N o más pedidos en espera, de min a max minutos. null = apagado. */
  tiempo_pico_pedidos?: number | null;
  tiempo_pico_min?: number | null;
  tiempo_pico_max?: number | null;
  /** Notas libres para el asistente (Nequi, formas de pago…). null = nada. */
  info_asistente?: string | null;
  /** Valor del domicilio como rango, en pesos («entre $7.000 y $9.000»). null = sin configurar. */
  domicilio_valor_min?: number | null;
  /** Opcional: sin él el asistente dice «desde $X». */
  domicilio_valor_max?: number | null;
  /** Lo que no cabe en el rango, p. ej. «Fuera de la ciudad, desde $10.000». */
  domicilio_nota?: string | null;
  /** Pausa de emergencia: el asistente no contesta a nadie hasta que se reanude. */
  asistente_pausado?: boolean;
  /** Desde cuándo está en pausa (hora Bogotá). null si no lo está. */
  asistente_pausado_en?: string | null;
  /** Cuándo vuelve solo («modo viaje», ADR-023 Enmienda 4). null = hasta que lo reanuden. */
  asistente_pausa_hasta?: string | null;
  /** Modo ensayo: en pausa, el asistente deja sugerencias en cada chat sin enviarlas. */
  asistente_ensayo?: boolean;
  /** Lo que recibe el cliente con el asistente en pausa o fuera de horario. null = nada. */
  mensaje_ausencia?: string | null;
  /** El asistente no ofrece lo que no tenga insumos. Decisión aparte del control de caja. */
  asistente_mira_stock?: boolean;
  /** El control de inventario de caja: solo para avisar en pantalla de cómo se combinan. */
  controla_inventario?: boolean;
  /** Los AJUSTES (tiempos, notas, domicilio): solo un administrador de ESE negocio. */
  puede_editar?: boolean;
  /**
   * ACTIVAR o PAUSAR el asistente: cualquiera con el módulo de WhatsApp en ese negocio, no solo
   * el administrador (2026-10-27). Ausente en un backend anterior; sin él manda `puede_editar`.
   */
  puede_activar?: boolean;
}

/** Lo que contesta `POST /asistente-pausa`. */
export interface EstadoPausa {
  asistente_pausado: boolean;
  asistente_pausado_en: string | null;
  asistente_pausa_hasta?: string | null;
  asistente_ensayo?: boolean;
}

export interface ConversacionBandejaDetalle {
  disponible: boolean;
  conversacion: ConversacionBandeja;
  mensajes: MensajeBandeja[];
  /** Cuándo retomó el asistente. Ausente en un backend anterior. */
  retomadas?: RetomadaAsistente[];
  ventana: VentanaBandeja;
  /** Hay mensajes más viejos que los que llegaron (el hilo va por páginas desde 2026-11-10). */
  hay_anteriores?: boolean;
  reportes: ReportesConversacion;
  /** El catálogo tal como lo valida el backend. Se recibe para no divergir en silencio. */
  motivos: string[];
}

/** Un negocio que TIENE conversaciones. No son todos los del usuario — ver el servicio. */
export interface NegocioConConversaciones {
  id_negocio: number;
  nombre: string | null;
}

export interface CoincidenciaBusqueda {
  id_mensaje: string;
  creado_en: string;
  direccion: 'entrante' | 'saliente';
  texto: string;
}

/** Las cifras de los filtros, contadas en el servidor (la lista viene con tope). */
export interface ResumenBandeja {
  esperan: number;
  sin_ver: number;
  ventana_cerrada: number;
}

export interface BandejaListado {
  disponible: boolean;
  conversaciones: ConversacionBandeja[];
  negocios: NegocioConConversaciones[];
  /** Ausente en un backend anterior al 2026-11-20. */
  resumen?: ResumenBandeja;
  /** Las palabras que buscó el servidor, ya normalizadas («play 5» → ["ps5"]), o null. */
  busqueda?: string[] | null;
}

export interface RespuestaEncolada {
  id_mensaje: string | null;
  estado_conversacion: string;
  estado_entrega: string;
}

/**
 * Los motivos por los que se puede reportar a alguien.
 *
 * La lista viaja también en el detalle (`motivos`), pero se escribe aquí porque el formulario
 * necesita el texto en español y el orden en que se enseñan — y eso es de esta pantalla, no del
 * backend. `sin_avance` y `automatizado` NO están: los pone el asistente mirando el patrón de la
 * conversación, y una persona no tiene forma de saber cuántos turnos costó nada.
 */
export const MOTIVOS_REPORTE = [
  { valor: 'spam', etiqueta: 'Spam o publicidad' },
  { valor: 'abuso', etiqueta: 'Insultos o acoso' },
  { valor: 'fuera_de_tema', etiqueta: 'Nada que ver con el negocio' },
  { valor: 'contenido_indebido', etiqueta: 'Contenido indebido' },
  { valor: 'otro', etiqueta: 'Otro' },
] as const;

export type MotivoReporte = (typeof MOTIVOS_REPORTE)[number]['valor'];

/** Cómo se lee un motivo, incluidos los dos que solo pone el asistente. */
export const ETIQUETA_MOTIVO: Record<string, string> = {
  spam: 'Spam o publicidad',
  abuso: 'Insultos o acoso',
  fuera_de_tema: 'Nada que ver con el negocio',
  contenido_indebido: 'Contenido indebido',
  sin_avance: 'Mucha charla, ninguna gestión',
  automatizado: 'Mensajes repetidos en serie',
  otro: 'Otro',
};

/**
 * El conteo de reportes.
 *
 * `persona` es el número que importa: los reportes de ese contacto en el negocio, contados por su
 * identidad y no por el hilo, porque la pregunta es «¿esta persona vale la pena?».
 * `conversacion` es cuántos lleva este hilo concreto, y `mio` el motivo del reporte propio
 * — o `null` si no lo he reportado yo, que es lo que decide si el botón ofrece marcar o deshacer.
 */
export interface ReportesConversacion {
  persona: number;
  conversacion: number;
  /** Los que puso el propio asistente al ver el patrón. No bloquean nada; avisan. */
  del_asistente: number;
  mio: string | null;
  ultimo: string | null;
}

/** Un punto de la revisión «¿qué le falta al asistente para atender bien?». */
export interface PuntoPreparacion {
  clave: string;
  titulo: string;
  /** Dónde se arregla, en palabras del dueño («App del restaurante → Horarios»). */
  donde: string;
  /** `falta`: el asistente falla sin esto. `recomendado`: funciona, pero contesta «no sé». */
  estado: 'falta' | 'recomendado' | 'ok';
  por_que: string | null;
}

/** Un hallazgo del diagnóstico a fondo: qué pasa, por qué importa, dónde se arregla y con qué productos. */
export interface HallazgoDiagnostico {
  clave: string;
  titulo: string;
  estado: 'falta' | 'recomendado';
  por_que: string;
  donde: string;
  /** Cuántos casos hay en total; `detalles` trae solo los primeros. */
  total: number;
  detalles: string[];
}

/** Diagnóstico a fondo de la carta para el asistente (reglas + prueba de su buscador). */
export interface DiagnosticoAsistente {
  tipo: string | null;
  generado_en: string;
  /** false en verticales que el diagnóstico todavía no cubre (hoy solo restaurante). */
  aplica: boolean;
  hallazgos: HallazgoDiagnostico[];
  pruebas: { total: number; fallidas: number; hecha?: boolean };
  criticos: number;
  pendientes: number;
  /** Del historial (2026-11-03): cuándo se hizo y su id. */
  id_analisis?: number | null;
  creado_en?: string | null;
}

/** Un cambio que la IA propone para la carta. Es una sugerencia: nada se aplica solo. */
export interface CambioRecomendado {
  accion: 'renombrar' | 'separar' | 'describir' | 'revisar_precio' | 'ocultar' | 'otro';
  /** Nombre actual del producto (o categoría) en la carta. */
  producto: string;
  /** En `renombrar`, el nombre nuevo; en las demás, qué hacer. */
  propuesta: string;
  motivo: string;
  prioridad: 'alta' | 'media';
}

/** Recomendaciones redactadas por IA sobre la carta (fase 2 del diagnóstico). */
export interface RecomendacionesAsistente {
  aplica: boolean;
  resumen: string;
  cambios: CambioRecomendado[];
  /** Lo que solo el negocio puede contestar (precios reales, sabores…). */
  preguntas: string[];
  generado_en?: string;
  /** true si es el mismo análisis de hace un rato (la carta no cambió): no se volvió a cobrar. */
  de_cache?: boolean;
  /** Del historial (2026-11-03): cuándo se hizo y su id. */
  id_analisis?: number | null;
  creado_en?: string | null;
  /** Cuánto queda del cupo de IA del negocio después de este análisis. */
  cupo_ia?: CupoIaNegocio | null;
}

/**
 * El cupo de IA del negocio (2026-11-03): lo comparten la carga de la carta con IA y el análisis
 * del asistente. Se enseña en porcentaje: el dueño no sabe qué es un token.
 */
export interface CupoIaNegocio {
  porcentaje_usado: number;
  disponible: boolean;
  motivo: 'dia' | 'mes' | 'plataforma' | null;
}

/** Una entrada de la lista del historial de análisis. */
export interface AnalisisResumido {
  id_analisis: number;
  tipo: 'revision' | 'ia';
  creado_en: string;
  resumen: { pendientes?: number; criticos?: number; pruebas?: number; cambios?: number; preguntas?: number };
}

/** `GET /intelligence/bandeja/diagnostico/historial`. */
export interface HistorialAnalisis {
  ultima_revision: DiagnosticoAsistente | null;
  ultimo_ia: RecomendacionesAsistente | null;
  historial: AnalisisResumido[];
  cupo_ia: CupoIaNegocio | null;
}

/** Los números de una ventana del informe del asistente. */
export interface CifrasInforme {
  conversaciones: number;
  mensajes_entrantes: number;
  turnos: number;
  turnos_con_modelo: number;
  pct_con_modelo: number;
  pedidos: {
    total: number;
    de_carta: number;
    por_chat: number;
    pct_por_chat: number;
    modelo_por_pedido_carta: number | null;
    modelo_por_pedido_chat: number | null;
  };
}

/** Una acción del informe: qué pasó, por qué importa, dónde se arregla y con qué casos. */
export interface AccionInforme {
  clave: string;
  titulo: string;
  por_que: string;
  donde: string;
  detalles: string[];
}

/** Cómo le fue al asistente con las conversaciones reales (fase 3 del diagnóstico). */
export interface InformeAsistente {
  dias: number;
  desde: string;
  hasta: string;
  con_actividad: boolean;
  actual: CifrasInforme;
  anterior: CifrasInforme;
  a_persona: { total: number; esperan_respuesta_ahora: number };
  que_hacer: AccionInforme[];
  /** Gasto en IA: es de EscalApp, solo viaja al super admin. */
  costo?: {
    usd: number;
    usd_anterior: number;
    llamadas: number;
    usd_por_conversacion: number | null;
    usd_por_pedido: number | null;
    usd_proyeccion_mes: number;
  };
}

export interface PreparacionAsistente {
  tipo: string | null;
  criticos: number;
  pendientes: number;
  puntos: PuntoPreparacion[];
}

/** Un mensaje guardado que se inserta escribiendo «/atajo» (2026-11-10). */
export interface RespuestaRapida {
  id_respuesta: number;
  atajo: string;
  texto: string;
  actualizado_en?: string;
}
