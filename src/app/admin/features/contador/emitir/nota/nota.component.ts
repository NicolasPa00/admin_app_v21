import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  CircleAlert,
  Info,
  Loader2,
  Plus,
  Trash2,
  TriangleAlert,
} from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../../../shared/toast/toast.service';
import { dinero } from '../../contador-utils';
import { EmisionContadorService, errorDeEmision, nuevaLlave } from '../emision.service';
import {
  LineasDocumento,
  NotaCreditoPeticion,
  NotaDebitoPeticion,
  ResumenEmision,
} from '../emision.models';

export type ClaseNota = 'NC' | 'ND';

/**
 * Conceptos de nota crédito y débito que ofrece el portal. [NV] Los textos siguen la tabla de
 * conceptos de corrección del anexo técnico 1.9; el 2 de la NC (anulación) no está aquí: anular
 * una factura manual tiene su propio botón y una venta de caja se anula en Caja.
 */
export const CONCEPTOS_NC: { codigo: NotaCreditoPeticion['concepto']; texto: string }[] = [
  { codigo: '1', texto: 'Devolución parcial de bienes o servicio no aceptado' },
  { codigo: '3', texto: 'Rebaja o descuento' },
  { codigo: '4', texto: 'Ajuste de precio' },
  { codigo: '5', texto: 'Otros' },
];
export const CONCEPTOS_ND: { codigo: NotaDebitoPeticion['concepto']; texto: string }[] = [
  { codigo: '1', texto: 'Intereses' },
  { codigo: '2', texto: 'Gastos por cobrar' },
  { codigo: '3', texto: 'Cambio del valor' },
  { codigo: '4', texto: 'Otros' },
];

interface LineaDebito {
  id: number;
  descripcion: string;
  cantidad: number;
  valor: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Nota crédito o débito sobre una factura de la empresa (matriz §1). La NC devuelve unidades de
 * las líneas de la factura (nunca más de lo que queda); la ND cobra un valor adicional en líneas
 * libres, sin impuesto. Concepto y motivo (10 a 250 caracteres) son obligatorios.
 */
@Component({
  selector: 'app-nota-contador',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Info, Loader2, Plus, Trash2, TriangleAlert }),
    },
  ],
  templateUrl: './nota.component.html',
  styleUrls: ['../emitir-comun.scss', './nota.component.scss'],
})
export class NotaContadorComponent {
  private readonly emision = inject(EmisionContadorService);
  private readonly toast = inject(ToastService);

  readonly idNegocio = input.required<number>();
  readonly emitido = output<ResumenEmision>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly dinero = dinero;
  protected readonly CONCEPTOS_NC = CONCEPTOS_NC;
  protected readonly CONCEPTOS_ND = CONCEPTOS_ND;

  private llave = '';
  private secuencia = 0;

  protected readonly clase = signal<ClaseNota>('NC');
  protected readonly factura = signal<{ id: string; numero: string | null } | null>(null);
  protected readonly datos = signal<LineasDocumento | null>(null);
  protected readonly cargando = signal(false);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly concepto = signal<string>('');
  protected readonly motivo = signal('');
  /** NC: unidades a devolver por `orden` de la línea de la factura. */
  protected readonly devolver = signal<Record<number, number>>({});
  /** ND: líneas libres. */
  protected readonly debitos = signal<LineaDebito[]>([]);
  /** Segundo paso: el resumen y «Sí, emitir» (la nota no se deshace ante la DIAN). */
  protected readonly revisando = signal(false);
  protected readonly nombreConcepto = computed(() => {
    const lista: readonly { codigo: string; texto: string }[] =
      this.clase() === 'NC' ? CONCEPTOS_NC : CONCEPTOS_ND;
    return lista.find((c) => c.codigo === this.concepto())?.texto ?? this.concepto();
  });

  protected readonly totalNc = computed(() => {
    const d = this.datos();
    if (!d) return 0;
    const pedido = this.devolver();
    return r2(
      d.lineas.reduce(
        (s, l) => s + (pedido[l.orden] ?? 0) * (l.cantidad > 0 ? l.total / l.cantidad : 0),
        0,
      ),
    );
  });
  protected readonly totalNd = computed(() =>
    r2(this.debitos().reduce((s, l) => s + (Number(l.cantidad) || 0) * (Number(l.valor) || 0), 0)),
  );
  protected readonly total = computed(() =>
    this.clase() === 'NC' ? this.totalNc() : this.totalNd(),
  );

