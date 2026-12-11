/**
 * Portal del contador (F0) — contratos de `GET /admin/contador/*`.
 *
 * Fuente: plan del portal, §5.4 (contratos) y §5.5 (reglas). Todo es de solo lectura y el rango
 * siempre es un mes (`periodo` = `YYYY-MM`). Los importes llegan como número (pesos).
 */

export type NivelAlerta = 'ROJO' | 'AMBAR' | 'INFO';
export type Semaforo = 'ROJO' | 'AMBAR' | 'VERDE';

export type CodigoAlerta =
  | 'DOC_RECHAZADOS'
  | 'DOC_ERROR'
  | 'DOC_PENDIENTE_DATOS'
  | 'DOC_PRUEBAS'
  | 'FE_AVISO'
  | 'CAJA_DIFERENCIA'
  | 'CAJA_ABIERTA_VIEJA'
  | 'FISCAL_INCOMPLETO'
  | 'COMPRAS_SIN_ADJUNTO'
  /** Gastos «Nómina» y nómina electrónica en el mismo periodo (2026-12-10): solo informa. */
  | 'NOMINA_DOBLE_CONTEO'
  | 'FACTURA_PEDIDA_SIN_DOCUMENTO'
  | 'SIN_DATOS';

export interface AlertaEmpresa {
  codigo: CodigoAlerta | string;
  nivel: NivelAlerta;
  cantidad?: number | null;
  /** Texto ya redactado por el servidor (se muestra tal cual). */
  texto: string;
}

export interface FiscalEmpresa {
  numero_documento: string | null;
  dv: string | null;
  razon_social: string | null;
  regimen: string | null;
  responsable_iva: boolean;
  responsable_inc: boolean;
  completo: boolean;
}

export interface FeEmpresa {
  configurada: boolean;
  estado: string | null;
  ambiente: string | null;
}

export interface CifrasEmpresa {
  ventas_cobradas: number;
  propina: number;
  pedidos: number;
  /** Solo documentos de PRODUCCIÓN (los de PRUEBAS no tienen validez fiscal). */
  documentado: number;
  /**
   * Lo documentado sin la propina que la factura lleva como recargo: es lo que se compara con
   * `ventas_cobradas`, que no la incluye. Opcional por compatibilidad con un servidor anterior.
   */
  documentado_sin_propina?: number;
  documentos: number;
  /** Documentos válidos del ambiente de PRUEBAS en el periodo (no cuentan como documentado). */
  documentos_prueba?: number;
  compras: number;
  compras_n: number;
  /** `false` en módulos distintos de RESTAURANTE: ventas y compras no se leen en F0. */
  soportado: boolean;
  /** Compras y gastos se registran en el libro propio del portal en CUALQUIER módulo. */
  compras_soportado?: boolean;
  /** Gastos: caja del restaurante, cartera de EscalApp y el libro propio del portal. */
  gastos_soportado?: boolean;
  /** Gastos del periodo (caja si está encendida, EscalApp y portal). Opcional: servidor anterior. */
  gastos?: number;
  gastos_n?: number;
  /** Documentos soporte (DS) válidos de producción emitidos en el periodo, y su total. */
  soporte_n?: number;
  soporte_total?: number;
  /**
   * De esos DS, los SUELTOS (sin compra ni gasto detrás), netos de sus notas de ajuste: son los
   * que se restan aparte. Los DS sobre una compra o un gasto ya están dentro de compras y gastos.
   */
  soporte_suelto_n?: number;
  soporte_suelto_total?: number;
  /** DS sueltos que aún no dicen si son compra o gasto. */
  soporte_sin_clasificar_n?: number;
  /** Cobrado − compras − gastos − DS sueltos. `null` si el módulo no lee ventas. Indicativo. */
  resultado_indicativo?: number | null;
}

/**
 * Una empresa del portal. Si el servidor no pudo leer sus cifras, la manda igual con `nombre`,
 * `modulo`, `fe` y `cifras` en `null` y una alerta `SIN_DATOS`: la lista no se cae por una.
 */
