import { PlanDisponible } from '../../models/cobranza.models';

/**
 * Los planes de la base, vistos como los ve el cliente: TRES planes.
 *
 * `gener_plan` guarda una fila por cada combinación que se vende (Básico, Avanzado, «Emprendedor
 * + Facturación» S/M/L/XL, «Plan Empresarial» S/M/L/XL…). Esa separación es de la empresa —cada
 * fila tiene su precio, sus límites y sus características— y no se toca. Lo que el cliente
 * entiende son CUATRO planes; en los dos que llevan facturación electrónica elige además el
 * paquete de documentos.
 *
 * ## Se agrupa por `codigo`, nunca por nombre
 *
 * El nombre es un rótulo que alguien puede corregir mañana; el código es estable. La única tabla
 * que sabe qué código es qué es `CODIGOS`, aquí abajo.
 *
 * ## El precio sale de la fila, nunca de una cuenta
 *
 * Este módulo no suma ni calcula ningún precio: cada opción apunta a su fila real de `PlanDisponible`
 * y de ahí se lee. Elegir tarjeta + paquete es marcar el `id_plan` de esa fila, así que
 * todo lo que ya existía (simulación del prorrateo, guardar) sigue igual.
 *
 * ## Lo que no se reconoce no desaparece
 *
 * Un plan con un código que no está en `CODIGOS` (uno nuevo en la base, o sin código) va a `otros`,
 * y la pantalla lo enseña aparte. Esconderlo sería vender un plan que nadie ve.
 */

export type FamiliaId = 'basico' | 'avanzado' | 'emprendedor-fe' | 'empresarial';

/**
 * Paquete de facturación electrónica: documentos al mes. Ver `docs/precios-y-planes.md` §0.
 *
 * Dos generaciones: S–XL (con Factus, 100 a 2.500 documentos) y, desde 2026-11-18, los del EMISOR
 * PROPIO (2.500 a Ilimitada), que son los que vende la landing. Los S–XL siguen en la base porque
 * hay clientes pagándolos: ver `TRAMOS_RETIRADOS`.
 */
export type Tramo = 'S' | 'M' | 'L' | 'XL' | '2500' | '5000' | '10000' | 'ILIMITADA';

export const TRAMOS: readonly Tramo[] = ['S', 'M', 'L', 'XL', '2500', '5000', '10000', 'ILIMITADA'];

/**
 * Paquetes que ya no se venden. Se enseñan SOLO a quien los tiene como plan actual (para que vea
 * su plan y pueda quedarse), y solo si su tarjeta ya trae paquetes nuevos: si la base todavía no
 * tiene los nuevos, quitar los viejos dejaría la tarjeta vacía.
 */
export const TRAMOS_RETIRADOS: ReadonlySet<Tramo> = new Set<Tramo>(['S', 'M', 'L', 'XL']);

/** El rótulo corto del botón del paquete. */
export const ETIQUETA_TRAMO: Record<Tramo, string> = {
  S: 'S',
  M: 'M',
  L: 'L',
  XL: 'XL',
  '2500': '2.500',
  '5000': '5.000',
  '10000': '10.000',
  ILIMITADA: 'Ilimitada',
};

/** Lo que significa cada paquete, en lenguaje de cliente (mismos rangos que la landing). */
export const DOCUMENTOS_POR_TRAMO: Record<Tramo, string> = {
  S: 'hasta 100 documentos al mes',
  M: 'hasta 500 documentos al mes',
  L: 'hasta 1.200 documentos al mes',
  XL: 'hasta 2.500 documentos al mes',
  '2500': 'hasta 2.500 documentos al mes',
  '5000': 'hasta 5.000 documentos al mes',
  '10000': 'hasta 10.000 documentos al mes',
  ILIMITADA: 'documentos sin tope, usuarios y cajas ilimitados',
};

/** Si el plan lleva facturación electrónica: `obligatoria` = hay que elegir un paquete. */
export type Facturacion = 'obligatoria' | 'no';

interface InfoFamilia {
  id: FamiliaId;
  titulo: string;
  /** Una línea de qué incluye. Es el texto de la landing, no uno nuevo. */
  incluye: string;
  facturacion: Facturacion;
}

/** Las cuatro tarjetas, en el orden de la landing (`TARJETAS_PLAN`): por precio de entrada. */
export const FAMILIAS: readonly InfoFamilia[] = [
  {
    id: 'basico',
    titulo: 'Básico',
    incluye: 'Todo lo esencial para operar tu negocio desde el primer día.',
    facturacion: 'no',
  },
  {
    id: 'avanzado',
    titulo: 'Avanzado (WhatsApp)',
    incluye: 'El sistema completo y un asistente que atiende tu WhatsApp por ti.',
    facturacion: 'no',
  },
  {
    id: 'emprendedor-fe',
    titulo: 'Emprendedor + Facturación',
    incluye: 'Todo el Plan Básico y tus facturas electrónicas ante la DIAN.',
    facturacion: 'obligatoria',
  },
  {
    id: 'empresarial',
    titulo: 'Empresarial',
    incluye: 'Todo junto: el sistema, el asistente de IA y la facturación electrónica.',
    facturacion: 'obligatoria',
  },
];

/**
 * LA tabla de mapeo: `gener_plan.codigo` → tarjeta y paquete de facturación.
 * `tramo: null` = sin facturación. Un plan nuevo se añade aquí, en una línea.
 */
