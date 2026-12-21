import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Check,
  CircleCheck,
  Download,
  FileText,
  Loader2,
  Send,
  TriangleAlert,
  X,
} from '../../../../core/icons/phosphor';

import {
  CertificadosNubexService,
  DocumentoSolicitud,
  HallazgoRevision,
  SolicitudCertificado,
  SolicitudEnRevision,
  TipoCertificado,
} from '../../../data-access/certificados-nubex.service';

export const MOTIVO_MIN = 10;
export const MOTIVO_MAX = 500;

const TIPOS: Record<TipoCertificado, string> = {
  persona_natural: 'Persona natural',
  persona_juridica: 'Persona jurídica',
  representacion_legal: 'Representación legal',
};

const DOCUMENTOS: Record<string, string> = {
  rut: 'RUT',
  cedula: 'Cédula',
  cedula_frente: 'Cédula',
  camara_comercio: 'Cámara de Comercio',
};

export type TonoHallazgo = 'bloqueo' | 'advertencia' | 'ok';

/** Lo que pasó con la solicitud, para que quien la contiene vuelva a leer y lo diga. */
export interface ResultadoRevision {
  /** `no_salio`: se aprobó pero el proveedor la rechazó (o no contestó): ya no está en revisión. */
  accion: 'aprobada' | 'devuelta' | 'no_salio';
  solicitud: SolicitudCertificado;
  /** Con `no_salio`, el porqué, listo para enseñarlo. */
  mensaje?: string;
}

/**
 * Códigos con los que aprobar falla DESPUÉS de que la solicitud dejó la revisión: el proveedor la
 * rechazó (`NUBEX_*`, queda «fallida» y sin documentos), no contestó (`CERT_SIN_CONFIRMAR`) u
 * otra pestaña ya la resolvió (`CERT_NO_EN_REVISION`). Con ellos la tarjeta no puede quedarse en
 * la cola como si nada: sus documentos ya no existen y volver a aprobar solo daría otro error.
 */
export function salioDeRevision(code: unknown): boolean {
  return (
    typeof code === 'string' &&
    (code.startsWith('NUBEX_') || code === 'CERT_SIN_CONFIRMAR' || code === 'CERT_NO_EN_REVISION')
  );
}

/**
 * Una solicitud de certificado que pidió un negocio desde su app y espera al super admin: sus
 * datos, sus PDF (se DESCARGAN, nunca se pintan aquí: son de un tercero y pueden ser hostiles),
 * lo que encontró la revisión automática, y las dos salidas — aprobarla (sale para la entidad de
 * certificación y, si no es de prueba, se cobra) o devolverla con un motivo que el dueño verá.
 * La usan la cola de todos los negocios y la pestaña Certificado de un negocio.
 */
@Component({
  selector: 'app-fe-certificado-revision',
  standalone: true,
  imports: [LucideAngularModule],
  templateUrl: './fe-certificado-revision.component.html',
  styleUrl: './fe-certificado-revision.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Check,
        CircleCheck,
        Download,
        FileText,
        Loader2,
        Send,
        TriangleAlert,
        X,
      }),
    },
  ],
})
export class FeCertificadoRevisionComponent {
  private readonly api = inject(CertificadosNubexService);
  private readonly documento = inject(DOCUMENT);

  readonly solicitud = input.required<SolicitudEnRevision>();
  /** El servidor solo deja pedir de prueba: el control queda fijo y se explica por qué. */
  readonly soloPruebas = input(true);
  /** En la cola de todos los negocios se dice de quién es; dentro de un negocio sobra. */
  readonly conNegocio = input(true);
  readonly resuelta = output<ResultadoRevision>();

  readonly modo = signal<'aprobar' | 'devolver' | null>(null);
  readonly esPrueba = signal(true);
  readonly confirmandoReal = signal(false);
  readonly motivo = signal('');
  readonly trabajando = signal(false);
  readonly descargando = signal<DocumentoSolicitud | null>(null);
  readonly error = signal<string | null>(null);
  readonly erroresDocumentos = signal<HallazgoRevision[]>([]);

  readonly minMotivo = MOTIVO_MIN;
  readonly maxMotivo = MOTIVO_MAX;

  readonly pruebaEfectiva = computed(() => this.soloPruebas() || this.esPrueba());
  readonly bloqueos = computed(() => this.solicitud().revision?.bloqueos ?? []);
  readonly hayAdvertencias = computed(
    () => (this.solicitud().revision?.advertencias?.length ?? 0) > 0,
  );
  readonly puedeAprobar = computed(() => !this.bloqueos().length && !this.trabajando());
  readonly largoMotivo = computed(() => this.motivo().trim().length);
  readonly motivoValido = computed(
    () => this.largoMotivo() >= MOTIVO_MIN && this.largoMotivo() <= MOTIVO_MAX,
  );

  /** Primero lo que impide, luego lo que hay que mirar, al final lo que salió bien. */
  readonly hallazgos = computed<{ tono: TonoHallazgo; h: HallazgoRevision }[]>(() => {
    const r = this.solicitud().revision;
    if (!r) return [];
    return [
      ...(r.bloqueos ?? []).map((h) => ({ tono: 'bloqueo' as const, h })),
      ...(r.advertencias ?? []).map((h) => ({ tono: 'advertencia' as const, h })),
      ...(r.verificaciones ?? []).map((h) => ({ tono: 'ok' as const, h })),
    ];
  });