export interface Empresa {
  id_negocio: number;
  nombre: string | null;
  /** Logo del negocio (ruta `/uploads/...` que sirve la API) o null. */
  logo_url?: string | null;
  /** `false` solo lo ve el super admin: el plan del negocio no trae el portal. */
  portal_contador?: boolean;
  modulo: string | null;
  rol: string | null;
  fiscal: FiscalEmpresa | null;
  fe: FeEmpresa | null;
  cifras: CifrasEmpresa | null;
  alertas: AlertaEmpresa[];
  semaforo: Semaforo;
}

export interface EmpresasRespuesta {
  periodo: string;
  empresas: Empresa[];
  /** Cuántas empresas ligadas no se listan porque su plan no trae el portal. */
  sin_portal?: number;
}

export type TipoDocumentoFe = 'FV' | 'NC' | 'ND' | 'POS' | 'NAP';

export interface ConteoTotal {
  n: number;
  total: number;
}

export interface EmpresaResumen extends Empresa {
  /** El rango de días pedido; null si se miró un mes entero. */
  rango?: RangoDias | null;
  desglose_fe?: {
    por_tipo: Partial<Record<TipoDocumentoFe, ConteoTotal>>;
    impuestos: { iva: number; inc: number; otros: number };
  } | null;
  caja?: { cierres: number; con_diferencia: number; abiertas_viejas: number } | null;
  compras?: { total: number; n: number; sin_adjunto: number } | null;
  gastos?: { total: number; n: number; por_origen: Partial<Record<OrigenGasto, number>> } | null;
  soporte?: { n: number; total: number } | null;
  /** «Ingresos − gastos» indicativo: NO es el estado de resultados. */
  resultado?: ResultadoIndicativo | null;
}

export interface ResultadoIndicativo {
  indicativo: true;
  disponible: boolean;
  ventas_cobradas: number;
  compras: { total: number; caja: number; portal: number };
  gastos: { total: number; por_origen: Partial<Record<OrigenGasto, number>> };
  /** DS sueltos del periodo, netos de sus notas de ajuste (opcional: servidor anterior). */
  soporte_suelto?: SoporteSuelto;
  valor: number | null;
}

export interface SoporteSuelto {
  n: number;
  total: number;
  compras: number;
  gastos: number;
  sin_clasificar: number;
  n_sin_clasificar: number;
}

// ── Reportes por tercero, categoría y proveedor ─────────────

/** Una fila agrupada (por tercero o por proveedor). */
export interface GrupoReporte {
  tercero: string;
  documento: string | null;
  sin_tercero: boolean;
  n: number;
  n_compras: number;
  n_gastos: number;
  /** Cuántos de esos registros son documentos soporte sueltos. */
  n_soporte?: number;
  subtotal: number;
  impuesto: number;
  total: number;
  efectivo: number;
  n_efectivo: number;
  con_fe: number;
  con_ds: number;
  sin_soporte: number;
}

export interface GrupoCategoria {
  categoria: string;
  n: number;
  subtotal: number;
  impuesto: number;
  total: number;
  efectivo: number;
  sin_soporte: number;
  porcentaje: number;
}

export interface ReportesContador {
  periodo: string;
  rango: { desde: string; hasta: string } | null;
  soportado: boolean;
  con_caja?: boolean;
  por_tercero: GrupoReporte[];
  por_categoria: GrupoCategoria[];
  compras_por_proveedor: GrupoReporte[];
  totales: {
    n: number;
    subtotal: number;
    impuesto: number;
    total: number;
    efectivo: number;
    sin_soporte: number;
    compras: number;
    gastos: number;
    /** De compras + gastos, lo que viene de documentos soporte sueltos. */
    soporte?: number;
    /** DS sueltos sin clasificar (van a gastos, «Doc. soporte sin clasificar»). */
    soporte_sin_clasificar?: number;
  };
}

// ── Ventas y caja ──────────────────────────────────────────

