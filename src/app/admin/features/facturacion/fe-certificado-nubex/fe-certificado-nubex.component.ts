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
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Ban,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Clock,
  Download,
  FileText,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  TriangleAlert,
  Upload,
  X,
} from '../../../../core/icons/phosphor';

import {
  CertificadosNubexService,
  ReemplazoCertificado,
  SolicitudCertificado,
  SolicitudEnRevision,
  TipoCertificado,
} from '../../../data-access/certificados-nubex.service';
import {
  FeCertificadoRevisionComponent,
  ResultadoRevision,
} from '../fe-certificado-revision/fe-certificado-revision.component';

const MAX_MB = 20;

/** Nombre de cada estado (los de Nubex y los nuestros) y su tono. */
const ESTADOS: Record<string, { texto: string; tono: 'info' | 'warning' | 'success' | 'error' }> = {
  // Los que pide el dueño desde su app: esperan al super admin antes de salir.
  en_revision: { texto: 'Por revisar', tono: 'warning' },
  devuelta: { texto: 'Devuelta', tono: 'warning' },
  cancelada: { texto: 'Cancelada por el negocio', tono: 'info' },
  vencida: { texto: 'Vencida sin revisar', tono: 'error' },
  enviando: { texto: 'Enviando', tono: 'info' },
  sin_confirmar: { texto: 'Sin confirmar', tono: 'warning' },
  fallida: { texto: 'No se envió', tono: 'error' },
  recibida: { texto: 'Recibida', tono: 'info' },
  en_validacion: { texto: 'En validación', tono: 'info' },
  enviada: { texto: 'Radicada', tono: 'info' },
  emitida: { texto: 'Emitida', tono: 'success' },
  entregada: { texto: 'Entregada', tono: 'success' },
  rechazada: { texto: 'Rechazada', tono: 'error' },
  error: { texto: 'Error de la entidad', tono: 'error' },
  revocada: { texto: 'Revocada', tono: 'error' },
};

const TIPOS: Record<TipoCertificado, string> = {
  persona_natural: 'Persona natural',
  persona_juridica: 'Persona jurídica',
  representacion_legal: 'Representación legal',
};

/** Los pasos que ve el usuario, sin la jerga de los estados de la entidad. */
const PASOS = ['Enviada', 'En validación', 'Emitida', 'Instalada'] as const;
/** Cuántos pasos lleva hechos cada estado (instalada se mira aparte, con `instalado_en`). */
const AVANCE: Record<string, number> = {
  enviando: 0,
  sin_confirmar: 0,
  fallida: 0,
  recibida: 1,
  en_validacion: 1,
  enviada: 1,
  rechazada: 1,
  error: 1,
  emitida: 3,
  entregada: 3,
};
const FALLAS = new Set(['fallida', 'rechazada', 'error']);

export type EstadoPaso = 'hecho' | 'actual' | 'pendiente' | 'error';
export type ArchivoSolicitud = 'rut' | 'cedula' | 'camara' | 'camaraRenovar';

/** Cómo llama el servidor a cada documento en sus bloqueos → la zona de archivo de esta pantalla. */
const ZONA_DE: Record<string, ArchivoSolicitud> = { rut: 'rut', cedula: 'cedula', camara_comercio: 'camara' };

/** De un 422 con la lista de bloqueos, el motivo de cada documento rechazado. */
export function rechazosDe(e: unknown): Partial<Record<ArchivoSolicitud, string>> {
  const errores = (e as { error?: { errors?: unknown } })?.error?.errors;
  const fuera: Partial<Record<ArchivoSolicitud, string>> = {};
  if (!Array.isArray(errores)) return fuera;
  for (const b of errores as { documento?: string; mensaje?: string }[]) {
    const zona = b?.documento ? ZONA_DE[b.documento] : undefined;
    if (zona && b.mensaje) fuera[zona] = fuera[zona] ? `${fuera[zona]} ${b.mensaje}` : b.mensaje;
  }
  return fuera;
}