  readonly resumenRevision = computed(() => {
    const r = this.solicitud().revision;
    const b = r?.bloqueos?.length ?? 0;
    const a = r?.advertencias?.length ?? 0;
    if (b) return b === 1 ? '1 problema impide aprobarla' : `${b} problemas impiden aprobarla`;
    if (a) return a === 1 ? '1 punto para mirar' : `${a} puntos para mirar`;
    return 'Sin problemas';
  });

  constructor() {
    // Otra solicitud en el mismo hueco: nada de lo escrito para la anterior sigue valiendo.
    effect(() => {
      this.solicitud().id_solicitud;
      untracked(() => this.cerrar());
    });
  }

  abrir(modo: 'aprobar' | 'devolver'): void {
    this.cerrar();
    this.modo.set(modo);
  }

  cerrar(): void {
    this.modo.set(null);
    this.confirmandoReal.set(false);
    this.esPrueba.set(true);
    this.motivo.set('');
    this.error.set(null);
    this.erroresDocumentos.set([]);
  }

  /** De prueba sale de una vez; la real pide antes la confirmación de que se cobra. */
  enviar(): void {
    if (!this.puedeAprobar()) return;
    if (!this.pruebaEfectiva() && !this.confirmandoReal()) {
      this.confirmandoReal.set(true);
      return;
    }
    const s = this.solicitud();
    this.empezar();
    this.api.aprobar(s.id_negocio, s.id_solicitud, this.pruebaEfectiva()).subscribe({
      next: (r) => this.terminar('aprobada', r),
      error: (e) => {
        if (e instanceof HttpErrorResponse && salioDeRevision(e.error?.code)) {
          this.trabajando.set(false);
          this.cerrar();
          this.resuelta.emit({ accion: 'no_salio', solicitud: s, mensaje: this.mensaje(e) });
          return;
        }
        this.fallar(e);
      },
    });
  }

  devolver(): void {
    if (!this.motivoValido() || this.trabajando()) return;
    const s = this.solicitud();
    this.empezar();
    this.api.devolver(s.id_negocio, s.id_solicitud, this.motivo().trim()).subscribe({
      next: (r) => this.terminar('devuelta', r),
      error: (e) => this.fallar(e),
    });
  }

  /** El PDF va al equipo con un enlace de descarga; la URL temporal se suelta enseguida. */
  descargar(doc: DocumentoSolicitud): void {
    if (this.descargando()) return;
    const s = this.solicitud();
    this.descargando.set(doc);
    this.error.set(null);
    this.api.descargarDocumento(s.id_negocio, s.id_solicitud, doc).subscribe({
      next: (blob) => {
        this.descargando.set(null);
        const pdf =
          blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
        const url = URL.createObjectURL(pdf);
        const a = this.documento.createElement('a');
        a.href = url;
        a.download = this.nombreArchivo(doc);
        a.rel = 'noopener';
        a.style.display = 'none';
        this.documento.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (e) => {
        this.descargando.set(null);
        this.error.set(this.mensaje(e));
      },
    });
  }

  private empezar(): void {
    this.trabajando.set(true);
    this.error.set(null);
    this.erroresDocumentos.set([]);
  }

  private terminar(accion: ResultadoRevision['accion'], solicitud: SolicitudCertificado): void {
    this.trabajando.set(false);
    this.cerrar();
    this.resuelta.emit({ accion, solicitud });
  }

  private fallar(e: unknown): void {
    this.trabajando.set(false);
    this.confirmandoReal.set(false);
    this.error.set(this.mensaje(e));
    const lista = e instanceof HttpErrorResponse ? e.error?.errors : null;
    this.erroresDocumentos.set(
      Array.isArray(lista) ? lista.filter((x) => x && typeof x.mensaje === 'string') : [],
    );
  }

  nombreArchivo(doc: DocumentoSolicitud): string {
    const s = this.solicitud();
    const base =
      (s.negocio_nombre || '')
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || `negocio-${s.id_negocio}`;
    return `${base}-${doc.replace('_', '-')}-${s.id_solicitud}.pdf`;
  }

  textoTipo(t: TipoCertificado): string {
    return TIPOS[t] ?? t;
  }

  textoDocumento(d: string): string {
    return DOCUMENTOS[d] ?? d;
  }

  tamano(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '—';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toLocaleString('es-CO', { maximumFractionDigits: 1 })} MB`;
  }

  paginas(n: number | null): string {
    if (n == null) return 'páginas sin leer';
    return n === 1 ? '1 página' : `${n} páginas`;
  }

  fechaHora(valor: string | null | undefined): string {
    if (!valor) return '—';
    const d = new Date(valor);
    return Number.isNaN(d.getTime())
      ? '—'
      : d.toLocaleString('es-CO', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          timeZone: 'America/Bogota',
        });
  }

  private mensaje(e: unknown): string {
    if (e instanceof HttpErrorResponse) {
      if (e.status === 0) return 'No hay conexión con el servidor.';
      // Un error de la descarga llega como Blob y no trae el mensaje legible.
      const m =
        e.error && typeof e.error === 'object' && 'message' in e.error ? e.error.message : null;
      return (
        m || (e.status === 410 ? 'Los documentos ya no están guardados.' : `Error ${e.status}`)
      );
    }
    return 'Algo salió mal.';
  }
}
