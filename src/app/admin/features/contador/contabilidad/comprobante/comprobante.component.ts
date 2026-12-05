import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, map, switchMap, tap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  ArrowLeft,
  Ban,
  CircleAlert,
  CircleCheck,
  Info,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from '../../../../../core/icons/phosphor';

import { ToastService } from '../../../../../shared/toast/toast.service';
import { fechaHora } from '../../contador-utils';
import { nuevaLlave } from '../../emitir/emision.service';
import { BuscadorComponent } from '../buscador/buscador.component';
import { ConfirmarDialogoComponent } from '../confirmar-dialogo/confirmar-dialogo.component';
import { ContabilidadEstado } from '../contabilidad-estado';
import { ContabilidadService } from '../contabilidad.service';
import { Comprobante, ComprobantePeticion, Cuenta } from '../contabilidad.models';
import {
  ESTADO_COMPROBANTE,
  LineaFormulario,
  aTexto,
  errorDeContabilidad,
  esDia,
  fechaContable,
  formatoMonto,
  hoyBogota,
  leerMonto,
  lineaDesdeServidor,
  lineaNueva,
  lineaVacia,
  montoOVacio,
  problemasDeLinea,
  totalesDe,
} from '../contabilidad-utils';

type Ocupado = 'cargando' | 'guardando' | 'contabilizando' | null;

/**
 * Un comprobante contable: nuevo, borrador (editable) o contabilizado/anulado (solo lectura).
 *
 * Los totales se suman en centavos enteros mientras se escribe (`totalesDe`). «Contabilizar»
 * guarda el borrador y luego lo numera; el servidor vuelve a comprobar el cuadre (la base lo
 * garantiza con un trigger) y, si lo rechaza, su motivo se muestra traducido. Cada acción lleva su
 * Idempotency-Key, que se renueva solo cuando la acción salió bien.
 */