export const CODIGOS: Readonly<Record<string, { familia: FamiliaId; tramo: Tramo | null }>> = {
  BASICO: { familia: 'basico', tramo: null },
  EMPRENDEDOR_FE_S: { familia: 'emprendedor-fe', tramo: 'S' },
  EMPRENDEDOR_FE_M: { familia: 'emprendedor-fe', tramo: 'M' },
  EMPRENDEDOR_FE_L: { familia: 'emprendedor-fe', tramo: 'L' },
  EMPRENDEDOR_FE_XL: { familia: 'emprendedor-fe', tramo: 'XL' },
  AVANZADO: { familia: 'avanzado', tramo: null },
  EMPRESARIAL_S: { familia: 'empresarial', tramo: 'S' },
  EMPRESARIAL_M: { familia: 'empresarial', tramo: 'M' },
  EMPRESARIAL_L: { familia: 'empresarial', tramo: 'L' },
  EMPRESARIAL_XL: { familia: 'empresarial', tramo: 'XL' },
  EMPRENDEDOR_FE_2500: { familia: 'emprendedor-fe', tramo: '2500' },
  EMPRENDEDOR_FE_5000: { familia: 'emprendedor-fe', tramo: '5000' },
  EMPRENDEDOR_FE_10000: { familia: 'emprendedor-fe', tramo: '10000' },
  EMPRENDEDOR_FE_ILIMITADA: { familia: 'emprendedor-fe', tramo: 'ILIMITADA' },
  EMPRESARIAL_2500: { familia: 'empresarial', tramo: '2500' },
  EMPRESARIAL_5000: { familia: 'empresarial', tramo: '5000' },
  EMPRESARIAL_10000: { familia: 'empresarial', tramo: '10000' },
  EMPRESARIAL_ILIMITADA: { familia: 'empresarial', tramo: 'ILIMITADA' },
};

/** Una combinación que se puede contratar: su fila real y su paquete (`null` = sin facturación). */
export interface OpcionPlan {
  plan: PlanDisponible;
  tramo: Tramo | null;
}

export interface TarjetaPlan extends InfoFamilia {
  /** Solo las combinaciones con precio para este negocio, sin facturación primero y luego S…XL. */
  opciones: OpcionPlan[];
}

export interface PlanesAgrupados {
  tarjetas: TarjetaPlan[];
  /** Planes con un código que no se reconoce: se enseñan aparte, nunca se pierden. */
  otros: PlanDisponible[];
}

const ORDEN_TRAMO = (t: Tramo | null): number => (t === null ? -1 : TRAMOS.indexOf(t));

/**
 * Agrupa los planes que devuelve el backend.
 * Una tarjeta sin ninguna opción con precio (p. ej. Empresarial en Chile) no aparece.
 */
export function agruparPlanes(
  planes: readonly PlanDisponible[] | null | undefined,
  { idPlanActual = null }: { idPlanActual?: number | null } = {},
): PlanesAgrupados {
  const porFamilia = new Map<FamiliaId, OpcionPlan[]>();
  const otros: PlanDisponible[] = [];

  for (const plan of planes ?? []) {
    const mapa = plan.codigo ? CODIGOS[plan.codigo] : undefined;
    if (!mapa) {
      otros.push(plan);
      continue;
    }
    const lista = porFamilia.get(mapa.familia) ?? [];
    lista.push({ plan, tramo: mapa.tramo });
    porFamilia.set(mapa.familia, lista);
  }

  const tarjetas = FAMILIAS.flatMap((f) => {
    const todas = porFamilia.get(f.id) ?? [];
    const hayNuevos = todas.some((o) => o.tramo !== null && !TRAMOS_RETIRADOS.has(o.tramo));
    const vigentes = hayNuevos
      ? todas.filter(
          (o) => o.tramo === null || !TRAMOS_RETIRADOS.has(o.tramo) || o.plan.id_plan === idPlanActual,
        )
      : todas;
    const opciones = vigentes.sort(
      (a, b) => ORDEN_TRAMO(a.tramo) - ORDEN_TRAMO(b.tramo),
    );
    return opciones.length ? [{ ...f, opciones }] : [];
  });

  return { tarjetas, otros };
}

/** La familia a la que pertenece un plan, o `null` si no se reconoce. */
export function familiaDe(plan: PlanDisponible | undefined): FamiliaId | null {
  return (plan?.codigo && CODIGOS[plan.codigo]?.familia) || null;
}

/**
 * La opción con la que se enseña una tarjeta.
 *
 * Manda, en este orden: el plan marcado (si es de esta tarjeta), lo que el cliente eligió antes
 * en esta misma tarjeta, su plan actual (si es de esta tarjeta) y, por último, la primera opción.
 */
export function opcionInicial(
  tarjeta: TarjetaPlan,
  { idPlanMarcado, idPlanActual, tramoLocal }: {
    idPlanMarcado: number | null;
    idPlanActual: number | null;
    tramoLocal?: Tramo | null | undefined;
  },
): OpcionPlan {
  const porId = (id: number | null) => tarjeta.opciones.find((o) => o.plan.id_plan === id);
  const local =
    tramoLocal === undefined ? undefined : tarjeta.opciones.find((o) => o.tramo === tramoLocal);
  return porId(idPlanMarcado) ?? local ?? porId(idPlanActual) ?? tarjeta.opciones[0];
}
