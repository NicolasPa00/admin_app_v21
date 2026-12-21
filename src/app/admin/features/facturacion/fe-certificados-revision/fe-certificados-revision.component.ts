import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PLATFORM_ID,
  inject,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  CircleCheck,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from '../../../../core/icons/phosphor';

import {
  CertificadosNubexService,
  SolicitudEnRevision,
} from '../../../data-access/certificados-nubex.service';
import {
  FeCertificadoRevisionComponent,
  ResultadoRevision,
} from '../fe-certificado-revision/fe-certificado-revision.component';

/**
 * «Certificados por revisar»: la cola de TODOS los negocios (solo super admin), arriba de
 * Facturación. Los dueños piden su certificado desde su app y la solicitud espera aquí, con sus
 * PDF guardados cifrados, hasta que se apruebe (sale para la entidad de certificación) o se
 * devuelva con un motivo. Sin nada que revisar no ocupa espacio.
 */
@Component({
  selector: 'app-fe-certificados-revision',
  standalone: true,
  imports: [LucideAngularModule, FeCertificadoRevisionComponent],
  templateUrl: './fe-certificados-revision.component.html',
  styleUrl: './fe-certificados-revision.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ CircleCheck, RefreshCw, ShieldCheck, TriangleAlert }),
    },
  ],
})
export class FeCertificadosRevisionComponent implements OnInit {
  private readonly api = inject(CertificadosNubexService);
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));

  /** Una solicitud se aprobó o se devolvió: si es del negocio abierto, la pantalla relee. */
  readonly cambio = output<ResultadoRevision>();

  readonly cargando = signal(false);
  readonly solicitudes = signal<SolicitudEnRevision[]>([]);
  readonly soloPruebas = signal(true);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  /** Se aprobó pero el proveedor no la tomó: no es un error de la cola, es lo que le pasó a una. */
  readonly noSalio = signal<string | null>(null);

  ngOnInit(): void {
    if (this.navegador) this.cargar();
  }

  cargar(limpiar = true): void {
    this.cargando.set(true);
    if (limpiar) this.error.set(null);
    this.api.colaRevision().subscribe({
      next: (r) => {
        this.solicitudes.set(r.solicitudes ?? []);
        this.soloPruebas.set(r.solo_pruebas);
        this.cargando.set(false);
      },
      error: (e) => {
        this.cargando.set(false);
        this.error.set(this.mensaje(e));
      },
    });
  }

  resuelta(s: SolicitudEnRevision, r: ResultadoRevision): void {
    if (r.accion === 'no_salio') {
      this.aviso.set(null);
      this.noSalio.set(
        `La solicitud de ${s.negocio_nombre} no salió: ${r.mensaje} El negocio la ve como «No se pudo emitir» y puede enviarla de nuevo.`,
      );
      this.solicitudes.update((l) => l.filter((x) => x.id_solicitud !== s.id_solicitud));
      this.cambio.emit(r);
      this.cargar(false);
      return;
    }
    this.error.set(null);
    this.noSalio.set(null);
    this.aviso.set(
      r.accion === 'aprobada'
        ? `La solicitud de ${s.negocio_nombre} salió para la entidad de certificación${r.solicitud.es_prueba ? ' (de prueba)' : ''}.`
        : `La solicitud de ${s.negocio_nombre} volvió al negocio con tu motivo.`,
    );
    // Sale de la cola de una vez; la lectura de después trae lo que haya llegado mientras tanto.
    this.solicitudes.update((l) => l.filter((x) => x.id_solicitud !== s.id_solicitud));
    this.cambio.emit(r);
    this.cargar();
  }

  private mensaje(e: unknown): string {
    if (e instanceof HttpErrorResponse) {
      if (e.status === 0) return 'No hay conexión con el servidor.';
      return e.error?.message || `Error ${e.status}`;
    }
    return 'Algo salió mal.';
  }
}
