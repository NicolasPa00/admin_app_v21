import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { Check, TriangleAlert } from '../../../../core/icons/phosphor';

import { fechaCorta, miles, textoDias } from '../facturacion-textos';
import { RangoVista, textoAlerta } from './fe-rangos';

/**
 * La tarjeta de UN rango de numeración: tipo y prefijo, cuánto se ha usado, el siguiente número y,
 * si lo autorizó la DIAN, su resolución y vencimiento. La usan «Numeración» y «Otros documentos».
 */
@Component({
  selector: 'app-fe-rango',
  standalone: true,
  imports: [LucideAngularModule],
  templateUrl: './fe-rango.component.html',
  styleUrl: './fe-rango.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ Check, TriangleAlert }),
    },
  ],
})
export class FeRangoComponent {
  readonly r = input.required<RangoVista>();
  /** Enseña «Usar este rango». */
  readonly usable = input(false);
  /** Hay otra acción en curso: el botón espera. */
  readonly ocupado = input(false);
  readonly usar = output<void>();

  protected readonly fechaCorta = fechaCorta;
  protected readonly miles = miles;
  protected readonly textoDias = textoDias;
  protected readonly textoAlerta = textoAlerta;
}
