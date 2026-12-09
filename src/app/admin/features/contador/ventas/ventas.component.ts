import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, map, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { CircleAlert, Info, Wallet, RefreshCw } from '../../../../core/icons/phosphor';

import { ContadorService } from '../../../data-access/contador.service';
import {
  CategoriaFactura,
  EstadoDocumentoFe,
  VentasContador,
  VentasSinDocumentoContador,
} from '../../../models/contador.models';
import { PaginadorComponent } from '../../../../shared/paginador/paginador.component';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import {
  CATEGORIAS_FACTURA,
  CATEGORIA_FACTURA,
  ESTADO_DOCUMENTO,
  categoriaValida,
  diaCorto,
  diaValido,
  dinero,
  fechaHora,
  mensajeDeError,
  numero,
  selloFactura,
} from '../contador-utils';

export type VistaVentas = 'dia' | 'cierres' | 'egresos' | 'sin_documento';
const VISTAS: VistaVentas[] = ['dia', 'cierres', 'egresos', 'sin_documento'];
const POR_PAGINA = 50;
const TIPO_PEDIDO: Record<string, string> = {
  MESA: 'Mesa',
  LLEVAR: 'Para llevar',
  DOMICILIO: 'Domicilio',
};

/** Nombre del impuesto por código DIAN. */
const IMPUESTOS: Record<string, string> = { '01': 'IVA', '04': 'INC', ZZ: 'No causa' };

/**
 * Ventas y caja (F0, restaurante). Plan §4.4.
 *
 * Cuatro filtros sobre la misma información del periodo (`.ui-filtros`: Por día · Cierres · Egresos ·
 * Sin documento: las ventas que no tienen factura ni tiquete POS válido, venta por venta, y dentro
 * de ella otros botoncitos por lo que se decidió de la factura al cobrar: «Se pidió y no se creó»,
 * «Se cobró sin factura», «Sin dato» — `?factura=`, seguro de las facturas pedidas),
 * con los totales fijos arriba. El filtro va en la URL (`?vista=cierres`) para que el «Ver» del
 * Resumen llegue directo. El impuesto de aquí es ESTIMADO con la regla de la factura electrónica:
 * la cifra fiscal es la de Documentos, y así se dice en pantalla.
 */
