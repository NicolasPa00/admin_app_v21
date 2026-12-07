/**
 * Modelos de Cobranza — el cobro de NUESTRAS mensualidades.
 *
 * Espejo de `cobranza.*` en admin_ws. Ver `admin_ws/docs/cobro-mensualidades.md`.
 *
 * ⚠️ Los importes viajan como **string** (son DECIMAL en PostgreSQL). Se tipan como
 * `string | number` a propósito, para que nadie los sume sin pasarlos por `Number()`.
 */

import { PlanConVencimiento } from '../../core/utils/estado-plan';

export type EstadoSuscripcion = 'trial' | 'activa' | 'en_gracia' | 'suspendida' | 'cancelada';
export type EstadoFactura = 'pendiente' | 'pagada' | 'fallida' | 'anulada';
export type CicloCobro = 'mensual' | 'anual';

/** Una fila de la cartera: un negocio, cómo paga y cuánto debe. */
export interface FilaCartera {
  id_suscripcion: number;
  id_negocio: number;
  negocio: string;
  email_contacto: string | null;
  id_plan: number;
  plan: string;
  ciclo: CicloCobro;
  moneda: string;
  pasarela: string;
  estado: EstadoSuscripcion;
  proximo_cobro: string | null;
  es_retenedor: boolean;
  /**
   * Mensualidad por Bre-B encendida para este cliente (`cob_suscripcion.breb_habilitado`).
   * Opcional: un backend anterior no la manda, y sin ella la pantalla no adivina.
   */
  breb_habilitado?: boolean;
  /** Hasta cuándo tiene acceso, según general.gener_negocio_plan. */
  plan_hasta: string | null;
  facturas_pendientes: number;
  deuda: string | number;
  pendiente_desde: string | null;
}

export interface Factura {
  id_factura: number;
  id_suscripcion: number;
  id_negocio: number;
  referencia: string;
  periodo_inicio: string;
  periodo_fin: string;
  moneda: string;
  subtotal: string | number;
  impuestos: string | number;
  total: string | number;
  estado: EstadoFactura;
  pasarela: string;
  fecha_pago: string | null;
  comision_pasarela: string | number;
  retencion_declarada: string | number;
  neto_recibido: string | number | null;
  medio_pago_texto: string | null;
  numero_factura: string | null;
  cufe: string | null;
  nota: string | null;
}

export interface Suscripcion {
  id_suscripcion: number;
  id_negocio: number;
  id_plan: number;
  ciclo: CicloCobro;
  moneda: string;
  pasarela: string;
  estado: EstadoSuscripcion;
  proximo_cobro: string | null;
  dia_cobro: number | null;
  reintentos: number;
  es_retenedor: boolean;
  notas: string | null;
}

export interface PasarelaDisponible {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  monedas: string[];
  soporta_recurrente: boolean;
}

/** Lo que devuelve GET /cobranza/mi-suscripcion. */
export interface ResumenCobro {
  suscripcion: Suscripcion | null;
  /** null cuando no hay precio configurado para esa moneda (el caso de Chile hasta fijarlo). */
  precio: number | null;
  facturas: Factura[];
  pasarelas: PasarelaDisponible[];
  pais: string;
  /** Mensualidad por Bre-B encendida para este negocio (`cob_suscripcion.breb_habilitado`). */
  breb_habilitado?: boolean;
}

/**
 * Ingresos de un mes. `facturado` y `neto` van separados porque su diferencia son las
 * comisiones y las retenciones — lo que descuadra el banco.
 */
export interface IngresoMes {
  mes: string;
  pagadas: number;
  pendientes: number;
  facturado: string | number;
  neto: string | number;
  comisiones: string | number;
  retenciones: string | number;
}

/**
 * El desenlace de cobrar por pasarela.
 *
 * `pendiente` **no es un fallo**: con un checkout alojado (dLocal) significa que el cobro está
 * creado y el cliente tiene que pagarlo en `urlPago`. Tratarlo como éxito sería dar por cobrado
 * lo que nadie ha pagado.
 */
export interface CobroResultado {
  estado: 'aprobada' | 'pendiente' | 'rechazada';
  factura: Factura;
  urlPago: string | null;
  mensaje?: string | null;
}