  protected readonly faltan = computed(() => {
    const f: string[] = [];
    if (!this.concepto()) f.push('el concepto');
    const m = this.motivo().trim().length;
    if (m < 10 || m > 250) f.push('el motivo (10 a 250 caracteres)');
    if (this.clase() === 'NC') {
      const d = this.datos();
      const pedido = this.devolver();
      const algo = Object.values(pedido).some((n) => n > 0);
      if (!algo) f.push('al menos una unidad para devolver');
      if (d && d.lineas.some((l) => (pedido[l.orden] ?? 0) > l.disponible + 1e-9))
        f.push('cantidades dentro de lo que queda');
    } else if (
      this.debitos().some((l) => !l.descripcion.trim() || !(l.cantidad > 0) || !(l.valor > 0))
    ) {
      f.push('descripción, cantidad y valor de cada línea');
    }
    return f;
  });

  abrir(clase: ClaseNota, doc: { id: string; numero: string | null }): void {
    this.llave = nuevaLlave();
    this.clase.set(clase);
    this.factura.set(doc);
    this.datos.set(null);
    this.error.set(null);
    this.concepto.set('');
    this.motivo.set('');
    this.devolver.set({});
    this.debitos.set([{ id: ++this.secuencia, descripcion: '', cantidad: 1, valor: 0 }]);
    this.revisando.set(false);
    const d = this.dialogo()?.nativeElement;
    if (d && !d.open) d.showModal();
    if (clase === 'NC') {
      this.cargando.set(true);
      this.emision.lineas(this.idNegocio(), doc.id).subscribe({
        next: (datos) => {
          this.datos.set(datos);
          this.cargando.set(false);
        },
        error: (err) => {
          this.cargando.set(false);
          this.error.set(
            errorDeEmision(err, 'No se pudieron leer las líneas de la factura.').message,
          );
        },
      });
    }
  }

  cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected ponerDevolver(orden: number, valor: string): void {
    const n = Math.max(0, Number(valor) || 0);
    this.devolver.update((d) => ({ ...d, [orden]: n }));
  }

  protected todo(orden: number, disponible: number): void {
    this.devolver.update((d) => ({ ...d, [orden]: disponible }));
  }

  protected agregarDebito(): void {
    this.debitos.update((ls) => [
      ...ls,
      { id: ++this.secuencia, descripcion: '', cantidad: 1, valor: 0 },
    ]);
  }

  protected quitarDebito(id: number): void {
    this.debitos.update((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls));
  }

  protected ponerDebito(
    id: number,
    campo: 'descripcion' | 'cantidad' | 'valor',
    valor: string,
  ): void {
    this.debitos.update((ls) =>
      ls.map((l) =>
        l.id !== id ? l : { ...l, [campo]: campo === 'descripcion' ? valor : Number(valor) || 0 },
      ),
    );
  }

  /** Lo que viaja (lo prueba el spec). */
  peticionNc(): NotaCreditoPeticion {
    const pedido = this.devolver();
    return {
      concepto: this.concepto() as NotaCreditoPeticion['concepto'],
      motivo: this.motivo().trim(),
      lineas: Object.entries(pedido)
        .filter(([, n]) => n > 0)
        .map(([orden, cantidad]) => ({ orden: Number(orden), cantidad })),
    };
  }

  peticionNd(): NotaDebitoPeticion {
    return {
      concepto: this.concepto() as NotaDebitoPeticion['concepto'],
      motivo: this.motivo().trim(),
      lineas: this.debitos().map((l) => ({
        descripcion: l.descripcion.trim(),
        cantidad: Number(l.cantidad),
        valor_unitario: r2(Number(l.valor)),
      })),
    };
  }

  protected enviar(): void {
    const doc = this.factura();
    if (!doc || this.enviando() || this.faltan().length) return;
    if (!this.revisando()) {
      this.error.set(null);
      this.revisando.set(true);
      return;
    }
    this.enviando.set(true);
    this.error.set(null);
    const peticion =
      this.clase() === 'NC'
        ? this.emision.notaCredito(this.idNegocio(), doc.id, this.peticionNc(), this.llave)
        : this.emision.notaDebito(this.idNegocio(), doc.id, this.peticionNd(), this.llave);
    peticion.subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.dialogo()?.nativeElement.close();
        this.emitido.emit(r);
        if (r.estado === 'ACEPTADO') this.toast.exito(r.mensaje);
        else if (r.estado === 'RECHAZADO' || r.estado === 'ERROR') this.toast.error(r.mensaje);
        else this.toast.info(r.mensaje);
      },
      error: (err) => {
        this.enviando.set(false);
        this.revisando.set(false);
        this.error.set(errorDeEmision(err, 'No se pudo emitir la nota.').message);
      },
    });
  }
}