const DOCUMENTOS: Record<string, string> = {
  rut: 'RUT',
  cedula_frente: 'Cédula (las dos caras)',
  camara_comercio: 'Cámara de Comercio',
};

/**
 * «Pedir el certificado a Nubex», dentro de la pestaña Certificado de la Emisión (solo super
 * admin). Se suben los PDF del titular, Nubex lo emite (Camerfirma) y EscalApp lo descarga
 * cifrado; si el negocio ya emitía, la renovación se instala sola, y si es su primer certificado
 * se instala aquí con el Software ID y el PIN de la DIAN.
 */
@Component({
  selector: 'app-fe-certificado-nubex',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, NgTemplateOutlet, FeCertificadoRevisionComponent],
  templateUrl: './fe-certificado-nubex.component.html',
  styleUrl: './fe-certificado-nubex.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Ojo: el selector que llega proyectado desde la Emisión lee los iconos de AQUÍ (el LUCIDE_ICONS
  // más cercano tapa al de la Emisión), así que esta lista lleva también los suyos.
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Ban,
        Check,
        ChevronDown,
        CircleAlert,
        CircleCheck,
        Clock,
        Download,
        FileText,
        Info,
        KeyRound,
        Loader2,
        RefreshCw,
        RotateCcw,
        Save,
        Send,
        ShieldCheck,
        TriangleAlert,
        Upload,
        X,
      }),
    },
  ],
})
export class FeCertificadoNubexComponent {
  private readonly api = inject(CertificadosNubexService);

  readonly idNegocio = input.required<number>();
  /** El negocio es una empresa (NIT): el tipo por defecto es persona jurídica. */
  readonly esEmpresa = input(false);
  /** Ya tiene certificado y software en la emisión: instalar no pide Software ID ni PIN. */
  readonly tieneCredenciales = input(false);
  /** Se instaló un certificado: la Emisión vuelve a leer su ficha. */
  readonly instalado = output<void>();
  /**
   * El usuario eligió «Solicitar un certificado» en el selector de la pestaña: solo entonces se
   * pinta el formulario. La solicitud en curso y el historial se ven siempre que existan.
   */
  readonly mostrarFormulario = input(false);
  /** «Cancelar» en el formulario: la pestaña vuelve al selector sin opción elegida. */
  readonly cerrar = output<void>();

  readonly cargando = signal(true);
  readonly enviando = signal(false);
  readonly trabajando = signal<number | null>(null);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  readonly solicitudes = signal<SolicitudCertificado[]>([]);
  readonly configurado = signal(false);
  readonly soloPruebas = signal(true);
  /** Zona de archivo sobre la que se arrastra un PDF, para pintarla activa. */
  readonly arrastrando = signal<ArchivoSolicitud | null>(null);

  // Formulario de la solicitud nueva
  readonly tipo = signal<TipoCertificado>('persona_natural');
  readonly vigencia = signal<12 | 24>(12);
  readonly esPrueba = signal(true);
  readonly correo = signal('');
  readonly autorizacion = signal(false);
  readonly rut = signal<File | null>(null);
  readonly cedula = signal<File | null>(null);
  readonly camara = signal<File | null>(null);

  // Acciones por fila
  readonly instalando = signal<number | null>(null);
  readonly softwareId = signal('');
  readonly pin = signal('');
  readonly revocando = signal<number | null>(null);
  readonly motivo = signal('');
  readonly renovando = signal<number | null>(null);
  readonly camaraRenovar = signal<File | null>(null);
  /** El servidor rechazó estos documentos al enviar: la zona se pinta en rojo con el motivo. */
  readonly rechazos = signal<Partial<Record<ArchivoSolicitud, string>>>({});
  readonly reemplazosDe = signal<number | null>(null);
  readonly reemplazos = signal<ReemplazoCertificado[]>([]);
  /**
   * Las solicitudes de este negocio que esperan revisión, tal como las da la cola (con sus
   * documentos y el nombre del negocio): el listado del negocio no los trae.
   */
  readonly porRevisar = signal<ReadonlyMap<number, SolicitudEnRevision>>(new Map());
  readonly errorRevision = signal<string | null>(null);