export interface VentaDia {
  dia: string;
  pedidos: number;
  venta_bruta: number;
  descuentos: number;
  domicilios: number;
  venta_neta: number;
  propina: number;
  cancelados_n: number;
  cancelados_total: number;
  cuentas_abono: number;
  cuentas_cargo: number;
  /** Ventas del día sin factura ni POS válido, y cuánto suman. */
  sin_documento_n?: number;
  sin_documento_total?: number;
}

export interface ImpuestoEstimadoFila {
  dia: string;
  codigo: string;
  tarifa: number;
  neto: number;
  base: number;
  impuesto: number;
}

export interface MedioDia {
  dia: string;
  medio: string;
  es_cuenta: boolean;
  valor: number;
}

export interface CierreCaja {
  id_caja: number;
  punto: string | null;
  estado?: 'ABIERTA' | 'CERRADA';
  apertura: string;
  cierre: string | null;
  monto_apertura: number;
  /** Lo esperado en el cuadre total (todas las formas de pago). `null` si sigue abierta. */
  monto_cierre: number | null;
  /** Lo que contó el cajero. */
  monto_reportado: number | null;
  /** Contado − esperado. `null` si no se contó. */
  diferencia: number | null;
  solo_efectivo: boolean;
  /** Lo esperado cuando el cuadre es solo del efectivo. */
  esperado_efectivo: number | null;
  ingresos: number;
  egresos: number;
}

export interface EgresoCaja {
  fecha: string;
  id_caja: number;
  concepto: string | null;
  monto: number;
  medio: string | null;
  ligado_a_pedido: boolean;
}

/** Un rango de días ('AAAA-MM-DD', ambos incluidos) pedido a mano; manda sobre el mes. */
export interface RangoDias {
  desde: string;
  hasta: string;
}

/** Una venta cerrada que NO tiene factura ni tiquete POS válido (Ventas y caja → «Sin documento»). */
export interface VentaSinDocumento {
  id_orden: number;
  numero_orden: string;
  tipo_pedido: 'MESA' | 'LLEVAR' | 'DOMICILIO' | string;
  fecha_cierre: string;
  total: number;
  propina: number;
  medios: string | null;
  cajero: string | null;
  /** Estado del documento que existe pero no vale (`PRUEBAS` si es del ambiente de pruebas); null = ninguno. */
  documento_estado: string | null;
  /** En cola, enviándose o esperando los datos del comprador: puede resolverse solo. */
  en_proceso: boolean;
  /** Se puede borrar DEFINITIVAMENTE desde el portal (el servidor lo vuelve a comprobar). */
  borrable?: boolean;
  /** Por qué no: tiene o tuvo factura electrónica de producción, o tocó fiado o tiquetera. */
  no_borrable?: 'DOCUMENTO' | 'CUENTA' | null;
  /**
   * ¿Pidió factura el cajero? (seguro de las facturas pedidas, 2026-12-09). `SIN_DATO` = cobrada
   * antes del seguro o desde una app que no mandó la casilla. Opcional: backends anteriores no la traen.
   */
  categoria?: CategoriaFactura;
  /** Se pidió y no existe NINGÚN documento: la alerta roja. */
  pedida_sin_documento?: boolean;
  motivo?: string | null;
  /** Por qué no se creó, ya redactado por el servidor. */
  motivo_texto?: string | null;
  intentos?: number;
}

/** Lo que se decidió de la factura al cobrar. */
export type CategoriaFactura = 'PEDIDA' | 'SIN_FACTURA' | 'SIN_DATO';

export interface ConteoCategoriaFactura {
  n: number;
  total: number;
  sin_ningun_documento: number;
}

/** Respuesta de POST …/ventas/:id_orden/borrar. */
export interface PedidoBorrado {
  id_orden: number;
  numero_orden: string;
  total: number;
  movimientos_borrados: number;
  /** Lo que el pedido dejaba neto en la caja y desapareció de ella. */
  monto_caja: number;
}

