import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, map, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { CircleAlert, Info, Wallet, RefreshCw } from '../../../../core/icons/phosphor';

import { ContadorService } from '../../../data-access/contador.service';
import { VentasContador } from '../../../models/contador.models';
import { FichaEstado } from '../ficha-empresa/ficha-estado';
import {
  diaCorto,
  dinero,
  etiquetaPeriodo,
  fechaHora,
  mensajeDeError,
  numero,
} from '../contador-utils';

export type VistaVentas = 'dia' | 'cierres' | 'egresos';
const VISTAS: VistaVentas[] = ['dia', 'cierres', 'egresos'];

/** Nombre del impuesto por código DIAN. */
const IMPUESTOS: Record<string, string> = { '01': 'IVA', '04': 'INC', ZZ: 'No causa' };

/**
 * Ventas y caja (F0, restaurante). Plan §4.4.
 *
 * Tres filtros sobre la misma información del mes (`.ui-filtros`: Por día · Cierres · Egresos),
 * con los totales fijos arriba. El filtro va en la URL (`?vista=cierres`) para que el «Ver» del
 * Resumen llegue directo. El impuesto de aquí es ESTIMADO con la regla de la factura electrónica:
 * la cifra fiscal es la de Documentos, y así se dice en pantalla.
 */
@Component({
  selector: 'app-ventas-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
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

  protected readonly vista = toSignal(
    this.route.queryParamMap.pipe(
      map((q) => {
        const v = q.get('vista') as VistaVentas | null;
        return v && VISTAS.includes(v) ? v : 'dia';
      }),
    ),
    { initialValue: 'dia' as VistaVentas },
  );

  protected readonly mes = computed(() => etiquetaPeriodo(this.estado.periodo()));
  protected readonly datos = signal<VentasContador | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly reintentos = signal(0);

  private readonly clave = computed(() => ({
    id: this.estado.idNegocio(),
    periodo: this.estado.periodo(),
    intento: this.reintentos(),
  }));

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
          this.contador.ventas(k.id!, k.periodo).pipe(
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
  }

  protected elegirVista(vista: VistaVentas): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { vista: vista === 'dia' ? null : vista },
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
