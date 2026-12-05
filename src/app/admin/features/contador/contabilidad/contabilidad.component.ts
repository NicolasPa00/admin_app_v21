import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  ChartColumn,
  CircleAlert,
  Layers,
  ReceiptText,
  RefreshCw,
  Users,
} from '../../../../core/icons/phosphor';

import { ContabilidadEstado } from './contabilidad-estado';
import { errorDeContabilidad } from './contabilidad-utils';

/**
 * Pestaña «Contabilidad» de la ficha (ADR-036, etapa C0): plan de cuentas, comprobantes, terceros
 * y centros de costo, y reportes.
 *
 * El segundo nivel va en botoncitos (`.ui-filtros`) y no en raya: la ficha ya tiene su raya de
 * pestañas y dos rayas seguidas parecen un error (guía de diseño del contador §0.3, la misma
 * excepción que Proveedores en restaurante).
 *
 * Carga los catálogos una vez y los comparte con las secciones por `ContabilidadEstado`.
 */
@Component({
  selector: 'app-contabilidad-empresa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule],
  providers: [
    ContabilidadEstado,
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        ChartColumn,
        CircleAlert,
        Layers,
        ReceiptText,
        RefreshCw,
        Users,
      }),
    },
  ],
  templateUrl: './contabilidad.component.html',
  styleUrls: ['../contador-comun.scss', './contabilidad.component.scss'],
})
export class ContabilidadComponent {
  protected readonly estado = inject(ContabilidadEstado);
  protected readonly error = signal<string | null>(null);
  private carga: Subscription | null = null;

  protected readonly SECCIONES = [
    { ruta: 'cuentas', texto: 'Plan de cuentas', icono: 'layers' },
    { ruta: 'comprobantes', texto: 'Comprobantes', icono: 'receipt-text' },
    { ruta: 'terceros', texto: 'Terceros y centros', icono: 'users' },
    { ruta: 'reportes', texto: 'Reportes', icono: 'chart-column' },
  ];

  constructor() {
    effect(() => {
      if (this.estado.idNegocio()) untracked(() => this.cargar());
    });
    inject(DestroyRef).onDestroy(() => this.carga?.unsubscribe());
  }

  protected cargar(): void {
    const peticion = this.estado.asegurar();
    if (!peticion) return;
    this.carga?.unsubscribe();
    this.error.set(null);
    this.carga = peticion.subscribe({
      error: (err) =>
        this.error.set(
          errorDeContabilidad(err, 'No se pudo abrir la contabilidad de esta empresa.').message,
        ),
    });
  }
}