/** Respuesta de POST …/ventas/borrar («Borrar seleccionados»). */
export interface PedidosBorrados {
  borrados: PedidoBorrado[];
  /** Los que no se pudieron (turno abierto, último número, ya borrado…), con el motivo del servidor. */
  fallidos: { id_orden: number; code: string; mensaje: string }[];
  total: number;
  monto_caja: number;
}

export interface VentasSinDocumentoContador {
  soportado: boolean;
  fe_configurada?: boolean;
  rango?: RangoDias | null;
  items: VentaSinDocumento[];
  pagina: number;
  por_pagina: number;
  total: number;
  totales: { n: number; total: number; propina: number };
  ventas_en_rango?: number;
  documentadas_en_rango?: number;
  /** Ventas de $0 sin documento: no se facturan a propósito y no están en `items` (2026-12-09). */
  en_cero?: { n: number };
  /** Esta persona ve el botón «Borrar» (CONTADOR o ADMINISTRADOR, en un negocio que EscalApp habilitó). */
  puede_borrar?: boolean;
  /** El filtro de categoría aplicado (null = todas). */
  categoria?: CategoriaFactura | null;
  /** Cuántas de cada categoría (sin el filtro de categoría). */
  por_categoria?: Record<CategoriaFactura, ConteoCategoriaFactura> | null;
  /** Primer cobro con la decisión guardada: lo anterior es «sin dato». */
  seguro_desde?: string | null;
}

export interface FiltrosVentasSinDocumento {
  periodo: string;
  desde?: string;
  hasta?: string;
  /** Un solo día ('AAAA-MM-DD'). */
  dia?: string;
  /** Solo una categoría de factura (seguro de las facturas pedidas). */
  categoria?: CategoriaFactura;
  pagina?: number;
  por_pagina?: number;
}

export interface VentasContador {
  soportado: boolean;
  rango?: RangoDias | null;
  fe_configurada?: boolean;
  dias?: VentaDia[];
  impuesto_estimado?: ImpuestoEstimadoFila[];
  medios?: MedioDia[];
  cierres?: CierreCaja[];
  egresos?: EgresoCaja[];
  totales?: {
    pedidos: number;
    venta_neta: number;
    propina: number;
    egresos: number;
    sin_documento_n?: number;
    sin_documento_total?: number;
  };
}

// ── Documentos electrónicos ────────────────────────────────

export type EstadoDocumentoFe =
  | 'PENDIENTE_DATOS'
  | 'EN_COLA'
  | 'ENVIANDO'
  | 'ACEPTADO'
  | 'RECHAZADO'
  | 'ERROR'
  | 'ANULADO'
  | 'CONTINGENCIA';

export interface DocumentoFe {
  id: string;
  tipo: TipoDocumentoFe;
  numero: string | null;
  cufe: string | null;
  fecha: string;
  fecha_validacion: string | null;
  comprador: { nombre: string | null; documento: string | null } | null;
  subtotal: number;
  impuestos: number;
  total: number;
  estado: EstadoDocumentoFe;
  /** `PRUEBAS` = sin validez fiscal (set de habilitación, negocios demo). */
  ambiente?: 'PRUEBAS' | 'PRODUCCION' | string | null;
  ultimo_error: string | null;
  // --- Portal del contador: EMISION-FV-NOTAS (ADR-034 Enmienda 1) ---
  /** `MANUAL` = factura manual del portal; si no, la vertical de donde salió (RESTAURANTE…). */
  origen?: string | null;
  concepto_nota?: string | null;
  /** La factura que corrige (notas). */
  referencia?: string | null;
  /** La factura ya tiene su nota crédito de anulación total. */
  anulada_con_nota?: boolean;
  /** La nota crédito ACEPTADA que anula toda la factura (para «Anulada con nota crédito NC1»). */
  nota_anulacion?: { numero: string | null } | null;
  /** Notas crédito ACEPTADAS parciales: cuántas, por cuánto y la última. */
  notas_parciales?: { n: number; total: number; ultimo_numero: string | null } | null;
  /** Un cobro de $0 que nunca llegó a la DIAN (ERROR sin número): se puede descartar. */
  descartable?: boolean;
  /** Solo lo emitido por una persona desde el portal. */
  emitido_por?: { nombre: string | null; modo: 'LIGADO' | 'PROPIO' | 'ADMIN' } | null;
  correo_comprador?: string | null;
  // --- fin EMISION-FV-NOTAS ---
}

