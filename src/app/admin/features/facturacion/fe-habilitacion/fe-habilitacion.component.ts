import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, map, switchMap } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { AlertCircle, Check, KeyRound, Loader2, Save } from '../../../../core/icons/phosphor';

import { environment } from '../../../../../environments/environment';
import { ApiResponse } from '../../../../auth/models/auth.models';
import { FeRango, TipoRangoListado } from '../../../models/facturacion.models';
import { FeRangoComponent } from '../fe-rango/fe-rango.component';
import { vistasDe } from '../fe-rango/fe-rangos';

export type DocumentoHabilitacion = 'DS' | 'NOMINA';
export type EstadoHabilitacion = 'APAGADO' | 'EN_PRUEBAS' | 'ACTIVO' | 'SUSPENDIDO';

export interface Habilitacion {
  documento: DocumentoHabilitacion;
  estado: EstadoHabilitacion;
  ambiente: 'PRUEBAS' | 'PRODUCCION';
  software_id: string | null;
  tiene_pin: boolean;
  test_set_id: string | null;
  habilitado_en: string | null;
}

interface Formulario {
  software_id: string;
  pin: string;
  test_set_id: string;
}

interface RangoForm {
  tipo_documento: 'DS' | 'NAS';
  prefijo: string;
  desde: string;
  hasta: string;
  resolucion: string;
  vigencia_desde: string;
  vigencia_hasta: string;
}

const RANGO_VACIO: RangoForm = {
  tipo_documento: 'DS',
  prefijo: '',
  desde: '',
  hasta: '',
  resolucion: '',
  vigencia_desde: '',
  vigencia_hasta: '',
};

export const NOMBRE_DOCUMENTO: Record<DocumentoHabilitacion, string> = {
  DS: 'Documento soporte',
  NOMINA: 'Nómina electrónica',
};
export const TEXTO_ESTADO: Record<EstadoHabilitacion, string> = {
  APAGADO: 'Apagado',
  EN_PRUEBAS: 'En pruebas',
  ACTIVO: 'Activo (producción)',
  SUSPENDIDO: 'Suspendido',
};
/** Tono del sello de cada estado (apagado neutro, pruebas informativo, activo verde, suspendido rojo). */
export const TONO_ESTADO: Record<EstadoHabilitacion, 'neutral' | 'info' | 'success' | 'error'> = {
  APAGADO: 'neutral',
  EN_PRUEBAS: 'info',
  ACTIVO: 'success',
  SUSPENDIDO: 'error',
};

/**
 * «Habilitación DS / Nómina» dentro de Emisión (solo super admin; ADR-034 Enmienda 1 §6). El
 * documento soporte y la nómina electrónica se registran ante la DIAN APARTE de la factura: otro
 * Software ID, su PIN y su TestSetId. Nacen APAGADOS; EN_PRUEBAS emite en habilitación con la marca
 * de prueba; ACTIVO exige producción, software, PIN y (DS) un rango DS en uso. El PIN nunca vuelve
 * del servidor: solo `tiene_pin`.
 *
 * El estado es el ÚNICO control: el ambiente sale de él (en pruebas → habilitación; activo →
 * producción). Antes había además un selector de ambiente, y los dos podían decir cosas opuestas.
 * Los rangos se pintan con la misma tarjeta de «Numeración» (`app-fe-rango`).
 */
@Component({
  selector: 'app-fe-habilitacion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, FeRangoComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ AlertCircle, Check, KeyRound, Loader2, Save }),
    },
  ],
  templateUrl: './fe-habilitacion.component.html',
  styleUrls: ['./fe-habilitacion.component.scss'],
})
export class FeHabilitacionComponent {
  private readonly http = inject(HttpClient);

  readonly idNegocio = input.required<number>();
  /**
   * Qué documento se enseña (la pantalla de Facturación tiene una pestaña para cada uno); null,
   * los dos.
   */
  readonly documento = input<DocumentoHabilitacion | null>(null);
  /** Los rangos del negocio (los trae la emisión); de aquí se toman los de DS y nómina. */
  readonly rangos = input<FeRango[]>([]);
  /** Se registró o cambió un rango: la pantalla vuelve a leer la emisión. */
  readonly cambioRangos = output<void>();

  /** Las tarjetas de rango de cada documento. */
  protected readonly vistas = computed(() => {
    const r = this.rangos();
    const tipos: Record<DocumentoHabilitacion, TipoRangoListado[]> = {
      DS: ['DS', 'NAS'],
      NOMINA: ['NI', 'NA'],
    };
    return { DS: vistasDe(r, tipos.DS), NOMINA: vistasDe(r, tipos.NOMINA) };
  });
  /** «Registrar un rango» abre el formulario (abierto de entrada si no hay ninguno). */
  protected readonly abiertoRango = signal<Record<DocumentoHabilitacion, boolean>>({
    DS: false,
    NOMINA: false,
  });
  protected formularioRangoAbierto(doc: DocumentoHabilitacion): boolean {
    return this.abiertoRango()[doc] || this.vistas()[doc].length === 0;
  }
  protected alternarRango(doc: DocumentoHabilitacion): void {
    const abierto = this.formularioRangoAbierto(doc);
    this.abiertoRango.update((a) => ({ ...a, [doc]: !abierto }));
  }