@Component({
  selector: 'app-ventas-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, PaginadorComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Info, Wallet, RefreshCw }),
    },
  ],
  templateUrl: './ventas.component.html',
  styleUrls: ['../contador-comun.scss', './ventas.component.scss'],
})
export class VentasEmpresaComponent {
  private readonly contador = inject(ContadorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly estado = inject(FichaEstado);

  protected readonly dinero = dinero;
  protected readonly numero = numero;
  protected readonly diaCorto = diaCorto;
  protected readonly fechaHora = fechaHora;
  protected readonly POR_PAGINA = POR_PAGINA;

  protected readonly vista = toSignal(
    this.route.queryParamMap.pipe(
      map((q) => {
        const v = q.get('vista') as VistaVentas | null;
        return v && VISTAS.includes(v) ? v : 'dia';
      }),
    ),
    { initialValue: 'dia' as VistaVentas },
  );

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  /** Un solo día de «Sin documento» (viene del enlace de la tabla por día). */
  protected readonly dia = computed(() => diaValido(this.query().get('dia')));
  protected readonly pagina = computed(() => Math.max(1, Number(this.query().get('pagina')) || 1));
  /** «Sin documento» por lo que se decidió de la factura (`?factura=PEDIDA`); null = todas. */
  protected readonly categoria = computed(() => categoriaValida(this.query().get('factura')));
  protected readonly CATEGORIAS_FACTURA = CATEGORIAS_FACTURA;
  protected readonly CATEGORIA_FACTURA = CATEGORIA_FACTURA;
  protected readonly selloFactura = selloFactura;
  protected readonly TIPO_PEDIDO = TIPO_PEDIDO;

  protected readonly mes = computed(() => this.estado.lapso());
  /** «Sin documento»: se pide solo cuando se abre esa vista. */
  protected readonly sinDoc = signal<VentasSinDocumentoContador | null>(null);
  protected readonly cargandoSinDoc = signal(false);
  protected readonly errorSinDoc = signal<string | null>(null);
  protected readonly datos = signal<VentasContador | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly reintentos = signal(0);

  private readonly clave = computed(() => ({
    id: this.estado.idNegocio(),
    periodo: this.estado.periodo(),
    rango: this.estado.rango(),
    intento: this.reintentos(),
  }));

  private readonly claveSinDoc = computed(() => ({
    ...this.clave(),
    activa: this.vista() === 'sin_documento',
    dia: this.dia(),
    categoria: this.categoria(),
    pagina: this.pagina(),
  }));

  /** Facturas pedidas en caja sin ningún documento (del filtro de día, si hay uno). */
  protected readonly pedidasSinDocumento = computed(
    () => this.sinDoc()?.por_categoria?.PEDIDA?.sin_ningun_documento ?? 0,
  );
  /** ¿El backend ya separa por categoría? (uno anterior al seguro no trae `por_categoria`). */
  protected readonly conCategorias = computed(() => !!this.sinDoc()?.por_categoria);

  protected readonly dias = computed(() => this.datos()?.dias ?? []);
  protected readonly cierres = computed(() => this.datos()?.cierres ?? []);
  protected readonly egresos = computed(() => this.datos()?.egresos ?? []);

  /** Totales del mes de la tabla por día (los del servidor mandan; estos completan columnas). */
  protected readonly sumaDias = computed(() =>
    this.dias().reduce(
      (s, d) => ({
        pedidos: s.pedidos + d.pedidos,
        venta_bruta: s.venta_bruta + d.venta_bruta,
        descuentos: s.descuentos + d.descuentos,
        domicilios: s.domicilios + d.domicilios,
        venta_neta: s.venta_neta + d.venta_neta,
        propina: s.propina + d.propina,
        cancelados_n: s.cancelados_n + d.cancelados_n,
        cancelados_total: s.cancelados_total + d.cancelados_total,
        cuentas_abono: s.cuentas_abono + d.cuentas_abono,
        cuentas_cargo: s.cuentas_cargo + d.cuentas_cargo,
      }),
      {
        pedidos: 0,
        venta_bruta: 0,
        descuentos: 0,
        domicilios: 0,
        venta_neta: 0,
        propina: 0,
        cancelados_n: 0,
        cancelados_total: 0,
        cuentas_abono: 0,
        cuentas_cargo: 0,
      },
    ),
  );

  protected readonly cierresConDiferencia = computed(
    () => this.cierres().filter((c) => tieneDiferencia(c.diferencia)).length,
  );

  protected readonly totalEgresos = computed(() =>
    this.egresos().reduce((s, e) => s + Number(e.monto || 0), 0),
  );

  /** El impuesto estimado del mes, agrupado por impuesto y tarifa. */
  protected readonly impuestoMes = computed(() => {
    const grupos = new Map<
      string,
      { nombre: string; tarifa: number; neto: number; base: number; impuesto: number }
    >();
    for (const f of this.datos()?.impuesto_estimado ?? []) {
      const clave = `${f.codigo}|${f.tarifa}`;
      const g = grupos.get(clave) ?? {
        nombre: IMPUESTOS[f.codigo] ?? `Código ${f.codigo}`,
        tarifa: Number(f.tarifa),
        neto: 0,
        base: 0,
        impuesto: 0,
      };
      g.neto += Number(f.neto);
      g.base += Number(f.base);
      g.impuesto += Number(f.impuesto);
      grupos.set(clave, g);
    }
    return [...grupos.values()].sort((a, b) => b.neto - a.neto);
  });

  /** Lo cobrado en el mes por medio de pago. */
  protected readonly mediosMes = computed(() => {
    const grupos = new Map<string, { medio: string; es_cuenta: boolean; valor: number }>();
    for (const m of this.datos()?.medios ?? []) {
      const g = grupos.get(m.medio) ?? { medio: m.medio, es_cuenta: m.es_cuenta, valor: 0 };
      g.valor += Number(m.valor);
      grupos.set(m.medio, g);
    }
    return [...grupos.values()].sort((a, b) => b.valor - a.valor);
  });

  constructor() {
    toObservable(this.clave)
      .pipe(
        filter((k) => !!k.id && !!k.periodo),
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap((k) =>
          this.contador.ventas(k.id!, k.periodo, k.rango).pipe(
            catchError((err) => {
              this.error.set(mensajeDeError(err, 'No se pudieron cargar las ventas.'));
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((datos) => {
        this.datos.set(datos);
        this.cargando.set(false);
      });

    toObservable(this.claveSinDoc)
      .pipe(
        filter((k) => !!k.id && !!k.periodo && k.activa),
        tap(() => {
          this.cargandoSinDoc.set(true);
          this.errorSinDoc.set(null);
        }),
        switchMap((k) =>
          this.contador
            .ventasSinDocumento(k.id!, {
              periodo: k.periodo,
              desde: k.rango?.desde,
              hasta: k.rango?.hasta,
              dia: k.dia ?? undefined,
              categoria: k.categoria ?? undefined,
              pagina: k.pagina,
              por_pagina: POR_PAGINA,
            })
            .pipe(
              catchError((err) => {
                this.errorSinDoc.set(
                  mensajeDeError(err, 'No se pudieron cargar las ventas sin documento.'),
                );
                return of(null);
              }),
            ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((datos) => {
        this.sinDoc.set(datos);
        this.cargandoSinDoc.set(false);
      });
  }

  /** Un día de la tabla por día: abre «Sin documento» solo con las ventas de ese día. */
  protected verSinDocumentoDelDia(dia: string): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { vista: 'sin_documento', dia, pagina: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected quitarDia(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { dia: null, pagina: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Botoncitos de «Sin documento»: todas, o solo una categoría de factura. */
  protected elegirCategoria(categoria: CategoriaFactura | null): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { factura: categoria, pagina: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected irAPagina(pagina: number): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pagina: pagina > 1 ? pagina : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Cómo se dice el estado del documento que existe pero no vale. */
  protected estadoDocumento(v: { documento_estado: string | null; en_proceso: boolean }): string {
    if (!v.documento_estado) return 'Sin documento';
    if (v.documento_estado === 'PRUEBAS') return 'Solo de pruebas';
    return ESTADO_DOCUMENTO[v.documento_estado as EstadoDocumentoFe]?.texto ?? v.documento_estado;
  }
  protected elegirVista(vista: VistaVentas): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        vista: vista === 'dia' ? null : vista,
        dia: null,
        factura: null,
        pagina: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected readonly tieneDiferencia = tieneDiferencia;

  protected reintentar(): void {
    this.reintentos.update((n) => n + 1);
  }
}

/** Una diferencia de caja que cuenta: no nula y distinta de cero. */
export function tieneDiferencia(diferencia: number | null | undefined): boolean {
  return diferencia !== null && diferencia !== undefined && Number(diferencia) !== 0;
}