export interface DocumentosContador {
  configurada?: boolean;
  /** El rango de días que se aplicó, si se pidió uno (manda sobre el mes). */
  rango?: { desde: string; hasta: string } | null;
  items: DocumentoFe[];
  pagina?: number;
  por_pagina?: number;
  total?: number;
  conteo_por_estado?: Partial<Record<EstadoDocumentoFe, number>>;
}

export interface FiltrosDocumentos {
  periodo: string;
  /** Rango de días ('AAAA-MM-DD', ambos incluidos): si viene, manda sobre `periodo`. */
  desde?: string;
  hasta?: string;
  tipo?: TipoDocumentoFe | '';
  estado?: EstadoDocumentoFe | '';
  q?: string;
  pagina?: number;
  por_pagina?: number;
}

// ── Compras ────────────────────────────────────────────────

export type FiltroCompras = 'todas' | 'sin_adjunto' | 'con_adjunto' | 'efectivo' | 'sin_medio';

/** Cómo se pagó: `SIN_MEDIO` = la compra no tiene método de pago (no se asume efectivo). */
export type MedioTipo = 'EFECTIVO' | 'BANCARIZADO' | 'SIN_MEDIO';

/** De dónde sale una compra de la lista: la caja del negocio o el libro propio del portal. */
export type OrigenCompra = 'caja' | 'portal';

export interface CompraContador {
  id: number;
  /** `caja` (la registró el negocio) o `portal` (la registró la contadora). Sin dato = caja. */
  origen?: OrigenCompra;
  /** El id del registro del portal (para corregirlo, anularlo o hacerle su documento soporte). */
  id_registro?: number | null;
  fecha: string;
  proveedor: string | null;
  identificacion: string | null;
  referencia: string | null;
  subtotal: number;
  descuento: number;
  impuesto_registrado: number;
  total: number;
  medio_pago: string | null;
  /** Clasificación del medio (art. 771-5 ET). */
  medio_tipo?: MedioTipo;
  /** Código DIAN del medio de pago, si el método lo tiene. */
  medio_dian?: string | null;
  /** `NO_APLICA`: los registros del portal no llevan adjunto. */
  adjunto: 'CON_ADJUNTO' | 'SIN_ADJUNTO' | 'NO_APLICA';
  adjunto_url: string | null;
  estado: 'REGISTRADA' | 'ANULADA';
  // Solo en los registros del portal:
  id_tercero?: number | null;
  concepto?: string | null;
  categoria?: string | null;
  forma_pago?: FormaPagoRegistro;
  con_factura_electronica?: boolean;
  cufe?: string | null;
  motivo_anulacion?: string | null;
  /** El proveedor es «Consumidor final / Otros»: no lleva documento soporte. */
  tercero_generico?: boolean;
  /** La registró el negocio en su pantalla de Compras (las de `caja`). */
  registrado_por_negocio?: boolean;
}

export interface TotalesCompras {
  subtotal: number;
  descuento: number;
  impuesto_registrado: number;
  total: number;
  n: number;
  sin_adjunto: number;
}

export interface ComprasContador {
  soportado: boolean;
  /** `false` si el módulo del negocio no tiene caja propia: solo salen los registros del portal. */
  con_caja?: boolean;
  items: CompraContador[];
  pagina?: number;
  por_pagina?: number;
  total?: number;
  totales?: TotalesCompras;
}

export interface FiltrosCompras {
  periodo: string;
  desde?: string;
  hasta?: string;
  filtro?: FiltroCompras;
  q?: string;
  pagina?: number;
  por_pagina?: number;
}

