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
import { CircleAlert, Info, Loader2 } from '../../../../../core/icons/phosphor';

import { ModalCabeceraComponent } from '../../../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../../../shared/toast/toast.service';
import { diaCorto, dinero } from '../../contador-utils';
import { errorDeEmision, nuevaLlave } from '../../emitir/emision.service';
import { hoyBogota } from '../ds-dialogo/ds-dialogo.component';
import { SoporteContadorService } from '../soporte.service';
import {
  CandidatoSemanal,
  MEDIOS_PAGO,
  OrigenSemanal,
  ResumenSoporte,
  TerceroFiscal,
} from '../soporte.models';

const ORIGEN_TEXTO: Record<OrigenSemanal, string> = {
  compra_restaurante: 'Compra',
  gasto_caja: 'Gasto de caja',
  gasto_escalapp: 'Gasto de EscalApp',
  registro_portal: 'Registro del portal',
};

/** El lunes de la semana de un día `AAAA-MM-DD` (semana de lunes a domingo, sin desfase de zona). */
export function lunesDe(dia: string): string {
  const fecha = new Date(`${dia}T12:00:00Z`);
  const desdeLunes = (fecha.getUTCDay() + 6) % 7;
  fecha.setUTCDate(fecha.getUTCDate() - desdeLunes);
  return fecha.toISOString().slice(0, 10);
}

