/**
 * La facturación electrónica de las landings, en un solo sitio: la ventana de `/restaurantes`,
 * `/reservas` y `/celulares` vende los mismos paquetes al mismo precio, así que los precios no se
 * escriben tres veces.
 *
 * **Tarifa 2027 (propuesta, 2026-12-16; `admin_ws/docs/precios-y-planes.md` §0):** el plan con
 * asistente ($49.999) trae 300 documentos al mes; 2.500 documentos $44.999 / $74.999, 10.000
 * $59.999 / $89.999 e Ilimitada $99.999 / $139.999 (sin / con asistente). El paquete de 300 solo
 * existe con asistente: su `base` es `null`. Antes (2026-11-22): 2.500 $54.999, 5.500 $74.999 e
 * Ilimitada $99.999, con el asistente $40.000 más.
 *
 * Cada paquete ES un plan de `gener_plan` (migración `cobranza-tarifa-2026-11` del backend), así
 * que «Adquirir» lo vende directo con `codigoBase` / `codigoAsistente`. Si se cambia un precio
 * aquí, se cambia también en esa migración: lo que se cobra sale de la base, no de esta lista.
 */

/**
 * El plan Emprendedor (sin asistente ni facturación), al mes. Vive aquí con los paquetes para que
 * las cuatro landings y `/adquirir` lean la misma cifra.
 */
export const PRECIO_EMPRENDEDOR = 19999;

export interface TramoFe {
  /** Cómo se llama el paquete en la tabla: «2.500 documentos», «Ilimitada». */
  nombre: string;
  /** La línea de abajo del nombre. */
  detalle: string;
  /** Documentos al mes; `null` = sin tope. La calculadora hace cuentas con ellos. */
  tope: number | null;
  /** Total al mes, sistema + facturación, sin asistente; `null` = solo existe con asistente. */
  base: number | null;
  /** Total al mes con el asistente de WhatsApp. */
  asistente: number;
  /** Los planes de `gener_plan` que vende `/adquirir` (`?plan=<código>`); `null` = aún no existen. */
  codigoBase: string | null;
  codigoAsistente: string | null;
  /** El nombre del plan con asistente en este paquete, si no es «Plan Empresarial». */
  planAsistente?: string;
}

export const TRAMOS_FE: TramoFe[] = [
  {
    nombre: '300 documentos',
    detalle: 'Incluidos en el plan con asistente',
    tope: 300,
    base: null,
    asistente: 49999,
    codigoBase: null,
    codigoAsistente: 'AVANZADO',
    planAsistente: 'Emprendedor con asistente',
  },
  {
    nombre: '2.500 documentos',
    detalle: 'Al mes, unos 80 al día',
    tope: 2500,
    base: 44999,
    asistente: 74999,
    codigoBase: 'EMPRENDEDOR_FE_2500',
    codigoAsistente: 'EMPRESARIAL_2500',
  },
  {
    nombre: '10.000 documentos',
    detalle: 'Al mes, unos 330 al día',
    tope: 10000,
    base: 59999,
    asistente: 89999,
    // Nacen con la migración de la tarifa 2027 (1 de enero): hasta entonces el pie manda a
    // WhatsApp. Ese día, poner 'EMPRENDEDOR_FE_10000' / 'EMPRESARIAL_10000'.
    codigoBase: null,
    codigoAsistente: null,
  },
  {
    nombre: 'Ilimitada',
    detalle: 'Sin tope de documentos',
    tope: null,
    base: 99999,
    asistente: 139999,
    codigoBase: 'EMPRENDEDOR_FE_ILIMITADA',
    codigoAsistente: 'EMPRESARIAL_ILIMITADA',
  },
];

export type PlanFe = 'base' | 'asistente';

/** El nombre del plan como lo lee el cliente. */
export function nombrePlanFe(plan: PlanFe, tramo?: TramoFe): string {
  if (plan === 'asistente') return tramo?.planAsistente ?? 'Plan Empresarial';
  return 'Emprendedor + Facturación';
}

/** El paquete más pequeño sin asistente: el que anuncia «Emprendedor + Facturación desde…». */
export const PRIMER_TRAMO_BASE = TRAMOS_FE.find((t) => t.base !== null)!;

/**
 * El índice en `TRAMOS_FE` del paquete que le alcanza a `docs` con ese plan (Ilimitada si ninguno
 * alcanza). Sin asistente se salta el de 300, que solo existe con asistente.
 */
export function indiceTramoFe(docs: number, plan: PlanFe = 'asistente'): number {
  const i = TRAMOS_FE.findIndex(
    (t) => (plan === 'asistente' || t.base !== null) && (t.tope === null || docs <= t.tope),
  );
  return i === -1 ? TRAMOS_FE.length - 1 : i;
}

/** Lo que cuesta un paquete con ese plan. Sin asistente, el de 300 no existe: sube al siguiente. */
function totalFe(tramo: TramoFe, plan: PlanFe): number {
  if (plan === 'asistente') return tramo.asistente;
  return tramo.base ?? PRIMER_TRAMO_BASE.base!;
}

/** La cuenta de la calculadora: el paquete que le alcanza a `docs` documentos al mes y el total. */
export function calcularFe(docs: number, plan: PlanFe) {
  const tramo = TRAMOS_FE[indiceTramoFe(docs, plan)];
  return {
    tramo,
    plan: nombrePlanFe(plan, tramo),
    total: totalFe(tramo, plan),
  };
}

/**
 * Lo que resume el pie de la ventana: el paquete elegido en la tabla o en la calculadora (las dos
 * mueven `feTramo`) y con qué plan. `codigo` es `null` mientras el paquete no exista en
 * `gener_plan`: el pie manda a WhatsApp en vez de a comprar un plan con otro precio.
 */
export interface EleccionFe {
  /** «Plan Empresarial · hasta 5.000 documentos al mes». */
  resumen: string;
  total: number;
  codigo: string | null;
}

export function eleccionFe(
  tramoElegido: number,
  plan: PlanFe,
  numero: (valor: number) => string,
): EleccionFe {
  // Sin asistente no hay paquete de 300: se toma el primero que sí existe.
  const tramo =
    plan === 'base' && TRAMOS_FE[tramoElegido].base === null
      ? PRIMER_TRAMO_BASE
      : TRAMOS_FE[tramoElegido];
  const conAsistente = plan === 'asistente';
  const docs =
    tramo.tope === null ? 'facturación ilimitada' : `hasta ${numero(tramo.tope)} documentos al mes`;
  return {
    resumen: `${nombrePlanFe(plan, tramo)} · ${docs}`,
    total: totalFe(tramo, plan),
    codigo: conAsistente ? tramo.codigoAsistente : tramo.codigoBase,
  };
}
