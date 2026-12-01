import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { Check, Mail, Send, X } from '../../../../../core/icons/phosphor';

import { AuthService } from '../../../../../auth/data-access/auth.service';
import {
  MiVinculo,
  VinculosContadorService,
} from '../../../../data-access/vinculos-contador.service';
import { diaCorto, mensajeDeError } from '../../contador-utils';

/**
 * Lo que la contadora gestiona de SUS vínculos en «Mis empresas» (ADR-034 Enmienda 1):
 *
 * - invitaciones que le llegaron (Aceptar / Rechazar: hace falta su sí);
 * - solicitudes que ella mandó y siguen esperando;
 * - «Pedir acceso a una empresa» por NIT (solo cuenta PROPIA; la ligada ve un solo negocio).
 *
 * Solo se pinta para una cuenta de contador. Avisa con `cambio` para que la lista de empresas se
 * recargue después de aceptar.
 */
/** El NIT sin el dígito de verificación ni separadores: «900.123.456-8» → «900123456». */
export function nitSinDv(texto: string): string {
  return String(texto ?? '')
    .split('-')[0]
    .replace(/\D/g, '');
}

@Component({
  selector: 'app-invitaciones-contador',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ Check, Mail, Send, X }),
    },
  ],
  templateUrl: './invitaciones.component.html',
  styleUrl: './invitaciones.component.scss',
})
export class InvitacionesContadorComponent {
  private readonly servicio = inject(VinculosContadorService);
  private readonly auth = inject(AuthService);

  readonly cambio = output<void>();

  protected readonly diaCorto = diaCorto;
  protected readonly cuenta = computed(() => this.auth.currentUser()?.cuenta_contador ?? null);
  protected readonly propia = computed(() => this.cuenta()?.modo === 'PROPIO');

  protected readonly vinculos = signal<MiVinculo[]>([]);
  protected readonly invitaciones = computed(() =>
    this.vinculos().filter((v) => v.estado === 'INVITADO'),
  );
  protected readonly pendientes = computed(() =>
    this.vinculos().filter((v) => v.estado === 'PENDIENTE'),
  );

  protected readonly nit = signal('');
  protected readonly enviando = signal(false);
  protected readonly aviso = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    if (this.cuenta()) this.cargar();
  }

  protected cargar(): void {
    this.servicio.misVinculos().subscribe({
      next: (lista) => this.vinculos.set(lista),
      error: () => this.vinculos.set([]),
    });
  }

  /** La invitación con una respuesta en vuelo (un doble clic no manda dos). */
  protected readonly respondiendo = signal<number | null>(null);

  protected responder(v: MiVinculo, accion: 'aceptar' | 'rechazar'): void {
    if (this.respondiendo()) return;
    this.respondiendo.set(v.id_vinculo);
    this.error.set(null);
    this.aviso.set(null);
    this.servicio.responderInvitacion(v.id_vinculo, accion).subscribe({
      next: () => {
        this.aviso.set(
          accion === 'aceptar' ? `${v.negocio} ya está en tus empresas.` : 'Invitación rechazada.',
        );
        this.respondiendo.set(null);
        this.cargar();
        this.cambio.emit();
      },
      error: (err) => {
        this.respondiendo.set(null);
        this.error.set(mensajeDeError(err, 'No se pudo responder la invitación.'));
      },
    });
  }

  protected solicitar(): void {
    // «900123456-8» o «900.123.456-8»: lo que va tras el guion es el dígito de verificación.
    const nit = nitSinDv(this.nit());
    if (!/^\d{5,15}$/.test(nit)) {
      this.error.set('Escribe el NIT sin el dígito de verificación: de 5 a 15 números.');
      return;
    }
    this.enviando.set(true);
    this.error.set(null);
    this.aviso.set(null);
    this.servicio.solicitar(nit).subscribe({
      next: () => {
        this.enviando.set(false);
        this.nit.set('');
        this.aviso.set(
          'Si ese NIT es de un negocio en EscalApp, su administrador recibió tu solicitud. Verás la empresa aquí cuando la acepte.',
        );
        this.cargar();
      },
      error: (err) => {
        this.enviando.set(false);
        this.error.set(mensajeDeError(err, 'No se pudo enviar la solicitud.'));
      },
    });
  }
}
