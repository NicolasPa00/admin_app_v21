import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  ArrowRight,
  CircleCheck,
  Coins,
  FileText,
  Info,
  Receipt,
  Scale,
  ShoppingCart,
  TriangleAlert,
  Wallet,
  XCircle,
  Landmark,
} from '../../../../core/icons/phosphor';

import { AlertaEmpresa, CifrasEmpresa, TipoDocumentoFe } from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import { NIVEL_ALERTA, TIPO_DOCUMENTO, dinero, numero, ordenarAlertas } from '../contador-utils';

/** Adónde lleva el «Ver» de cada alerta. `null` = no hay pantalla que la explique mejor. */
interface DestinoAlerta {
  ruta: string[];
  query: Record<string, string>;
}

/**
 * Resumen de la ficha (F0). Plan §4.3: cuatro tarjetas y la lista «Para revisar».
 * No pide nada: lee el resumen que ya cargó la ficha (`FichaEstado`). Los textos de las alertas
 * se muestran tal como los manda el servidor.
 */
@Component({
  selector: 'app-resumen-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        ArrowRight,
        CircleCheck,
        Coins,
        FileText,
        Info,
        Receipt,
        Scale,
        ShoppingCart,
        TriangleAlert,
        Wallet,
        XCircle,
        Landmark,
      }),
    },
  ],
  templateUrl: './resumen.component.html',
  styleUrls: ['../contador-comun.scss', './resumen.component.scss'],
})
export class ResumenEmpresaComponent {
  protected readonly estado = inject(FichaEstado);

  /** Para pintar en cero si el servidor no mandó cifras (no debería en el resumen). */
  protected readonly CIFRAS_VACIAS: CifrasEmpresa = {
    ventas_cobradas: 0,
    propina: 0,
    pedidos: 0,
    documentado: 0,
    documentos: 0,
    compras: 0,
    compras_n: 0,
    soportado: false,
  };
  protected readonly NIVEL_ALERTA = NIVEL_ALERTA;
  protected readonly TIPO_DOCUMENTO = TIPO_DOCUMENTO;
  protected readonly dinero = dinero;
  protected readonly numero = numero;

  protected readonly r = this.estado.resumen;
  protected readonly mes = computed(() => this.estado.lapso());

  protected readonly alertas = computed(() => ordenarAlertas(this.r()?.alertas));

  /**
   * Lo cobrado que no tiene documento electrónico (solo si emite y si se leen ventas). Indicativo:
   * se compara sin la propina (la venta cobrada no la incluye y la factura sí, como recargo), y un
   * documento emitido después de medianoche del último día cae en el mes siguiente.
   */
  protected readonly sinDocumento = computed(() => {
    const r = this.r();
    if (!r?.fe?.configurada || !r.cifras?.soportado) return null;
    const documentado = r.cifras.documentado_sin_propina ?? r.cifras.documentado;
    return r.cifras.ventas_cobradas - documentado;
  });

  /** Los gastos por origen, solo si hay más de uno (si no, el total ya lo dice todo). */
  protected readonly origenesGasto = computed(() => {
    const por = this.r()?.gastos?.por_origen ?? {};
    const textos: Record<string, string> = { caja: 'Caja', escalapp: 'EscalApp', portal: 'Portal' };
    const lista = Object.entries(por).map(([origen, valor]) => ({
      origen,
      texto: textos[origen] ?? origen,
      valor: Number(valor) || 0,
    }));
    return lista.length > 1 ? lista : [];
  });

  protected readonly tipos = computed(() => {
    const porTipo = this.r()?.desglose_fe?.por_tipo ?? {};
    const orden: TipoDocumentoFe[] = ['FV', 'POS', 'ND', 'NC', 'NAP'];
    return orden
      .filter((t) => (porTipo[t]?.n ?? 0) > 0)
      .map((t) => ({
        tipo: t,
        texto: TIPO_DOCUMENTO[t],
        n: porTipo[t]?.n ?? 0,
        total: porTipo[t]?.total ?? 0,
        resta: t === 'NC' || t === 'NAP',
      }));
  });

  /** Periodo y rango de la ficha: viajan con cada enlace (el rango manda sobre el mes en el destino). */
  protected readonly queryBase = computed<Record<string, string>>(() => {
    const periodo = this.estado.periodo();
    const r = this.estado.rango();
    const base: Record<string, string> = r
      ? { periodo, desde: r.desde, hasta: r.hasta }
      : { periodo };
    return base;
  });

  protected destino(a: AlertaEmpresa): DestinoAlerta | null {
    const base = this.queryBase();
    switch (a.codigo) {
      case 'DOC_RECHAZADOS':
        return { ruta: ['..', 'documentos'], query: { ...base, estado: 'RECHAZADO' } };
      case 'DOC_ERROR':
        return { ruta: ['..', 'documentos'], query: { ...base, estado: 'ERROR' } };
      case 'DOC_PENDIENTE_DATOS':
        return { ruta: ['..', 'documentos'], query: { ...base, estado: 'PENDIENTE_DATOS' } };
      case 'FACTURA_PEDIDA_SIN_DOCUMENTO':
        return this.estado.soportado()
          ? {
              ruta: ['..', 'ventas'],
              query: { ...base, vista: 'sin_documento', factura: 'PEDIDA' },
            }
          : null;
      case 'CAJA_DIFERENCIA':
      case 'CAJA_ABIERTA_VIEJA':
        return this.estado.soportado()
          ? { ruta: ['..', 'ventas'], query: { ...base, vista: 'cierres' } }
          : null;
      case 'COMPRAS_SIN_ADJUNTO':
        return this.estado.soportado()
          ? { ruta: ['..', 'compras'], query: { ...base, filtro: 'sin_adjunto' } }
          : null;
      case 'NOMINA_DOBLE_CONTEO':
        return { ruta: ['..', 'compras'], query: { ...base, ver: 'gastos', q: 'nomina' } };
      case 'FISCAL_INCOMPLETO':
        return {
          ruta: ['/admin/facturacion'],
          query: { negocio: String(this.estado.idNegocio() ?? '') },
        };
      default:
        return null;
    }
  }
}
