import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideAngularModule, LucideIconProvider, LUCIDE_ICONS } from 'lucide-angular';
import { Briefcase, CircleCheck, Eye, EyeOff, Loader2 } from '../../../core/icons/phosphor';

import {
  RegistroContadorService,
  errorDeClave,
  mensajeServidor,
} from '../../data-access/registro-contador.service';

/**
 * Activación de la cuenta del CONTADOR LIGADO (ADR-034 Enmienda 1). El negocio crea la cuenta sin
 * contraseña y le llega a ella un enlace de un solo uso (`?token=`), válido 72 horas. Aquí elige su
 * clave; el negocio nunca la conoce.
 */
@Component({
  selector: 'app-activar-cuenta',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ Briefcase, CircleCheck, Eye, EyeOff, Loader2 }),
    },
  ],
  templateUrl: './activar-cuenta.component.html',
  styleUrl: '../registro-contador/registro-contador.component.scss',
})
export class ActivarCuentaComponent {
  private readonly servicio = inject(RegistroContadorService);
  protected readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('token') ?? '';

  protected readonly clave = signal('');
  protected readonly confirmacion = signal('');
  protected readonly mostrar = signal(false);
  protected readonly intento = signal(false);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly lista = signal(false);

  protected readonly errorClave = computed(() => errorDeClave(this.clave()));
  protected readonly errorConfirmacion = computed(() =>
    this.confirmacion() === this.clave() ? null : 'Las contraseñas no coinciden',
  );

  protected campo(setter: (v: string) => void, ev: Event): void {
    setter((ev.target as HTMLInputElement).value);
  }

  protected activar(): void {
    this.intento.set(true);
    if (!this.token || this.errorClave() || this.errorConfirmacion() || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    this.servicio.activarCuenta(this.token, this.clave()).subscribe({
      next: () => {
        this.enviando.set(false);
        this.lista.set(true);
      },
      error: (err) => {
        this.enviando.set(false);
        this.error.set(mensajeServidor(err, 'No pudimos activar la cuenta. Intenta de nuevo.'));
      },
    });
  }
}
