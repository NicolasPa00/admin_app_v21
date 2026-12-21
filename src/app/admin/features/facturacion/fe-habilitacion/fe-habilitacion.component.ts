import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { map } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { AlertCircle, Check, KeyRound, Loader2, Save } from '../../../../core/icons/phosphor';

import { environment } from '../../../../../environments/environment';
import { ApiResponse } from '../../../../auth/models/auth.models';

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
  ambiente: 'PRUEBAS' | 'PRODUCCION';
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
 */
@Component({
  selector: 'app-fe-habilitacion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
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
  /** Numeración de la nómina: prefijo y rango los elige el empleador (sin resolución de la DIAN). */
  protected readonly numeracionNomina = signal({ prefijo: 'NE', desde: '1', hasta: '' });
  protected readonly formularios = signal<Record<DocumentoHabilitacion, Formulario>>({
    DS: { software_id: '', pin: '', test_set_id: '', ambiente: 'PRUEBAS' },
    NOMINA: { software_id: '', pin: '', test_set_id: '', ambiente: 'PRUEBAS' },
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
  }

  private url(id: number, resto = ''): string {
    return `${environment.apiUrl}/negocios/${id}/facturacion-electronica/habilitacion${resto}`;
  }

  private cargar(id: number): void {
    this.cargando.set(true);
    this.error.set(null);
    this.http
      .get<ApiResponse<Habilitacion[]>>(this.url(id))
      .pipe(map((r) => r.data ?? []))
      .subscribe({
        next: (lista) => {
          this.lista.set(lista);
          const f = { ...this.formularios() };
          for (const h of lista) {
            f[h.documento] = {
              software_id: h.software_id ?? '',
              pin: '',
              test_set_id: h.test_set_id ?? '',
              ambiente: h.ambiente,
            };
          }
          this.formularios.set(f);
          this.cargando.set(false);
        },
        error: (err) => {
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

  protected guardar(doc: DocumentoHabilitacion): void {
    const f = this.formularios()[doc];
    if (f.software_id.trim().length < 3) {
      this.error.set('Escribe el Software ID que dio la DIAN para este documento.');
      return;
    }
    this.ejecutar(
      `guardar-${doc}`,
      'put',
      this.url(this.idNegocio(), `/${doc}`),
      {
        software_id: f.software_id.trim(),
        pin: f.pin.trim() || null,
        test_set_id: f.test_set_id.trim() || null,
        ambiente: f.ambiente,
      },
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
    this.ejecutar(
      `estado-${doc}`,
      'patch',
      this.url(this.idNegocio(), `/${doc}/estado`),
      { estado },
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
      'put',
      `${environment.apiUrl}/negocios/${this.idNegocio()}/facturacion-electronica/nomina/numeracion`,
      { prefijo: n.prefijo.trim().toUpperCase(), desde, hasta },
      'Numeración de la nómina guardada y en uso.',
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
      'post',
      this.url(this.idNegocio(), '/DS/rangos'),
      cuerpo,
      'Rango registrado.',
      () => this.rango.set({ ...RANGO_VACIO }),
    );
  }

  private ejecutar(
    clave: string,
    metodo: 'put' | 'patch' | 'post',
    url: string,
    cuerpo: unknown,
    ok: string,
    despues?: () => void,
  ): void {
    this.ocupado.set(clave);
    this.error.set(null);
    this.aviso.set(null);
    this.http.request(metodo.toUpperCase(), url, { body: cuerpo }).subscribe({
      next: () => {
        this.ocupado.set(null);
        this.aviso.set(ok);
        despues?.();
        this.cargar(this.idNegocio());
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