// ── Pagos en efectivo (art. 771-5 ET) ─────────────────────

export type SemaforoEfectivo = 'VERDE' | 'AMARILLO' | 'ROJO';

export interface LimiteEfectivo {
  tope: number;
  usado: number;
  /** usado / tope (1 = en el límite; puede pasar de 1). */
  proporcion: number;
}

export interface ProveedorEfectivo {
  id_proveedor: number | null;
  proveedor: string | null;
  identificacion: string | null;
  total: number;
  efectivo: number;
  n_efectivo: number;
  mayor_efectivo: number;
  sobre_100_uvt: number;
}

export interface PagoSobre100Uvt {
  id: number;
  origen?: OrigenCompra;
  fecha: string;
  proveedor: string | null;
  identificacion: string | null;
  referencia: string | null;
  total: number;
}

export interface InformeEfectivo {
  anio: number;
  soportado: boolean;
  /** El backend suma los egresos de caja solo si el interruptor `CONTADOR_EGRESOS_CAJA` está encendido. */
  incluye_gastos_caja?: boolean;
  /** `null` si ese año no tiene UVT cargada: el informe sale sin límites en pesos. */
  uvt: number | null;
  fuente_uvt?: string | null;
  totales: {
    compras: number;
    gastos_caja: number;
    pagado: number;
    efectivo: number;
    /** Cuánto del efectivo viene de compras y cuánto de gastos registrados. */
    efectivo_compras?: number;
    efectivo_gastos?: number;
    /** Gastos que la contadora registró en el portal (aparte de los de caja). */
    gastos_portal?: number;
    /** Gastos que el restaurante anotó en su pestaña «Gastos» (desde 2026-12-09). */
    gastos_negocio?: number;
    bancarizado: number;
    sin_medio: number;
    n_sin_medio: number;
    porcentaje_efectivo: number;
  };
  limites: {
    porcentaje: LimiteEfectivo & { tope_pct: number };
    uvt_100000: LimiteEfectivo;
  };
  pagos_sobre_100_uvt: {
    umbral: number;
    n: number;
    total: number;
    filas: PagoSobre100Uvt[];
  };
  proveedores: ProveedorEfectivo[];
  semaforo: SemaforoEfectivo;
  avisos: string[];
  nota: string;
}

// ── Gastos (de caja del restaurante y de EscalApp) ─────────

/**
 * De dónde sale un gasto: egreso de la `caja` del restaurante, lo que el restaurante anotó en su
 * pestaña «Gastos» de Compras y gastos (`negocio`, desde 2026-12-09), la cartera de `escalapp`, o lo
 * que la contadora registró en el `portal`.
 */
export type OrigenGasto = 'caja' | 'negocio' | 'escalapp' | 'portal';
/** Lo que se pide a la lista de gastos: un origen o `todos` (el predeterminado). */
export type FiltroOrigenGasto = OrigenGasto | 'todos';

/** Cómo se pagó un registro del portal. */
export type FormaPagoRegistro = 'CONTADO' | 'CREDITO';

/** Categorías de un gasto registrado en el portal (las fija el servidor). */
export type CategoriaGasto =
  | 'ARRIENDO'
  | 'NOMINA'
  | 'SERVICIOS_PUBLICOS'
  | 'MANTENIMIENTO'
  | 'TRANSPORTE'
  | 'ASEO_PAPELERIA'
  | 'PUBLICIDAD'
  | 'HONORARIOS'
  | 'IMPUESTOS_TASAS'
  | 'BANCARIOS'
  | 'OTROS';