  protected readonly NOMBRE = NOMBRE_DOCUMENTO;
  protected readonly TEXTO_ESTADO = TEXTO_ESTADO;
  protected readonly TONO_ESTADO = TONO_ESTADO;
  protected readonly ESTADOS: EstadoHabilitacion[] = [
    'APAGADO',
    'EN_PRUEBAS',
    'ACTIVO',
    'SUSPENDIDO',
  ];
  protected readonly lista = signal<Habilitacion[]>([]);
  protected readonly visibles = computed(() => {
    const doc = this.documento();
    return doc ? this.lista().filter((h) => h.documento === doc) : this.lista();
  });
  /**
   * Numeración de la nómina: prefijo y rango los elige el empleador (sin resolución de la DIAN).
   * Nace con la que está en uso; vacía si no hay ninguna (antes nacía en «NE» desde 1 y parecía
   * que ya estaba registrada).
   */
  protected readonly numeracionNomina = signal({ prefijo: '', desde: '', hasta: '' });
  protected readonly formularios = signal<Record<DocumentoHabilitacion, Formulario>>({
    DS: { software_id: '', pin: '', test_set_id: '' },
    NOMINA: { software_id: '', pin: '', test_set_id: '' },
  });
  protected readonly rango = signal<RangoForm>({ ...RANGO_VACIO });
  protected readonly cargando = signal(true);
  protected readonly ocupado = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);

  constructor() {
    effect(() => {
      const id = this.idNegocio();
      untracked(() => this.cargar(id));
    });
    // La numeración de la nómina se prellena con el rango en uso cada vez que llegan los rangos.
    effect(() => {
      const enUso = this.rangos().find((r) => r.tipo_documento === 'NI' && r.en_uso);
      untracked(() =>
        this.numeracionNomina.set({
          prefijo: enUso?.prefijo ?? '',
          desde: enUso?.rango_desde != null ? String(enUso.rango_desde) : '',
          hasta: enUso?.rango_hasta != null ? String(enUso.rango_hasta) : '',
        }),
      );
    });
  }

  /** El ambiente sale del estado: solo ACTIVO es producción. */
  private ambienteDe(estado: EstadoHabilitacion): 'PRUEBAS' | 'PRODUCCION' {
    return estado === 'ACTIVO' ? 'PRODUCCION' : 'PRUEBAS';
  }

  private estadoDe(doc: DocumentoHabilitacion): EstadoHabilitacion {
    return this.lista().find((h) => h.documento === doc)?.estado ?? 'APAGADO';
  }

  private url(id: number, resto = ''): string {
    return `${environment.apiUrl}/negocios/${id}/facturacion-electronica/habilitacion${resto}`;
  }

  private cargar(id: number, { silencioso = false } = {}): void {
    if (!silencioso) this.cargando.set(true);
    this.error.set(null);
    this.http
      .get<ApiResponse<Habilitacion[]>>(this.url(id))
      .pipe(map((r) => r.data ?? []))
      .subscribe({
        next: (lista) => {
          if (id !== this.idNegocio()) return; // llegó tarde: ya se cambió de negocio
          this.lista.set(lista);
          const f = { ...this.formularios() };
          for (const h of lista) {
            f[h.documento] = {
              software_id: h.software_id ?? '',
              pin: '',
              test_set_id: h.test_set_id ?? '',
            };
          }
          this.formularios.set(f);
          this.cargando.set(false);
        },
        error: (err) => {
          if (id !== this.idNegocio()) return;
          this.cargando.set(false);
          this.error.set(this.mensaje(err, 'No se pudo leer la habilitación.'));
        },
      });
  }

  protected campo(doc: DocumentoHabilitacion, clave: keyof Formulario, valor: string): void {
    this.formularios.update((f) => ({ ...f, [doc]: { ...f[doc], [clave]: valor } }));
  }

  protected campoRango(clave: keyof RangoForm, valor: string): void {
    this.rango.update((r) => ({ ...r, [clave]: valor }));
  }

  /** El cuerpo del PUT de datos, con el ambiente que corresponde a `estado`. */
  private cuerpoDatos(doc: DocumentoHabilitacion, estado: EstadoHabilitacion) {
    const f = this.formularios()[doc];
    return {
      software_id: f.software_id.trim(),
      pin: f.pin.trim() || null,
      test_set_id: f.test_set_id.trim() || null,
      ambiente: this.ambienteDe(estado),
    };
  }

  protected guardar(doc: DocumentoHabilitacion): void {
    if (this.formularios()[doc].software_id.trim().length < 3) {
      this.error.set('Escribe el Software ID que dio la DIAN para este documento.');
      return;
    }
    this.ejecutar(
      `guardar-${doc}`,
      this.http.put(
        this.url(this.idNegocio(), `/${doc}`),
        this.cuerpoDatos(doc, this.estadoDe(doc)),
      ),
      `${NOMBRE_DOCUMENTO[doc]}: datos guardados.`,
    );
  }

  /** Pasar a ACTIVO (producción) se confirma: desde ahí cada documento tiene validez ante la DIAN. */
  protected readonly confirmandoActivo = signal<DocumentoHabilitacion | null>(null);

  protected cambiarEstado(doc: DocumentoHabilitacion, estado: EstadoHabilitacion): void {
    if (estado === 'ACTIVO' && this.confirmandoActivo() !== doc) {
      this.confirmandoActivo.set(doc);
      return;
    }
    this.confirmandoActivo.set(null);
    const id = this.idNegocio();
    const patch = this.http.patch(this.url(id, `/${doc}/estado`), { estado });
    // Activar es producción: primero se deja el ambiente en producción con los datos escritos,
    // después se cambia el estado. Así no hay un segundo control que lo contradiga.
    const llamada =
      estado === 'ACTIVO'
        ? this.http
            .put(this.url(id, `/${doc}`), this.cuerpoDatos(doc, 'ACTIVO'))
            .pipe(switchMap(() => patch))
        : patch;
    this.ejecutar(
      `estado-${doc}`,
      llamada,
      `${NOMBRE_DOCUMENTO[doc]}: ${TEXTO_ESTADO[estado].toLowerCase()}.`,
    );
  }

  protected campoNomina(clave: 'prefijo' | 'desde' | 'hasta', valor: string): void {
    this.numeracionNomina.update((n) => ({ ...n, [clave]: valor }));
  }

  protected registrarNumeracionNomina(): void {
    const n = this.numeracionNomina();
    const desde = Number(n.desde);
    const hasta = Number(n.hasta);
    if (!Number.isInteger(desde) || !Number.isInteger(hasta) || desde < 1 || hasta < desde) {
      this.error.set(
        'Escribe un rango válido: «desde» y «hasta» enteros, y «hasta» mayor o igual.',
      );
      return;
    }
    this.ejecutar(
      'nomina-numeracion',
      this.http.put(
        `${environment.apiUrl}/negocios/${this.idNegocio()}/facturacion-electronica/nomina/numeracion`,
        { prefijo: n.prefijo.trim().toUpperCase(), desde, hasta },
      ),
      'Numeración de la nómina guardada y en uso.',
      () => {
        this.abiertoRango.update((a) => ({ ...a, NOMINA: false }));
        this.cambioRangos.emit();
      },
    );
  }

  protected registrarRango(): void {
    const r = this.rango();
    const cuerpo: Record<string, unknown> = {
      tipo_documento: r.tipo_documento,
      prefijo: r.prefijo.trim() || null,
      desde: Number(r.desde),
      hasta: Number(r.hasta),
    };
    if (r.tipo_documento === 'DS') {
      Object.assign(cuerpo, {
        resolucion: r.resolucion.trim(),
        vigencia_desde: r.vigencia_desde,
        vigencia_hasta: r.vigencia_hasta,
      });
    }
    this.ejecutar(
      'rango',
      this.http.post(this.url(this.idNegocio(), '/DS/rangos'), cuerpo),
      'Rango registrado.',
      () => {
        this.rango.set({ ...RANGO_VACIO });
        this.abiertoRango.update((a) => ({ ...a, DS: false }));
        this.cambioRangos.emit();
      },
    );
  }

  private ejecutar(
    clave: string,
    llamada: Observable<unknown>,
    ok: string,
    despues?: () => void,
  ): void {
    this.ocupado.set(clave);
    this.error.set(null);
    this.aviso.set(null);
    llamada.subscribe({
      next: () => {
        this.ocupado.set(null);
        this.aviso.set(ok);
        despues?.();
        this.cargar(this.idNegocio(), { silencioso: true });
      },
      error: (err) => {
        this.ocupado.set(null);
        this.error.set(this.mensaje(err, 'No se pudo guardar.'));
      },
    });
  }

  private mensaje(err: unknown, porDefecto: string): string {
    if (err instanceof HttpErrorResponse) {
      const cuerpo = err.error as { message?: string; errors?: { msg?: string }[] } | null;
      return cuerpo?.errors?.[0]?.msg || cuerpo?.message || porDefecto;
    }
    return porDefecto;
  }
}
