import { PlanDisponible } from '../../models/cobranza.models';

/**
 * Los planes de la base, vistos como los ve el cliente: TRES planes.
 *
 * `gener_plan` guarda una fila por cada combinación que se vende (Básico, Avanzado, «Emprendedor
 * + Facturación» 2.500/10.000/Ilimitada, «Plan Empresarial» igual…). Esa separación es de la empresa —cada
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
 * Paquete de facturación electrónica: documentos al mes. Desde 2026-11-22 son tres (emisor propio,
 * `docs/precios-y-planes.md` §0); los tramos S–XL de Factus quedaron retirados en la base y sus
 * clientes pasaron al 2.500 (`migrate_cobranza_tarifa_2026_11.js`).
 */
export type Tramo = '2500' | '10000' | 'ILIMITADA';

export const TRAMOS: readonly Tramo[] = ['2500', '10000', 'ILIMITADA'];

/** Cómo se lee el paquete en el botón. */
export const NOMBRE_TRAMO: Record<Tramo, string> = {
  '2500': '2.500',
  '10000': '10.000',
  ILIMITADA: 'Ilimitada',
};

/** Lo que significa cada paquete, en lenguaje de cliente (mismos que la landing). */
export const DOCUMENTOS_POR_TRAMO: Record<Tramo, string> = {
  '2500': 'hasta 2.500 documentos al mes',
  '10000': 'hasta 10.000 documentos al mes',
  ILIMITADA: 'sin tope de documentos',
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

/** Las tarjetas que incluyen el asistente de WhatsApp (sus textos lo dicen). */
export const FAMILIAS_CON_ASISTENTE: readonly FamiliaId[] = ['avanzado', 'empresarial'];

/**
 * LA tabla de mapeo: `gener_plan.codigo` → tarjeta y paquete de facturación.
 * `tramo: null` = sin facturación. Un plan nuevo se añade aquí, en una línea.
 */
export const CODIGOS: Readonly<Record<string, { familia: FamiliaId; tramo: Tramo | null }>> = {
  BASICO: { familia: 'basico', tramo: null },
  EMPRENDEDOR_FE_2500: { familia: 'emprendedor-fe', tramo: '2500' },
  EMPRENDEDOR_FE_10000: { familia: 'emprendedor-fe', tramo: '10000' },
  EMPRENDEDOR_FE_ILIMITADA: { familia: 'emprendedor-fe', tramo: 'ILIMITADA' },
  AVANZADO: { familia: 'avanzado', tramo: null },
  EMPRESARIAL_2500: { familia: 'empresarial', tramo: '2500' },
  EMPRESARIAL_10000: { familia: 'empresarial', tramo: '10000' },
  EMPRESARIAL_ILIMITADA: { familia: 'empresarial', tramo: 'ILIMITADA' },
};

/** Una combinación que se puede contratar: su fila real y su paquete (`null` = sin facturación). */
export interface OpcionPlan {
  plan: PlanDisponible;
  tramo: Tramo | null;
}

export interface TarjetaPlan extends InfoFamilia {
  /** Solo las combinaciones con precio para este negocio, sin facturación primero y luego 2.500 → Ilimitada. */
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
    const opciones = (porFamilia.get(f.id) ?? []).sort(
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
  {
    idPlanMarcado,
    idPlanActual,
    tramoLocal,
  }: {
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