export interface GastoContador {
  id: number;
  origen: OrigenGasto;
  /** Solo en los registros del portal: su id para corregirlos, anularlos o hacerles su DS. */
  id_registro?: number | null;
  /** Código DIAN del medio de pago (registros del portal). */
  medio_dian?: string | null;
  id_tercero?: number | null;
  subtotal?: number;
  impuesto?: number;
  forma_pago?: FormaPagoRegistro;
  con_factura_electronica?: boolean;
  cufe?: string | null;
  estado?: 'REGISTRADA' | 'ANULADA';
  motivo_anulacion?: string | null;
  fecha: string;
  concepto: string | null;
  /** Solo en los gastos de EscalApp; en caja no hay proveedor. */
  tercero: string | null;
  medio: string | null;
  medio_tipo?: MedioTipo;
  /** Pesos; null si el gasto está en moneda extranjera y Cartera no tiene su tasa (`sin_tasa`). */
  monto: number | null;
  /** Solo en gastos de EscalApp: moneda extranjera sin tasa de cambio registrada. */
  sin_tasa?: boolean;
  referencia: string | null;
  categoria?: string | null;
  id_caja?: number | null;
  moneda?: string | null;
  monto_original?: number | null;
  /** Egresos de caja: nota de la contadora y qué falta completar (`categoria`, `proveedor`). */
  nota?: string | null;
  falta?: ('categoria' | 'proveedor')[];
  /** El proveedor es «Consumidor final / Otros»: no lleva documento soporte. */
  tercero_generico?: boolean;
  /** Lo anotó el propio negocio en su pestaña «Gastos» (origen `negocio`). */
  registrado_por_negocio?: boolean;
  /** Origen `negocio`: ¿trae foto o PDF del recibo? */
  adjunto?: 'CON_ADJUNTO' | 'SIN_ADJUNTO';
}

export interface GastosContador {
  soportado: boolean;
  /** El origen que el servidor sirvió (si la petición no pedía uno, `todos`). */
  origen?: FiltroOrigenGasto;
  items: GastoContador[];
  totales?: { n: number; monto: number; sin_tasa?: number };
  pagina?: number;
  por_pagina?: number;
  total_filas?: number;
  origenes_disponibles?: OrigenGasto[];
}

export interface FiltrosGastos {
  periodo: string;
  desde?: string;
  hasta?: string;
  origen?: FiltroOrigenGasto;
  q?: string;
  pagina?: number;
  por_pagina?: number;
}

// ── Compras y gastos en una sola lista (pestaña única, 2026-12-07) ──

/** Qué se ve: todo, solo compras (algo para vender o preparar) o solo gastos (algo para funcionar). */
export type TipoCompraGasto = 'todo' | 'compras' | 'gastos';

export type FilaCompra = CompraContador & { tipo: 'COMPRA' };
export type FilaGasto = GastoContador & { tipo: 'GASTO' };
/** Cada fila conserva el contrato de su lista de origen y añade `tipo`. */
export type FilaCompraGasto = FilaCompra | FilaGasto;

export interface ComprasGastosContador {
  soportado: boolean;
  tipo?: TipoCompraGasto;
  con_caja?: boolean;
  origenes_disponibles?: OrigenGasto[];
  origen_gasto?: FiltroOrigenGasto;
  items: FilaCompraGasto[];
  pagina?: number;
  por_pagina?: number;
  total?: number;
  totales?: {
    compras: TotalesCompras;
    gastos: { n: number; monto: number; sin_tasa?: number };
    n: number;
    total: number;
  };
}

export interface FiltrosComprasGastos {
  periodo: string;
  desde?: string;
  hasta?: string;
  tipo?: TipoCompraGasto;
  filtro?: FiltroCompras;
  origen?: FiltroOrigenGasto;
  q?: string;
  pagina?: number;
  por_pagina?: number;
}

/** ¿Este documento es de un proveedor del negocio? (aviso al facturar una venta). */
export interface EsProveedor {
  es_proveedor: boolean;
  nombre: string | null;
  fuente?: 'RESTAURANTE' | 'CELULARES' | 'TERCERO' | null;
}

/** Un archivo bajado con el Bearer: el contenido y el nombre que mandó el servidor. */
export interface ArchivoDescargado {
  blob: Blob;
  nombre: string;
}
