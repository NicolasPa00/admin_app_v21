/**
 * La facturación electrónica de las landings, en un solo sitio: la ventana de `/restaurantes`,
 * `/reservas` y `/celulares` vende los mismos paquetes al mismo precio, así que los precios no se
 * escriben tres veces.
 *
 * **Desde 2026-11-22: tres paquetes del emisor propio** (`admin_ws/docs/precios-y-planes.md` §0,
 * «DECIDIDO 2026-11-22»): 2.500 documentos $54.999, 5.500 $74.999 e Ilimitada $99.999; con el
 * asistente de WhatsApp, $40.000 más. Reemplazan los cuatro de 2026-11-14 (2.500 a Ilimitada, de
 * $69.999 a $159.999) y, antes, los tramos S–XL de Factus.
 *
 * Cada paquete ES un plan de `gener_plan` (migración `cobranza-tarifa-2026-11` del backend), así
 * que «Adquirir» lo vende directo con `codigoBase` / `codigoAsistente`. Si se cambia un precio
 * aquí, se cambia también en esa migración: lo que se cobra sale de la base, no de esta lista.
 */

export interface TramoFe {
  /** Cómo se llama el paquete en la tabla: «2.500 documentos», «Ilimitada». */
  nombre: string;
  /** La línea de abajo del nombre. */
  detalle: string;
  /** Documentos al mes; `null` = sin tope. La calculadora hace cuentas con ellos. */
  tope: number | null;
  /** Total al mes, sistema + facturación, sin asistente. */
  base: number;
  /** Total al mes con el asistente de WhatsApp. */
  asistente: number;
  /** Los planes de `gener_plan` que vende `/adquirir` (`?plan=<código>`); `null` = aún no existen. */
  codigoBase: string | null;
  codigoAsistente: string | null;
}

export const TRAMOS_FE: TramoFe[] = [
  {
    nombre: '2.500 documentos',
    detalle: 'Al mes, unos 80 al día',
    tope: 2500,
    base: 54999,
    asistente: 94999,
    codigoBase: 'EMPRENDEDOR_FE_2500',
    codigoAsistente: 'EMPRESARIAL_2500',
  },
  {
    nombre: '5.500 documentos',
    detalle: 'Al mes, unos 180 al día',
    tope: 5500,
    base: 74999,
    asistente: 114999,
    codigoBase: 'EMPRENDEDOR_FE_5500',
    codigoAsistente: 'EMPRESARIAL_5500',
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
export function nombrePlanFe(plan: PlanFe): string {
  return plan === 'asistente' ? 'Plan Empresarial' : 'Emprendedor + Facturación';
}

/** El índice en `TRAMOS_FE` del paquete que le alcanza a `docs` (Ilimitada si ninguno alcanza). */
export function indiceTramoFe(docs: number): number {
  const i = TRAMOS_FE.findIndex((t) => t.tope === null || docs <= t.tope);
  return i === -1 ? TRAMOS_FE.length - 1 : i;
}

/** La cuenta de la calculadora: el paquete que le alcanza a `docs` documentos al mes y el total. */
export function calcularFe(docs: number, plan: PlanFe) {
  const tramo = TRAMOS_FE[indiceTramoFe(docs)];
  return {
    tramo,
    plan: nombrePlanFe(plan),
    total: plan === 'asistente' ? tramo.asistente : tramo.base,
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
  const tramo = TRAMOS_FE[tramoElegido];
  const conAsistente = plan === 'asistente';
  const docs =
    tramo.tope === null ? 'facturación ilimitada' : `hasta ${numero(tramo.tope)} documentos al mes`;
  return {
    resumen: `${nombrePlanFe(plan)} · ${docs}`,
    total: conAsistente ? tramo.asistente : tramo.base,
    codigo: conAsistente ? tramo.codigoAsistente : tramo.codigoBase,
  };
}
