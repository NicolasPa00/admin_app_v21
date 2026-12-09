import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, of, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  Download,
  Info,
  Loader2,
  RefreshCw,
  ShoppingCart,
  TriangleAlert,
  XCircle,
} from '../../../../../core/icons/phosphor';

import { ContadorService, guardarArchivo } from '../../../../data-access/contador.service';
import { InformeEfectivo } from '../../../../models/contador.models';
import { ToastService } from '../../../../../shared/toast/toast.service';
import { FichaEstado } from '../../ficha-empresa/ficha-estado';
import {
  SEMAFORO_EFECTIVO,
  anioDe,
  diaCorto,
  dinero,
  mensajeDeError,
  mensajeDeErrorDescarga,
  numero,
  periodoActual,
  porcentaje,
  tonoProporcion,
} from '../../contador-utils';

const ANIOS_ATRAS = 4;

/**
 * Pagos en efectivo de las compras (art. 771-5 ET) — detalle de la tarjeta de Compras.
 *
 * Es un indicador orientativo: EscalApp solo ve lo que el negocio registró aquí, y la decisión fiscal
 * es de la contadora. Los límites salen del servidor (con la UVT del año); esta pantalla solo los
 * pinta con su barra de proporción y su semáforo (siempre con palabra, nunca solo color).
 */
@Component({
  selector: 'app-compras-efectivo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, RouterLink],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        ArrowLeft,
        CircleAlert,
        CircleCheck,
        Download,
        Info,
        Loader2,
        RefreshCw,
        ShoppingCart,
        TriangleAlert,
        XCircle,
      }),
    },
  ],
  templateUrl: './efectivo.component.html',
  styleUrls: ['../../contador-comun.scss', './efectivo.component.scss'],
})
export class ComprasEfectivoComponent {
  private readonly contador = inject(ContadorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly estado = inject(FichaEstado);

  protected readonly dinero = dinero;
  protected readonly numero = numero;
  protected readonly diaCorto = diaCorto;
  protected readonly SEMAFORO = SEMAFORO_EFECTIVO;
  protected readonly tono = tonoProporcion;

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  /** El año de la URL; sin él, el del periodo de la ficha. */
  protected readonly anio = computed(() => {
    const v = Number(this.query().get('anio'));
    return Number.isInteger(v) && v >= 2000 && v <= 2100 ? v : anioDe(this.estado.periodo());
  });
  protected readonly anios = computed(() => {
    const actual = Number(periodoActual().slice(0, 4));
    const lista = Array.from({ length: ANIOS_ATRAS + 1 }, (_, i) => actual - i);
    return lista.includes(this.anio()) ? lista : [this.anio(), ...lista];
  });

  protected readonly datos = signal<InformeEfectivo | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly descargando = signal(false);
  private readonly reintentos = signal(0);

  /** Proporción para la barra: nunca pasa del 100 % de ancho, aunque el uso sí pase del tope. */
  protected ancho(proporcion: number | null | undefined): number {
    return Math.max(0, Math.min(100, (Number(proporcion) || 0) * 100));
  }

  protected readonly porcentaje = porcentaje;

  /** Lo usado de un límite como texto: 1,125 → «112,5 %». */
  protected uso(proporcion: number | null | undefined): string {
    return porcentaje((Number(proporcion) || 0) * 100);
  }

  private readonly clave = computed(() => ({
    id: this.estado.idNegocio(),
    anio: this.anio(),
    intento: this.reintentos(),
  }));

  constructor() {
    toObservable(this.clave)
      .pipe(
        filter((k) => !!k.id),
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap((k) =>
          this.contador.comprasEfectivo(k.id!, k.anio).pipe(
            catchError((err) => {
              this.error.set(mensajeDeError(err, 'No se pudo cargar el informe de efectivo.'));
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

  protected elegirAnio(anio: string): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { anio: Number(anio) || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected reintentar(): void {
    this.reintentos.update((n) => n + 1);
  }

  protected descargar(): void {
    const id = this.estado.idNegocio();
    if (!id || this.descargando()) return;
    this.descargando.set(true);
    this.contador.descargarComprasEfectivo(id, this.anio()).subscribe({
      next: (archivo) => {
        guardarArchivo(archivo);
        this.descargando.set(false);
      },
      error: async (err) => {
        this.descargando.set(false);
        this.toast.error(await mensajeDeErrorDescarga(err, 'No se pudo descargar el archivo.'));
      },
    });
  }
}
