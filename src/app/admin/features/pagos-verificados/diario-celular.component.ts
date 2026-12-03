import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, filter, map, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { CircleAlert, Loader2, X } from '../../../core/icons/phosphor';

import { PagosVerificadosService } from '../../data-access/pagos-verificados.service';
import { DiarioCelular } from '../../models/pagos-verificados.models';
import { HORAS_DIARIO, horaDelEvento, tonoEvento } from './diario-celular.logic';
import { haceCuanto } from './salud-celulares.logic';

type Resultado = { ok: true; datos: DiarioCelular } | { ok: false; mensaje: string };

/**
 * DiarioCelularComponent — el diario de diagnóstico de UN celular con EscalApp Cobros (1.2.1).
 *
 * Línea de tiempo de lo que el celular apuntó (arrancó, Android la cerró y por qué, el lector se
 * desconectó…) y arriba el resumen de 24 h. Los textos ya vienen traducidos del backend
 * (`GET /admin/pagos/celulares/:id/diario`, contrato §2.3): el diccionario vive en un solo sitio.
 */
@Component({
  selector: 'app-diario-celular',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Loader2, X }),
    },
  ],
  templateUrl: './diario-celular.component.html',
  styleUrl: './diario-celular.component.scss',
})
export class DiarioCelularComponent {
  private readonly api = inject(PagosVerificadosService);
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));

  readonly idLector = input.required<number>();
  readonly nombre = input<string | null>(null);
  readonly cerrar = output<void>();

  protected readonly opcionesHoras = HORAS_DIARIO;
  protected readonly horaDelEvento = horaDelEvento;
  protected readonly tonoEvento = tonoEvento;

  readonly horas = signal(48);
  readonly cargando = signal(true);
  readonly datos = signal<DiarioCelular | null>(null);
  readonly error = signal<string | null>(null);
  private readonly ahora = signal(Date.now());

  protected readonly eventos = computed(() => this.datos()?.eventos ?? []);
  protected readonly resumen = computed(() => this.datos()?.resumen ?? null);
  /** Rojo si Android la cerró 3 veces o más en 24 h; ámbar con 1 o 2. */
  protected readonly tonoResumen = computed(() => {
    const n = this.resumen()?.cierres_24h ?? 0;
    return n >= 3 ? 'malo' : n > 0 ? 'aviso' : 'bien';
  });

  constructor() {
    const pedido = computed(() => ({ id: this.idLector(), horas: this.horas() }));
    toObservable(pedido)
      .pipe(
        filter(() => this.navegador),
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        // switchMap: cambiar de celular o de ventana cancela la petición anterior.
        switchMap(({ id, horas }) =>
          this.api.diario(id, horas).pipe(
            map((datos): Resultado => ({ ok: true, datos })),
            catchError((err) =>
              of<Resultado>({
                ok: false,
                mensaje: err?.error?.message ?? 'No se pudo cargar el diario del celular.',
              }),
            ),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((r) => {
        this.ahora.set(Date.now());
        this.cargando.set(false);
        if (r.ok) this.datos.set(r.datos);
        else this.error.set(r.mensaje);
      });
  }

  protected hace(iso: string | null | undefined): string {
    return haceCuanto(iso, this.ahora());
  }
}