@Component({
  selector: 'app-comprobante',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, BuscadorComponent, ConfirmarDialogoComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        ArrowLeft,
        Ban,
        CircleAlert,
        CircleCheck,
        Info,
        Loader2,
        Pencil,
        Plus,
        RefreshCw,
        Save,
        Trash2,
        X,
      }),
    },
  ],
  templateUrl: './comprobante.component.html',
  styleUrls: [
    '../../contador-comun.scss',
    '../contabilidad-comun.scss',
    './comprobante.component.scss',
  ],
})
export class ComprobanteComponent {
  private readonly api = inject(ContabilidadService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly host = inject(ElementRef<HTMLElement>);
  protected readonly estado = inject(ContabilidadEstado);

  private readonly dialogoAnular = viewChild<ConfirmarDialogoComponent>('dlgAnular');
  private readonly dialogoEliminar = viewChild<ConfirmarDialogoComponent>('dlgEliminar');

  protected readonly ESTADO_COMPROBANTE = ESTADO_COMPROBANTE;
  protected readonly fechaContable = fechaContable;
  protected readonly fechaHora = fechaHora;
  protected readonly formatoMonto = formatoMonto;
  protected readonly montoOVacio = montoOVacio;

  protected readonly idComprobante = signal<number | null>(null);
  protected readonly comprobante = signal<Comprobante | null>(null);
  protected readonly ocupado = signal<Ocupado>(null);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly errorServidor = signal<string | null>(null);
  /** Tras un intento fallido se señalan todas las líneas con problemas, no solo las tocadas. */
  protected readonly intentado = signal(false);

  // ── Formulario ──
  protected readonly idTipo = signal<number | null>(null);
  protected readonly fecha = signal(hoyBogota());
  protected readonly descripcion = signal('');
  protected readonly lineas = signal<LineaFormulario[]>([lineaNueva(), lineaNueva()]);

  private llaveGuardar = nuevaLlave();
  private llaveContabilizar = nuevaLlave();
  private llaveAccion = nuevaLlave();
  private carga: Subscription | null = null;

  /** Nuevo o borrador: se edita. Contabilizado o anulado: solo se lee. */
  protected readonly editable = computed(() => {
    const c = this.comprobante();
    return !c || c.estado === 'BORRADOR';
  });

  protected readonly tipoElegido = computed(
    () => (this.estado.tipos() ?? []).find((t) => t.id_tipo_comprobante === this.idTipo()) ?? null,
  );

  protected readonly totales = computed(() => totalesDe(this.lineas()));
  protected readonly hayDiferencia = computed(() => this.totales().diferencia !== 0n);

  protected readonly problemas = computed(() => {
    const cuentas = this.estado.cuentasPorId();
    return new Map(
      this.lineas().map((l) => [
        l.clave,
        problemasDeLinea(l, l.id_cuenta ? cuentas.get(l.id_cuenta) : null),
      ]),
    );
  });

  protected readonly lineasConProblema = computed(
    () => [...this.problemas().values()].filter((p) => p.length > 0).length,
  );

  private readonly encabezadoValido = computed(() => !!this.idTipo() && esDia(this.fecha()));

  protected readonly puedeGuardar = computed(
    () => this.encabezadoValido() && this.lineasConProblema() === 0 && !this.ocupado(),
  );

  protected readonly puedeContabilizar = computed(
    () => this.puedeGuardar() && this.totales().cuadra,
  );

  /** Qué falta para contabilizar, en una línea (debajo del botón deshabilitado). */
  protected readonly falta = computed(() => {
    if (!this.idTipo()) return 'Elige el tipo de comprobante.';
    if (!esDia(this.fecha())) return 'Escribe la fecha.';
    const n = this.lineasConProblema();
    if (n) return n === 1 ? 'Hay una línea por completar.' : `Hay ${n} líneas por completar.`;
    const t = this.totales();
    if (t.lineasConValor < 2) return 'Un comprobante lleva al menos dos líneas con valor.';
    if (t.diferencia !== 0n) return `Falta cuadrar ${formatoMonto(abs(t.diferencia))}.`;
    if (t.debitos === 0n) return 'Escribe los valores.';
    return null;
  });

  protected readonly sinCatalogo = computed(() => {
    const cuentas = this.estado.cuentas();
    if (cuentas === null || this.estado.tipos() === null) return false;
    return (
      this.estado.opcionesCuentaMovimiento().length === 0 || this.estado.tiposActivos().length === 0
    );
  });

  constructor() {
    this.route.paramMap
      .pipe(
        map((p) => p.get('id_comprobante')),
        takeUntilDestroyed(),
      )
      .subscribe((id) => {
        const n = Number(id);
        if (id && Number.isInteger(n) && n > 0) {
          if (n !== this.idComprobante()) this.cargar(n);
        } else if (this.idComprobante() !== null) {
          // «nuevo» después de haber tenido uno: formulario limpio.
          this.carga?.unsubscribe();
          this.idComprobante.set(null);
          this.comprobante.set(null);
          this.descripcion.set('');
          this.lineas.set([lineaNueva(), lineaNueva()]);
          this.intentado.set(false);
        }
      });
  }

  protected cargar(id: number = this.idComprobante()!): void {
    const negocio = this.estado.idNegocio();
    if (!negocio || !id) return;
    this.carga?.unsubscribe();
    this.idComprobante.set(id);
    this.ocupado.set('cargando');
    this.errorCarga.set(null);
    this.carga = this.api.comprobante(negocio, id).subscribe({
      next: (c) => {
        this.ocupado.set(null);
        this.poner(c);
      },
      error: (err) => {
        this.ocupado.set(null);
        this.errorCarga.set(errorDeContabilidad(err, 'No se pudo abrir el comprobante.').message);
      },
    });
  }

  private poner(c: Comprobante): void {
    this.comprobante.set(c);
    this.idComprobante.set(c.id_comprobante);
    this.idTipo.set(c.id_tipo_comprobante);
    this.fecha.set(c.fecha);
    this.descripcion.set(c.descripcion ?? '');
    const lineas = c.lineas.map(lineaDesdeServidor);
    while (c.estado === 'BORRADOR' && lineas.length < 2) lineas.push(lineaNueva());
    this.lineas.set(lineas);
    this.intentado.set(false);
  }

  // ── Líneas ──

  protected cambiar<K extends keyof LineaFormulario>(
    clave: number,
    campo: K,
    valor: LineaFormulario[K],
  ): void {
    this.errorServidor.set(null);
    this.lineas.update((ls) =>
      ls.map((l) => {
        if (l.clave !== clave) return l;
        const nueva = { ...l, [campo]: valor };
        // Un valor en un lado borra el otro: una línea es débito o crédito, nunca los dos.
        if (campo === 'debito' && String(valor).trim()) nueva.credito = '';
        if (campo === 'credito' && String(valor).trim()) nueva.debito = '';
        return nueva;
      }),
    );
  }

  /** Al salir del campo, el valor se muestra con miles y dos decimales (si se entendió). */
  protected formatear(clave: number, campo: 'debito' | 'credito'): void {
    const l = this.lineas().find((x) => x.clave === clave);
    if (!l) return;
    const c = leerMonto(l[campo]);
    if (c === null) return;
    const texto = c === 0n ? '' : formatoMonto(c);
    if (texto !== l[campo]) {
      this.lineas.update((ls) => ls.map((x) => (x.clave === clave ? { ...x, [campo]: texto } : x)));
    }
  }

  protected agregar(enfocar = true): void {
    const nueva = lineaNueva();
    this.lineas.update((ls) => [...ls, nueva]);
    if (enfocar) this.enfocarLinea(nueva.clave);
  }

  protected quitar(clave: number): void {
    this.lineas.update((ls) => (ls.length > 1 ? ls.filter((l) => l.clave !== clave) : ls));
  }

  /** Lleva la diferencia a esta línea, del lado que la cuadra. */
  protected cuadrarCon(clave: number): void {
    const l = this.lineas().find((x) => x.clave === clave);
    if (!l) return;
    const resto =
      this.totales().diferencia + (leerMonto(l.credito) ?? 0n) - (leerMonto(l.debito) ?? 0n);
    if (resto === 0n) return;
    this.lineas.update((ls) =>
      ls.map((x) =>
        x.clave !== clave
          ? x
          : resto > 0n
            ? { ...x, debito: '', credito: formatoMonto(resto) }
            : { ...x, debito: formatoMonto(-resto), credito: '' },
      ),
    );
  }

  /** Enter en el valor de la última línea abre otra (escribir sin soltar el teclado). */
  protected enterEnValor(evento: Event, clave: number): void {
    const ls = this.lineas();
    if (ls[ls.length - 1]?.clave !== clave) return;
    evento.preventDefault();
    this.agregar();
  }

  protected cuenta(id: number | null): Cuenta | null {
    return id ? (this.estado.cuentasPorId().get(id) ?? null) : null;
  }

  protected verProblemas(l: LineaFormulario): boolean {
    if (this.intentado()) return true;
    return !!(l.debito.trim() || l.credito.trim());
  }

  private enfocarLinea(clave: number): void {
    setTimeout(() => {
      const raiz = this.host.nativeElement as HTMLElement;
      raiz.querySelector<HTMLInputElement>(`[data-linea="${clave}"] .ln__cuenta input`)?.focus();
    });
  }

  // ── Guardar y contabilizar ──

  private peticion(): ComprobantePeticion {
    return {
      id_tipo_comprobante: this.idTipo()!,
      fecha: this.fecha(),
      descripcion: this.descripcion().trim() || null,
      lineas: this.lineas()
        .filter((l) => !lineaVacia(l))
        .map((l) => ({
          id_cuenta: l.id_cuenta!,
          debito: aTexto(leerMonto(l.debito) ?? 0n),
          credito: aTexto(leerMonto(l.credito) ?? 0n),
          id_tercero: l.id_tercero,
          id_centro_costo: l.id_centro_costo,
          detalle: l.detalle.trim() || null,
        })),
    };
  }

  /** Crea o actualiza el borrador; deja el id puesto en cuanto el servidor lo da. */
  private guardarBorrador(): Observable<Comprobante> {
    const negocio = this.estado.idNegocio()!;
    const id = this.idComprobante();
    const datos = this.peticion();
    const peticion = id
      ? this.api.editarComprobante(negocio, id, datos, this.llaveGuardar)
      : this.api.crearComprobante(negocio, datos, this.llaveGuardar);
    return peticion.pipe(
      tap((c) => {
        this.llaveGuardar = nuevaLlave();
        this.idComprobante.set(c.id_comprobante);
        this.comprobante.set(c);
        if (!id) this.irA(c.id_comprobante);
      }),
    );
  }

  protected guardar(): void {
    this.intentado.set(true);
    if (!this.puedeGuardar()) return;
    this.ocupado.set('guardando');
    this.errorServidor.set(null);
    this.guardarBorrador().subscribe({
      next: () => {
        this.ocupado.set(null);
        this.toast.exito('Borrador guardado.');
      },
      error: (err) => this.fallo(err, 'No se pudo guardar el borrador.'),
    });
  }

  protected contabilizar(): void {
    this.intentado.set(true);
    if (!this.puedeContabilizar()) return;
    this.ocupado.set('contabilizando');
    this.errorServidor.set(null);
    const negocio = this.estado.idNegocio()!;
    this.guardarBorrador()
      .pipe(
        switchMap((c) => this.api.contabilizar(negocio, c.id_comprobante, this.llaveContabilizar)),
      )
      .subscribe({
        next: (c) => {
          this.ocupado.set(null);
          this.llaveContabilizar = nuevaLlave();
          this.poner(c);
          this.toast.exito(`Comprobante ${c.tipo}-${c.numero} contabilizado.`);
        },
        error: (err) => this.fallo(err, 'No se pudo contabilizar el comprobante.'),
      });
  }

  private fallo(err: unknown, porDefecto: string): void {
    this.ocupado.set(null);
    this.errorServidor.set(errorDeContabilidad(err, porDefecto).message);
    setTimeout(() =>
      (this.host.nativeElement as HTMLElement)
        .querySelector('.cbt-error')
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  /** Tras crear, la URL pasa a la del comprobante (recargar no pierde el borrador). */
  private irA(id: number): void {
    this.router.navigate(['comprobantes', id], {
      relativeTo: this.route.parent,
      queryParamsHandling: 'preserve',
      replaceUrl: true,
    });
  }

  // ── Eliminar borrador y anular ──

  protected pedirEliminar(): void {
    this.llaveAccion = nuevaLlave();
    this.dialogoEliminar()?.abrir();
  }

  protected eliminar(): void {
    const id = this.idComprobante();
    const dlg = this.dialogoEliminar();
    if (!id || !dlg) return;
    this.api.eliminarComprobante(this.estado.idNegocio()!, id, this.llaveAccion).subscribe({
      next: () => {
        dlg.listo();
        this.toast.exito('Borrador eliminado.');
        this.volver();
      },
      error: (err) =>
        dlg.fallo(errorDeContabilidad(err, 'No se pudo eliminar el borrador.').message),
    });
  }

  protected pedirAnular(): void {
    this.llaveAccion = nuevaLlave();
    this.dialogoAnular()?.abrir();
  }

  protected anular(motivo: string): void {
    const id = this.idComprobante();
    const dlg = this.dialogoAnular();
    if (!id || !dlg) return;
    this.api.anular(this.estado.idNegocio()!, id, motivo, this.llaveAccion).subscribe({
      next: (c) => {
        dlg.listo();
        this.poner(c);
        this.toast.exito(`Comprobante ${c.tipo}-${c.numero} anulado.`);
      },
      error: (err) =>
        dlg.fallo(errorDeContabilidad(err, 'No se pudo anular el comprobante.').message),
    });
  }

  protected volver(): void {
    this.router.navigate(['comprobantes'], {
      relativeTo: this.route.parent,
      queryParamsHandling: 'preserve',
    });
  }

  protected irACuentas(): void {
    this.router.navigate(['cuentas'], {
      relativeTo: this.route.parent,
      queryParamsHandling: 'preserve',
    });
  }

  protected titulo(): string {
    const c = this.comprobante();
    if (!c) return 'Nuevo comprobante';
    if (c.numero !== null) return `${c.tipo}-${c.numero} · ${c.tipo_nombre ?? ''}`;
    return `Borrador · ${c.tipo_nombre ?? c.tipo ?? ''}`;
  }

  protected totalLectura(campo: 'debitos' | 'creditos'): string {
    return formatoMonto(this.comprobante()?.totales[campo] ?? '0');
  }
}

function abs(n: bigint): bigint {
  return n < 0n ? -n : n;
}