/** El domingo de esa misma semana. */
export function domingoDe(dia: string): string {
  const fecha = new Date(`${lunesDe(dia)}T12:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + 6);
  return fecha.toISOString().slice(0, 10);
}

const clave = (c: CandidatoSemanal) => `${c.origen}:${c.id}`;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * «DS semanal»: UN documento soporte con varias operaciones del mismo vendedor en la misma semana
 * (lunes a domingo). La contadora elige el vendedor y un día de la semana; el servidor dice qué
 * compras y gastos son elegibles (sin DS propio ni en otro semanal) y ella los marca. Como los demás
 * diálogos de emisión: confirmación antes de emitir, una Idempotency-Key por apertura y doble clic
 * protegido.
 */
@Component({
  selector: 'app-ds-semanal-dialogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleAlert, Info, Loader2 }),
    },
  ],
  templateUrl: './ds-semanal-dialogo.component.html',
  styleUrls: ['../../emitir/emitir-comun.scss', './ds-semanal-dialogo.component.scss'],
})
export class DsSemanalDialogoComponent {
  private readonly soporte = inject(SoporteContadorService);
  private readonly toast = inject(ToastService);

  readonly idNegocio = input.required<number>();
  readonly emitido = output<ResumenSoporte>();

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly MEDIOS_PAGO = MEDIOS_PAGO;
  protected readonly ORIGEN_TEXTO = ORIGEN_TEXTO;
  protected readonly dinero = dinero;
  protected readonly diaCorto = diaCorto;
  protected readonly lunesDe = lunesDe;
  protected readonly domingoDe = domingoDe;
  protected readonly clave = clave;
  protected readonly hoy = signal(hoyBogota());

  protected readonly terceros = signal<TerceroFiscal[]>([]);
  protected readonly cargandoTerceros = signal(false);
  protected readonly idTercero = signal<number | null>(null);
  protected readonly semana = signal('');
  protected readonly candidatos = signal<CandidatoSemanal[]>([]);
  protected readonly cargandoCandidatos = signal(false);
  /** Si ya se buscó con el vendedor y la semana actuales (para no decir «nada» antes de buscar). */
  protected readonly buscado = signal(false);
  protected readonly marcados = signal<ReadonlySet<string>>(new Set());
  /** `''` = que el servidor lo decida (el común de las operaciones, o efectivo). */
  protected readonly medioPago = signal('');
  protected readonly motivoObligado = signal('');
  protected readonly pideMotivo = signal(false);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly revisando = signal(false);
  private llave = '';
  private busqueda = 0;

  protected readonly tercero = computed(
    () => this.terceros().find((t) => t.id_tercero === this.idTercero()) ?? null,
  );
  protected readonly seleccionados = computed(() =>
    this.candidatos().filter((c) => this.marcados().has(clave(c))),
  );
  protected readonly total = computed(() =>
    r2(this.seleccionados().reduce((a, c) => a + (Number(c.total) || 0), 0)),
  );
  protected readonly necesitaMotivo = computed(() => {
    const t = this.tercero();
    return (
      this.pideMotivo() ||
      (!!t && t.responsabilidades.includes('O-48') && !t.confirmado_obligado_motivo)
    );
  });
  protected readonly valido = computed(() => {
    const t = this.tercero();
    if (!t || t.obligado_facturar || !this.semana()) return false;
    if (this.seleccionados().length === 0) return false;
    if (this.necesitaMotivo() && this.motivoObligado().trim().length < 10) return false;
    return true;
  });

  abrir(): void {
    this.hoy.set(hoyBogota());
    this.idTercero.set(null);
    this.semana.set('');
    this.candidatos.set([]);
    this.buscado.set(false);
    this.marcados.set(new Set());
    this.medioPago.set('');
    this.motivoObligado.set('');
    this.pideMotivo.set(false);
    this.error.set(null);
    this.enviando.set(false);
    this.revisando.set(false);
    this.llave = nuevaLlave();
    this.dialogo()?.nativeElement.showModal();
    this.cargandoTerceros.set(true);
    this.soporte.terceros(this.idNegocio()).subscribe({
      next: (lista) => {
        this.terceros.set(lista.filter((t) => !t.obligado_facturar && !t.es_generico));
        this.cargandoTerceros.set(false);
      },
      error: (err) => {
        this.cargandoTerceros.set(false);
        this.error.set(errorDeEmision(err, 'No se pudieron cargar los vendedores.').message);
      },
    });
  }

  protected cerrar(): void {
    if (this.enviando()) return;
    this.dialogo()?.nativeElement.close();
  }

  protected elegirTercero(valor: string): void {
    this.idTercero.set(Number(valor) || null);
    this.pideMotivo.set(false);
    this.buscar();
  }

  protected elegirSemana(dia: string): void {
    this.semana.set(/^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : '');
    this.buscar();
  }

  /** Pide las operaciones elegibles cuando ya hay vendedor y semana; marca todas por defecto. */
  private buscar(): void {
    const tercero = this.idTercero();
    const semana = this.semana();
    this.candidatos.set([]);
    this.marcados.set(new Set());
    this.buscado.set(false);
    this.error.set(null);
    if (!tercero || !semana) return;
    const turno = ++this.busqueda;
    this.cargandoCandidatos.set(true);
    this.soporte.candidatosSemanales(this.idNegocio(), tercero, semana).subscribe({
      next: (r) => {
        if (turno !== this.busqueda) return;
        this.candidatos.set(r.items);
        this.marcados.set(new Set(r.items.map(clave)));
        this.cargandoCandidatos.set(false);
        this.buscado.set(true);
      },
      error: (err) => {
        if (turno !== this.busqueda) return;
        this.cargandoCandidatos.set(false);
        this.error.set(errorDeEmision(err, 'No se pudieron cargar las operaciones.').message);
      },
    });
  }

  protected alternar(c: CandidatoSemanal, marcado: boolean): void {
    this.marcados.update((m) => {
      const nuevo = new Set(m);
      if (marcado) nuevo.add(clave(c));
      else nuevo.delete(clave(c));
      return nuevo;
    });
  }

  protected alternarTodas(marcado: boolean): void {
    this.marcados.set(new Set(marcado ? this.candidatos().map(clave) : []));
  }

  protected emitir(): void {
    if (!this.valido() || this.enviando()) return;
    if (!this.revisando()) {
      this.error.set(null);
      this.revisando.set(true);
      return;
    }
    this.enviando.set(true);
    this.error.set(null);
    this.soporte
      .emitirSemanal(
        this.idNegocio(),
        {
          id_tercero: this.idTercero()!,
          semana: this.semana(),
          items: this.seleccionados().map((c) => ({ origen: c.origen, id: c.id })),
          medio_pago: this.medioPago() || null,
          confirmar_obligado_motivo: this.necesitaMotivo() ? this.motivoObligado().trim() : null,
        },
        this.llave,
      )
      .subscribe({
        next: (r) => {
          this.enviando.set(false);
          this.dialogo()?.nativeElement.close();
          if (r.estado === 'ACEPTADO') this.toast.exito(r.mensaje || 'Documento soporte creado');
          else if (r.estado === 'RECHAZADO' || r.estado === 'ERROR')
            this.toast.error(r.mensaje || 'La DIAN no lo aceptó. Corrígelo desde la lista.');
          else this.toast.info(r.mensaje || 'Se está procesando.');
          this.emitido.emit(r);
        },
        error: (err) => {
          this.enviando.set(false);
          this.revisando.set(false);
          const e = errorDeEmision(err, 'No se pudo crear el documento soporte semanal.');
          if (
            e.code === 'FE_DS_VENDEDOR_OBLIGADO' &&
            (e.data as unknown as { requiere_motivo?: boolean } | null)?.requiere_motivo
          ) {
            this.pideMotivo.set(true);
          }
          this.error.set(e.message);
        },
      });
  }
}
