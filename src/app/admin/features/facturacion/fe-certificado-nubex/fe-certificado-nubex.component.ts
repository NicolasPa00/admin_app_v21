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
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Ban,
  CircleCheck,
  Clock,
  Download,
  FileText,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  TriangleAlert,
  Upload,
} from '../../../../core/icons/phosphor';

import {
  CertificadosNubexService,
  ReemplazoCertificado,
  SolicitudCertificado,
  TipoCertificado,
} from '../../../data-access/certificados-nubex.service';

const MAX_MB = 20;

/** Nombre de cada estado (los de Nubex y los nuestros) y su tono. */
const ESTADOS: Record<string, { texto: string; tono: 'info' | 'warning' | 'success' | 'error' }> = {
  enviando: { texto: 'Enviando', tono: 'info' },
  sin_confirmar: { texto: 'Sin confirmar', tono: 'warning' },
  fallida: { texto: 'No se envió', tono: 'error' },
  recibida: { texto: 'Recibida', tono: 'info' },
  en_validacion: { texto: 'En validación', tono: 'info' },
  enviada: { texto: 'Radicada', tono: 'info' },
  emitida: { texto: 'Emitida', tono: 'success' },
  entregada: { texto: 'Entregada', tono: 'success' },
  rechazada: { texto: 'Rechazada', tono: 'error' },
  error: { texto: 'Error en Nubex', tono: 'error' },
  revocada: { texto: 'Revocada', tono: 'error' },
};

const TIPOS: Record<TipoCertificado, string> = {
  persona_natural: 'Persona natural',
  persona_juridica: 'Persona jurídica',
  representacion_legal: 'Representación legal',
};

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
  imports: [FormsModule, LucideAngularModule],
  templateUrl: './fe-certificado-nubex.component.html',
  styleUrl: './fe-certificado-nubex.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Ban,
        CircleCheck,
        Clock,
        Download,
        FileText,
        Info,
        Loader2,
        RefreshCw,
        RotateCcw,
        Send,
        ShieldCheck,
        TriangleAlert,
        Upload,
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

  readonly cargando = signal(true);
  readonly enviando = signal(false);
  readonly trabajando = signal<number | null>(null);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  readonly solicitudes = signal<SolicitudCertificado[]>([]);
  readonly configurado = signal(false);
  readonly soloPruebas = signal(true);
  readonly abierto = signal(false);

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
  readonly reemplazosDe = signal<number | null>(null);
  readonly reemplazos = signal<ReemplazoCertificado[]>([]);

  readonly tipos = Object.entries(TIPOS) as [TipoCertificado, string][];
  readonly pideCamara = computed(() => this.tipo() !== 'persona_natural');
  readonly enTramite = computed(() =>
    this.solicitudes().some((s) => s.abierta && s.operacion !== 'revocatoria'),
  );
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
      },
      error: (e) => {
        if (id !== this.idNegocio()) return;
        this.error.set(this.mensaje(e));
        this.cargando.set(false);
      },
    });
  }

  elegirArchivo(cual: 'rut' | 'cedula' | 'camara' | 'camaraRenovar', evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0] ?? null;
    entrada.value = '';
    if (!archivo) return;
    if (archivo.type !== 'application/pdf' && !archivo.name.toLowerCase().endsWith('.pdf')) {
      this.error.set('Solo PDF: Nubex no recibe fotos sueltas (JPG o PNG).');
      return;
    }
    if (archivo.size > MAX_MB * 1024 * 1024) {
      this.error.set(`«${archivo.name}» pesa más de ${MAX_MB} MB.`);
      return;
    }
    this.error.set(null);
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
          this.abierto.set(false);
          this.aviso.set(
            `Solicitud enviada (${this.textoEstado(s.estado).toLowerCase()}). Nubex avisa cuando cambie; tarda de 1 a 48 horas hábiles.`,
          );
          this.cargar(id);
        },
        error: (e) => {
          this.enviando.set(false);
          this.error.set(this.mensaje(e));
          this.cargar(id, false);
        },
      });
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
      'Renovación enviada a Nubex.',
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
      'Revocatoria enviada: la aprueba un administrador de Nubex.',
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
      'Documento corregido enviado a Nubex.',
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
    this.rut.set(null);
    this.cedula.set(null);
    this.camara.set(null);
    this.correo.set('');
    this.autorizacion.set(false);
    this.vigencia.set(12);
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
