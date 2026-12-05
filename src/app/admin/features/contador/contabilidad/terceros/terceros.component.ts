import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { Layers, Pencil, Plus, Search, UserPlus, Users } from '../../../../../core/icons/phosphor';

import { ToastService } from '../../../../../shared/toast/toast.service';
import { ContabilidadEstado } from '../contabilidad-estado';
import { CentroCosto, TerceroContable } from '../contabilidad.models';
import { TIPOS_DOCUMENTO } from '../contabilidad-utils';
import { CentroDialogoComponent } from './centro-dialogo.component';
import { TerceroContaDialogoComponent } from './tercero-conta-dialogo.component';

const NOMBRE_DOCUMENTO = new Map(TIPOS_DOCUMENTO.map((d) => [d.codigo, d.texto]));

/**
 * Terceros contables y centros de costo de la empresa: listas con crear y editar. Los dos viven en
 * `ContabilidadEstado`, así que lo que se crea aquí aparece enseguida en los comprobantes.
 */
@Component({
  selector: 'app-terceros-contables',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, TerceroContaDialogoComponent, CentroDialogoComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ Layers, Pencil, Plus, Search, UserPlus, Users }),
    },
  ],
  templateUrl: './terceros.component.html',
  styleUrls: [
    '../../contador-comun.scss',
    '../contabilidad-comun.scss',
    './terceros.component.scss',
  ],
})
export class TercerosContablesComponent {
  private readonly toast = inject(ToastService);
  protected readonly estado = inject(ContabilidadEstado);

  private readonly dialogoTercero = viewChild(TerceroContaDialogoComponent);
  private readonly dialogoCentro = viewChild(CentroDialogoComponent);

  protected readonly busqueda = signal('');

  protected readonly terceros = computed(() => {
    const q = this.normal(this.busqueda());
    const lista = this.estado.terceros() ?? [];
    if (!q) return lista;
    return lista.filter(
      (t) => t.numero_documento.toLowerCase().includes(q) || this.normal(t.nombre).includes(q),
    );
  });

  protected readonly centros = computed(() => this.estado.centros() ?? []);

  protected documento(t: TerceroContable): string {
    const numero = t.dv ? `${t.numero_documento}-${t.dv}` : t.numero_documento;
    return `${NOMBRE_DOCUMENTO.get(t.tipo_documento) ?? t.tipo_documento} ${numero}`;
  }

  protected nuevoTercero(): void {
    this.dialogoTercero()?.abrir();
  }

  protected editarTercero(t: TerceroContable): void {
    this.dialogoTercero()?.abrir(t);
  }

  protected terceroGuardado(t: TerceroContable): void {
    this.estado.ponerTercero(t);
    this.toast.exito(`Tercero ${t.nombre} guardado.`);
  }

  protected nuevoCentro(): void {
    this.dialogoCentro()?.abrir();
  }

  protected editarCentro(c: CentroCosto): void {
    this.dialogoCentro()?.abrir(c);
  }

  protected centroGuardado(c: CentroCosto): void {
    this.estado.ponerCentro(c);
    this.toast.exito(`Centro de costo ${c.codigo} guardado.`);
  }

  private normal(s: string): string {
    return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  }
}