  readonly tipos = Object.entries(TIPOS) as [TipoCertificado, string][];
  readonly pideCamara = computed(() => this.tipo() !== 'persona_natural');
  readonly enTramite = computed(() =>
    this.solicitudes().some((s) => s.abierta && s.operacion !== 'revocatoria'),
  );
  /**
   * La solicitud que todavía pide algo: va en trámite o ya llegó y falta instalarla. Se destaca
   * arriba con sus pasos, en lugar del formulario de solicitar.
   */
  readonly enCurso = computed<SolicitudCertificado | null>(
    () =>
      this.solicitudes().find(
        (s) =>
          s.operacion !== 'revocatoria' && (s.abierta || (s.puede_instalar && !s.instalado_en)),
      ) ?? null,
  );
  /** Todas las demás, en el bloque «Solicitudes». */
  readonly historial = computed(() => {
    const actual = this.enCurso();
    return this.solicitudes().filter((s) => s !== actual);
  });
  readonly puedeEnviar = computed(
    () =>
      this.configurado() &&
      !this.enviando() &&
      this.autorizacion() &&
      !!this.rut() &&
      !!this.cedula() &&
      (!this.pideCamara() || !!this.camara()) &&
      (!this.correo() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.correo())),
  );

  constructor() {
    effect(() => {
      const id = this.idNegocio();
      untracked(() => {
        this.tipo.set(this.esEmpresa() ? 'persona_juridica' : 'persona_natural');
        this.limpiarFormulario();
        this.cargar(id);
      });
    });
  }

  /** `limpiar`: borra el mensaje de error (no tras una acción fallida, que lo acaba de poner). */
  cargar(id = this.idNegocio(), limpiar = true): void {
    if (!this.solicitudes().length) this.cargando.set(true);
    if (limpiar) this.error.set(null);
    this.api.listar(id).subscribe({
      next: (r) => {
        if (id !== this.idNegocio()) return;
        this.solicitudes.set(r.solicitudes);
        this.configurado.set(r.configurado);
        this.soloPruebas.set(r.solo_pruebas);
        if (r.solo_pruebas) this.esPrueba.set(true);
        this.cargando.set(false);
        if (r.solicitudes.some((s) => s.estado === 'en_revision')) this.cargarRevision(id);
        else this.porRevisar.set(new Map());
      },
      error: (e) => {
        if (id !== this.idNegocio()) return;
        this.error.set(this.mensaje(e));
        this.cargando.set(false);
      },
    });
  }

  private cargarRevision(id: number): void {
    this.errorRevision.set(null);
    this.api.colaRevision().subscribe({
      next: (r) => {
        if (id !== this.idNegocio()) return;
        this.porRevisar.set(
          new Map(r.solicitudes.filter((s) => s.id_negocio === id).map((s) => [s.id_solicitud, s])),
        );
      },
      error: (e) => {
        if (id !== this.idNegocio()) return;
        this.errorRevision.set(this.mensaje(e));
      },
    });
  }

  /** Se aprobó o se devolvió desde aquí: se dice y se vuelve a leer. */
  trasRevision(r: ResultadoRevision): void {
    if (r.accion === 'no_salio') {
      this.aviso.set(null);
      this.error.set(
        `No salió: ${r.mensaje} El negocio la ve como «No se pudo emitir» y puede enviarla de nuevo.`,
      );
      this.cargar(this.idNegocio(), false);
      return;
    }
    this.error.set(null);
    this.aviso.set(
      r.accion === 'aprobada'
        ? `Solicitud aprobada: salió para la entidad de certificación${r.solicitud.es_prueba ? ' (de prueba)' : ''}. Tarda de 1 a 48 horas hábiles.`
        : 'Solicitud devuelta: el negocio verá tu motivo y podrá enviarla de nuevo.',
    );
    this.cargar(this.idNegocio(), false);
  }

  elegirArchivo(cual: ArchivoSolicitud, evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0] ?? null;
    entrada.value = '';
    this.tomarArchivo(cual, archivo);
  }

  /** Un PDF arrastrado sobre la zona de archivo vale lo mismo que uno elegido. */
  soltarArchivo(cual: ArchivoSolicitud, evento: DragEvent): void {
    evento.preventDefault();
    this.arrastrando.set(null);
    this.tomarArchivo(cual, evento.dataTransfer?.files?.[0] ?? null);
  }

  sobreZona(cual: ArchivoSolicitud, evento: DragEvent): void {
    evento.preventDefault();
    if (this.arrastrando() !== cual) this.arrastrando.set(cual);
  }

  private tomarArchivo(cual: ArchivoSolicitud, archivo: File | null): void {
    if (!archivo) return;
    if (archivo.type !== 'application/pdf' && !archivo.name.toLowerCase().endsWith('.pdf')) {
      this.error.set('Solo PDF: la entidad de certificación no recibe fotos sueltas (JPG o PNG).');
      return;
    }
    if (archivo.size > MAX_MB * 1024 * 1024) {
      this.error.set(`«${archivo.name}» pesa más de ${MAX_MB} MB.`);
      return;
    }
    this.error.set(null);
    this.rechazos.update(({ [cual]: _, ...resto }) => resto);
    this[cual].set(archivo);
  }

  enviar(): void {
    if (!this.puedeEnviar()) return;
    const id = this.idNegocio();
    this.enviando.set(true);
    this.error.set(null);
    this.aviso.set(null);
    this.api
      .solicitar(id, {
        tipo: this.tipo(),
        vigencia_meses: this.vigencia(),
        es_prueba: this.soloPruebas() || this.esPrueba(),
        titular_correo: this.correo().trim() || undefined,
        rut: this.rut()!,
        cedula: this.cedula()!,
        camara_comercio: this.pideCamara() ? this.camara() : null,
      })
      .subscribe({
        next: (s) => {
          this.enviando.set(false);
          this.limpiarFormulario();
          this.aviso.set(
            `Solicitud enviada (${this.textoEstado(s.estado).toLowerCase()}). Tarda de 1 a 48 horas hábiles; aquí verás cuando cambie.`,
          );
          this.cargar(id);
        },
        error: (e) => {
          this.enviando.set(false);
          this.error.set(this.mensaje(e));
          this.rechazos.set(rechazosDe(e));
          this.cargar(id, false);
        },
      });
  }

  /** El motivo por el que el servidor rechazó ese documento, si lo rechazó. */
  rechazo(cual: ArchivoSolicitud): string | null {
    return this.rechazos()[cual] ?? null;
  }

  actualizar(s: SolicitudCertificado): void {
    this.accion(s, this.api.sincronizar(this.idNegocio(), s.id_solicitud), 'Estado actualizado.');
  }

  instalar(s: SolicitudCertificado): void {
    const software = this.tieneCredenciales()
      ? undefined
      : { software_id: this.softwareId().trim(), pin: this.pin().trim() };
    if (software && (!software.software_id || !software.pin)) {
      this.error.set('Escribe el Software ID y el PIN que asignó la DIAN.');
      return;
    }
    this.accion(
      s,
      this.api.instalar(this.idNegocio(), s.id_solicitud, software),
      'Certificado instalado: ya firma los documentos del negocio.',
      () => {
        this.instalando.set(null);
        this.softwareId.set('');
        this.pin.set('');
        this.instalado.emit();
      },
    );
  }

  renovar(s: SolicitudCertificado): void {
    if (s.tipo !== 'persona_natural' && !this.camaraRenovar()) {
      this.error.set(
        'Para renovar el de una empresa hace falta la Cámara de Comercio de este mes.',
      );
      return;
    }
    this.accion(
      s,
      this.api.renovar(this.idNegocio(), s.id_solicitud, this.camaraRenovar()),
      'Renovación enviada a la entidad de certificación.',
      () => {
        this.renovando.set(null);
        this.camaraRenovar.set(null);
      },
    );
  }

  revocar(s: SolicitudCertificado): void {
    const motivo = this.motivo().trim();
    if (motivo.length < 10) {
      this.error.set('Escribe el motivo de la revocatoria (mínimo 10 caracteres).');
      return;
    }
    this.accion(
      s,
      this.api.revocar(this.idNegocio(), s.id_solicitud, motivo),
      'Revocatoria enviada: la aprueba la entidad de certificación.',
      () => {
        this.revocando.set(null);
        this.motivo.set('');
      },
    );
  }

  verReemplazos(s: SolicitudCertificado): void {
    if (this.reemplazosDe() === s.id_solicitud) {
      this.reemplazosDe.set(null);
      return;
    }
    this.trabajando.set(s.id_solicitud);
    this.api.reemplazos(this.idNegocio(), s.id_solicitud).subscribe({
      next: (r) => {
        this.trabajando.set(null);
        this.reemplazos.set(r);
        this.reemplazosDe.set(s.id_solicitud);
      },
      error: (e) => {
        this.trabajando.set(null);
        this.error.set(this.mensaje(e));
      },
    });
  }

  subirReemplazo(s: SolicitudCertificado, r: ReemplazoCertificado, evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (!archivo) return;
    this.accion(
      s,
      this.api.subirReemplazo(this.idNegocio(), s.id_solicitud, r.id, archivo),
      'Documento corregido enviado.',
      () => this.reemplazosDe.set(null),
    );
  }

  private accion(
    s: SolicitudCertificado,
    peticion: Observable<unknown>,
    ok: string,
    despues?: () => void,
  ): void {
    const id = this.idNegocio();
    this.trabajando.set(s.id_solicitud);
    this.error.set(null);
    this.aviso.set(null);
    peticion.subscribe({
      next: () => {
        this.trabajando.set(null);
        this.aviso.set(ok);
        despues?.();
        this.cargar(id);
      },
      error: (e) => {
        this.trabajando.set(null);
        this.error.set(this.mensaje(e));
        this.cargar(id, false);
      },
    });
  }

  private limpiarFormulario(): void {
    this.rechazos.set({});
    this.rut.set(null);
    this.cedula.set(null);
    this.camara.set(null);
    this.correo.set('');
    this.autorizacion.set(false);
    this.vigencia.set(12);
  }

  /** Los cuatro pasos de una solicitud, con cuál va hecho, cuál está en curso y cuál falló. */
  pasos(s: SolicitudCertificado): { texto: string; estado: EstadoPaso }[] {
    const hechos = s.instalado_en ? PASOS.length : (AVANCE[s.estado] ?? 1);
    const falla = FALLAS.has(s.estado);
    return PASOS.map((texto, i) => ({
      texto,
      estado: i < hechos ? 'hecho' : i === hechos ? (falla ? 'error' : 'actual') : 'pendiente',
    }));
  }

  textoEstado(estado: string): string {
    return ESTADOS[estado]?.texto ?? estado;
  }

  tonoEstado(estado: string): string {
    return ESTADOS[estado]?.tono ?? 'info';
  }

  textoTipo(t: TipoCertificado): string {
    return TIPOS[t] ?? t;
  }

  textoDocumento(d: string): string {
    return DOCUMENTOS[d] ?? d;
  }

  textoOperacion(s: SolicitudCertificado): string {
    return s.operacion === 'renovacion'
      ? 'Renovación'
      : s.operacion === 'revocatoria'
        ? 'Revocatoria'
        : 'Emisión';
  }

  fecha(valor: string | null): string {
    if (!valor) return '—';
    const d = new Date(valor);
    return Number.isNaN(d.getTime())
      ? '—'
      : d.toLocaleDateString('es-CO', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'America/Bogota',
        });
  }

  private mensaje(e: unknown): string {
    if (e instanceof HttpErrorResponse) {
      if (e.status === 0) return 'No hay conexión con el servidor.';
      return e.error?.message || `Error ${e.status}`;
    }
    return 'Algo salió mal.';
  }
}