// ── Pagos del cliente (Mis pagos y portal público /pagar) ─────────────────────────────

export type CodigoPasarela = 'manual' | 'dlocal' | 'wompi';

/** Una línea del cobro: el plan, o uno de los complementos. La suma es el total. */
export interface LineaFactura {
  tipo: 'plan' | 'complemento';
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

export interface FacturaPendiente {
  id_factura?: number; // no viaja en el portal público: allí se paga por referencia
  referencia: string;
  periodo_inicio: string;
  periodo_fin: string;
  total: number;
  moneda: string;
  /**
   * `renovacion` compra el mes siguiente. `ajuste` es la diferencia por subir de plan a mitad de
   * ciclo: se paga una vez, entra de inmediato y **no mueve la fecha de vencimiento**.
   */
  tipo?: 'renovacion' | 'ajuste';
  /**
   * El plan que cobra ESTA factura, que puede no ser el que el negocio tiene hoy: quien pidió
   * subir de plan tiene un cobro por el plan nuevo mientras sigue usando el viejo. Titular el
   * cobro con el plan de la suscripción mostraba el nombre de un plan con el precio de otro.
   */
  plan?: string;
  lineas?: LineaFactura[];
  /**
   * Hay un pago Bre-B de esta factura ya recibido (cobro PAGADO) que todavía no se aplicó a la
   * mensualidad. Mientras tanto no se ofrece pagarla otra vez. Ausente en un backend anterior.
   */
  breb_pagado_sin_aplicar?: boolean;
}

/**
 * Estado de la factura electrónica de un pago (`facturacion.fe_documento.estado`). Solo
 * `ACEPTADO` y `CONTINGENCIA` son ya una factura que se puede mandar por correo.
 */
export type EstadoFacturaElectronica =
  | 'PENDIENTE_DATOS'
  | 'EN_COLA'
  | 'ENVIANDO'
  | 'ACEPTADO'
  | 'CONTINGENCIA'
  | 'RECHAZADO'
  | 'ERROR'
  | 'ANULADO';

/**
 * Un pago YA HECHO: la fila del historial de «Mis pagos» (`GET /cobranza/mis-pagos`).
 *
 * No trae `comision_pasarela`, `retencion_declarada` ni `neto_recibido`: son nuestra conciliación,
 * no un dato del cliente, y el backend no los manda a propósito.
 *
 * `numero_factura` y `cufe` vienen llenos solo cuando ese pago ya tiene factura electrónica
 * nuestra aceptada. Mientras estén vacíos, el documento es un **comprobante**.
 *
 * `factura_electronica_estado` es el de la factura electrónica del pago (desde 2026-11-14 cada
 * mensualidad pagada se factura sola), o `null` si el pago no tiene: es lo que decide si se
 * ofrece «Enviar factura electrónica». El comprobante ya no se manda por correo.
 */
export interface PagoRealizado {
  id_factura: number;
  referencia: string;
  id_negocio: number;
  negocio: string;
  tipo: 'renovacion' | 'ajuste';
  /** El plan que cobró ESE pago, que puede no ser el que el negocio tiene hoy. */
  plan: string | null;
  periodo_inicio: string;
  periodo_fin: string;
  total: number;
  moneda: string;
  /** Instante del pago (timestamp de pared Bogotá). `null` en facturas antiguas sin registrar. */
  fecha_pago: string | null;
  pasarela: CodigoPasarela;
  /** Lo que se teclea en un pago manual («Transferencia Bancolombia 9348»). Manda si existe. */
  medio_pago_texto: string | null;
  numero_factura: string | null;
  cufe: string | null;
  /** Opcionales: un backend anterior al 2026-11-23 no los manda (= sin factura que enviar). */
  factura_electronica_estado?: EstadoFacturaElectronica | null;
  factura_electronica_numero?: string | null;
  lineas: LineaFactura[];
}

/** Lo que responde mandar la factura electrónica de un pago por correo. */
export interface EnvioFacturaElectronica {
  /** `false` = entorno sin SMTP (desarrollo): no se mandó nada y la pantalla no debe decir que sí. */
  enviado: boolean;
  email: string;
  /** El número de la factura que se mandó («EA142»). */
  numero: string;
}

/** Un plan que el cliente puede elegir y pagar. Los gratuitos no llegan aquí. */
export interface PlanDisponible {
  id_plan: number;
  /** Código estable de `gener_plan`: por él se agrupan los planes en la pantalla (nunca por nombre). */
  codigo?: string | null;
  nombre: string;
  descripcion: string | null;
  precio: number;
  moneda: string;
  ciclo: CicloCobro;
  /** Marca del catálogo para destacar el plan al contratar el primero. Hoy el backend no la manda. */
  recomendado?: boolean;
}

/**
 * Lo que devuelve cambiar de plan o de complementos. `aplica` dice qué pasó:
 *   'ajuste'      → sube: hay un cobro nuevo por la diferencia de los días que faltan, y el
 *                   cambio entra al pagarlo (sin mover el vencimiento)
 *   'renovacion'  → baja o cuesta lo mismo: no se cobra nada hoy y entra al renovar
 *   'sin_cambios' → pidió lo que ya tiene; si había algo pendiente, se canceló
 */
export interface CambioDePlan {
  aplica: 'ajuste' | 'renovacion' | 'sin_cambios' | 'primer_plan';
  cambio?: boolean;
  mensaje?: string;
  referencia?: string | null;
  id_factura?: number;
  total?: number | null;
  moneda?: string;
  /** Lo que pasará a costar al mes cuando el cambio esté aplicado. */
  precio_mensual?: number;
  /** Qué parte del ciclo queda por delante, de 0 a 1. Es lo que multiplica la diferencia. */
  proporcion_restante?: number;
}

/** Un complemento del catálogo con lo que este negocio tiene y lo que dejó pedido. */
export interface ComplementoCliente {
  id_complemento: number;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  amplia: 'usuarios' | 'cajas' | null;
  cantidad_maxima: number;
  precio: number;
  /** Lo que tiene activo hoy (lo que amplía sus límites). */
  cantidad: number;
  /** Lo que se le cobra: la diferencia con `cantidad` es cortesía. */
  cantidad_facturable: number;
  /** Lo pedido y aún no pagado. `null` = no hay nada pendiente. */
  cantidad_solicitada: number | null;
  cortesia: number;
  subtotal: number;
}

export interface ComplementosDelNegocio {
  moneda: string;
  ciclo: CicloCobro;
  tiene_suscripcion: boolean;
  complementos: ComplementoCliente[];
  total_mensual: number;
  limites: {
    plan: string;
    usuarios: { incluidos: number | null; adicionales: number; total: number | null };
    cajas: { incluidos: number | null; adicionales: number; total: number | null };
  } | null;
}

/**
 * Vista previa de lo que valdría al mes un plan con unos complementos
 * (`POST /cobranza/negocios/:id/total-mensual`). La cuenta la hace el backend, la misma que decide
 * si un cambio sube o baja: la pantalla no lleva su propia aritmética de precios.
 */
export interface TotalMensual {
  moneda: string;
  ciclo: CicloCobro;
  /** Lo que vale el plan solo. Cero en la prueba y sin plan. */
  precio_plan: number;
  /** Cada complemento con lo que SE COBRA de él y lo que suma. */
  complementos: { codigo: string; precio: number; cantidad_facturable: number; subtotal: number }[];
  total: number;
}

/** Un negocio que el usuario administra, con lo que debe y cómo puede pagarlo. */
export interface CobroNegocio {
  id_negocio?: number;
  negocio: string;
  /** `null` mientras el negocio no tiene plan (ver `sin_plan`). */
  plan: string | null;
  /**
   * El negocio no tiene ni suscripción de cobro ni ningún plan vigente. Es el único caso en que
   * «Mis pagos» ofrece elegir un PRIMER plan en vez de cambiar el que ya tiene.
   */
  sin_plan?: boolean;
  /**
   * El negocio está en su prueba gratuita de 30 días: `plan` dice «Prueba gratuita» y la vigencia
   * es la de la prueba, no la de un plan pagado.
   */
  es_prueba?: boolean;
  /** Plan que está pagando hoy. */
  id_plan?: number;
  ciclo?: CicloCobro;
  /** Plan elegido y aún no pagado: manda sobre `plan` en el próximo cobro. */
  id_plan_solicitado?: number | null;
  plan_solicitado?: string | null;
  /** Planes entre los que puede cambiar, con precio en su moneda. */
  planes?: PlanDisponible[];
  estado?: EstadoSuscripcion;
  moneda?: string;
  /**
   * Vigencia del plan del negocio (solo con sesión; el portal público no la recibe). Es la que
   * dice si está al día — no `estado`, que es de la suscripción de cobro y no ve el vencimiento.
   */
  vigencia?: PlanConVencimiento | null;
  facturas: FacturaPendiente[];
  pasarelas: PasarelaElegible[];
  /** Usuarios y cajas extra: lo contratado, lo pedido y lo que suma al cobro. */
  complementos?: ComplementosDelNegocio;
  /**
   * Puede pagar su mensualidad por Bre-B (sin comisión). Lo decide el backend: Colombia, el super
   * admin la encendió para este cliente (`breb_habilitado`) y la cuenta de EscalApp tiene llave.
   */
  breb?: boolean;
  /**
   * Retiene en la fuente (persona jurídica): paga menos que el total, así que no puede usar el
   * Bre-B automático, que exige el monto exacto. `null` si el negocio aún no tiene suscripción.
   */
  es_retenedor?: boolean | null;
}

/** Estado de un cobro Bre-B (`platform.pago_cobro.estado`). */
export type EstadoCobroBreb = 'PENDIENTE' | 'PAGADO' | 'VENCIDO' | 'CANCELADO' | 'REVISAR';

/**
 * Un pago de la mensualidad por Bre-B (`POST /cobranza/breb`, `GET /cobranza/breb/:id`).
 *
 * `monto` es lo que hay que transferir, EXACTO: puede ser unos pesos menos que `total_facturas`
 * cuando chocó con otro cobro pendiente del mismo valor (así se distingue quién pagó). `qr` es el
 * QR Bre-B de la cuenta de EscalApp, sin monto. `aplicado` llega un instante después de `PAGADO`,
 * cuando el pago ya se convirtió en días de servicio.
 */
export interface PagoBreb {
  id_cobro: number;
  estado: EstadoCobroBreb;
  monto: number;
  total_facturas: number;
  vence_en: string;
  id_facturas: number[];
  referencias: string[];
  aplicado: boolean;
  /**
   * Por qué se canceló (solo en CANCELADO): `TOTAL_CAMBIO` = el total de sus facturas cambió (pasó
   * a anual, volvió a mensual, cambió de plan); la pantalla prepara otro sin asustar al usuario.
   * `OTRAS_FACTURAS` = se pidió uno con otro juego de facturas.
   */
  motivo_cancelacion?: 'TOTAL_CAMBIO' | 'OTRAS_FACTURAS' | string | null;
  llave: string | null;
  titular: string | null;
  qr: string | null;
}

/**
 * Una pasarela entre las que el cliente elige.
 *
 * `recomendada` la calcula el BACKEND a partir del país del negocio (Wompi en Colombia, dLocal
 * fuera). No se deduce aquí: el frontend no conoce el país, y duplicar la regla es garantizar que
 * un día digan cosas distintas.
 */
export interface PasarelaElegible {
  codigo: CodigoPasarela;
  nombre: string;
  recomendada?: boolean;
}

/**
 * Lo que devuelve iniciar un pago: o un link al checkout de la pasarela, o las instrucciones de
 * transferencia. Nunca un «pagado»: eso lo confirma la pasarela después.
 */
export interface InicioPago {
  estado: 'aprobada' | 'pendiente' | 'rechazada';
  pasarela: CodigoPasarela;
  referencia: string;
  total: number;
  moneda: string;
  urlPago: string | null;
  /**
   * Id de la transacción en la pasarela. Se guarda antes de salir al checkout para poder
   * confirmar la vuelta: Wompi la devuelve en la URL (`?id=`), pero dLocal no devuelve nada.
   */
  idExterno?: string | null;
  instrucciones?: string;
  mensaje?: string | null;
}

/** Lo que se teclea al confirmar una transferencia. Nada de esto se calcula: se constata. */
export interface PagoManual {
  fecha_pago?: string | null;
  medio_pago_texto?: string | null;
  comision_pasarela?: number;
  retencion_declarada?: number;
  numero_factura?: string | null;
  nota?: string | null;
}

/**
 * Un complemento en la ficha de un negocio, tal como lo edita el super-admin.
 *
 * Dos cantidades y no una: `cantidad` es lo que el negocio **puede usar** y
 * `cantidad_facturable` lo que se le **cobra**. La diferencia (`cortesia`) es la vía para
 * regularizar a un cliente que ya venía usando más de lo que su plan incluye sin cobrarle de
 * golpe algo que nunca pactó.
 */
export interface ComplementoNegocio {
  id_complemento: number;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  amplia: string | null;
  cantidad_maxima: number;
  precio: number;
  cantidad: number;
  cantidad_facturable: number;
  cortesia: number;
  subtotal: number;
}

export interface LimiteRecurso {
  incluidos: number | null;
  adicionales: number;
  total: number | null;
}

export interface LimitesNegocio {
  id_plan: number;
  plan: string;
  usuarios: LimiteRecurso;
  cajas: LimiteRecurso;
}

export interface ComplementosDeNegocio {
  moneda: string;
  ciclo: string;
  tiene_suscripcion: boolean;
  complementos: ComplementoNegocio[];
  total_mensual: number;
  limites: LimitesNegocio | null;
}

/**
 * Lo que el backend cobraría por un cambio, sin hacerlo (`GET /cobranza/mi-plan/simular`).
 * `total` solo viene cuando hay un cobro de ajuste; en los demás casos es `null`.
 */
export interface SimulacionCambio {
  aplica: 'ajuste' | 'renovacion' | 'sin_cambios' | 'primer_plan';
  total: number | null;
  moneda: string | null;
  dias_restantes: number;
  proporcion_restante: number | null;
}

/**
 * Lo que responde `POST /cobranza/conciliar-pendientes`: los pagos que la pasarela ya tenía
 * aprobados y que acaban de aplicarse (`aplicados`), y cuántos intentos de pago siguen sin
 * resolverse (`pendientes`).
 */
export interface ConciliacionPagos {
  aplicados: Array<{ id_negocio: number; referencia: string }>;
  pendientes: number;
}

/**
 * Pago automático — el débito mensual OPCIONAL con tarjeta (o Nequi) guardada en Wompi.
 * `GET /admin/cobranza/pago-automatico?id_negocio=N`.
 */
export interface PagoAutomatico {
  /** Se puede activar en este negocio (Colombia, plan con vencimiento, no retenedor). */
  disponible: boolean;
  motivo_no_disponible: { code: string; texto: string } | null;
  activo: boolean;
  metodo: {
    /** «Visa ···4242», listo para mostrar. */
    descripcion: string;
    tipo: 'CARD' | 'NEQUI' | string;
    marca: string | null;
    ultimos4: string | null;
    mes_exp: number | null;
    anio_exp: number | null;
    autorizado_en: string | null;
  } | null;
  /** Día en que el cobro automático intentará cobrar (YYYY-MM-DD). */
  proximo_cobro: string | null;
  estado_suscripcion: EstadoSuscripcion | null;
  /** Cobros automáticos fallidos seguidos (se reintenta cada 3 días). */
  reintentos: number;
  plan_vence: string | null;
  /** Solo al activar: si debía, se intentó cobrar en el acto. */
  cobro_inmediato?: {
    estado: 'aprobada' | 'rechazada' | 'pendiente' | 'error';
    mensaje: string | null;
  } | null;
}

/** Lo que el navegador necesita para abrir el widget de Wompi y pedir las dos aceptaciones. */
export interface TerminosPagoAutomatico {
  llave_publica: string;
  acceptance_token: string;
  permalink: string | null;
  personal_auth_token: string;
  personal_permalink: string | null;
}
