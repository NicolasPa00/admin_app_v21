import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideAngularModule, LucideIconProvider, LUCIDE_ICONS } from 'lucide-angular';
import { Briefcase, CircleCheck, Eye, EyeOff, Loader2, Mail } from '../../../core/icons/phosphor';

import {
  RegistroContadorService,
  errorDeClave,
  mensajeServidor,
} from '../../data-access/registro-contador.service';
import { TurnstileService } from '../../../core/services/turnstile.service';
import { VERSION as VERSION_LEGAL } from '../../../legal/legal-content';

const CORREO = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

/**
 * Registro del CONTADOR PROPIO (ADR-034 Enmienda 1).
 *
 * Paso 1: nombres, apellidos, documento, correo y tarjeta profesional (opcional, «declarada, no
 * verificada») → el servidor manda un código al correo. La respuesta es siempre la misma: no dice
 * si el correo o el documento ya tienen cuenta (eso le llega por correo a su dueño).
 * Paso 2: código + contraseña + aceptación de términos y política de datos → cuenta creada.
 *
 * Con `?invitacion=<token>&correo=<correo>` (enlace del correo de invitación de un negocio), el
 * correo queda fijo y, al crear la cuenta, el vínculo con ese negocio queda ACTIVO.
 */
@Component({
  selector: 'app-registro-contador',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ Briefcase, CircleCheck, Eye, EyeOff, Loader2, Mail }),
    },
  ],
  templateUrl: './registro-contador.component.html',
  styleUrl: './registro-contador.component.scss',
})
export class RegistroContadorComponent {
  private readonly servicio = inject(RegistroContadorService);
  private readonly turnstile = inject(TurnstileService);
  private readonly route = inject(ActivatedRoute);

  protected readonly invitacion: string | null =
    this.route.snapshot.queryParamMap.get('invitacion');
  protected readonly correoInvitado: string | null =
    this.route.snapshot.queryParamMap.get('correo');

  protected readonly paso = signal<1 | 2 | 3>(1);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly intentoEnviar = signal(false);
  protected readonly mostrarClave = signal(false);
  protected readonly conInvitacion = signal(false);

  protected readonly nombres = signal('');
  protected readonly apellidos = signal('');
  protected readonly documento = signal('');
  protected readonly correo = signal(this.correoInvitado ?? '');
  protected readonly tarjeta = signal('');
  protected readonly codigo = signal('');
  protected readonly clave = signal('');
  protected readonly acepta = signal(false);

  protected readonly errores = computed(() => ({
    nombres: this.nombres().trim().length < 2 ? 'Escribe tus nombres' : null,
    apellidos: this.apellidos().trim().length < 2 ? 'Escribe tus apellidos' : null,
    documento: /^\d{5,15}$/.test(this.documento().trim()) ? null : 'De 5 a 15 dígitos, sin puntos',
    correo: CORREO.test(this.correo().trim()) ? null : 'Escribe un correo válido',
    tarjeta:
      !this.tarjeta().trim() || /^[A-Za-z0-9-]{3,30}$/.test(this.tarjeta().trim())
        ? null
        : 'Solo letras, números y guiones',
  }));
  protected readonly paso1Valido = computed(() => Object.values(this.errores()).every((e) => !e));

  protected readonly errorCodigo = computed(() =>
    /^\d{6}$/.test(this.codigo().trim()) ? null : 'El código tiene 6 dígitos',
  );
  protected readonly errorClave = computed(() => errorDeClave(this.clave()));
  protected readonly paso2Valido = computed(
    () => !this.errorCodigo() && !this.errorClave() && this.acepta(),
  );

  protected campo(setter: (v: string) => void, ev: Event): void {
    setter((ev.target as HTMLInputElement).value);
  }

  protected async enviarCodigo(): Promise<void> {
    this.intentoEnviar.set(true);
    if (!this.paso1Valido() || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    const captcha = await this.turnstile.obtenerToken();
    this.servicio
      .enviarCodigo({
        email: this.correo().trim(),
        nombres: this.nombres().trim(),
        apellidos: this.apellidos().trim(),
        num_identificacion: this.documento().trim(),
        tarjeta_profesional: this.tarjeta().trim() || null,
        captcha_token: captcha,
      })
      .subscribe({
        next: () => {
          this.enviando.set(false);
          this.intentoEnviar.set(false);
          this.paso.set(2);
        },
        error: (err) => {
          this.enviando.set(false);
          this.error.set(mensajeServidor(err, 'No pudimos enviar el código. Intenta de nuevo.'));
        },
      });
  }

  protected async crearCuenta(): Promise<void> {
    this.intentoEnviar.set(true);
    if (!this.paso2Valido() || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    const captcha = await this.turnstile.obtenerToken();
    this.servicio
      .verificar({
        email: this.correo().trim(),
        code: this.codigo().trim(),
        password: this.clave(),
        acepta_terminos: true,
        version_legales: VERSION_LEGAL,
        token_invitacion: this.invitacion,
        captcha_token: captcha,
      })
      .subscribe({
        next: (r) => {
          this.enviando.set(false);
          this.conInvitacion.set(!!r.vinculo);
          this.paso.set(3);
        },
        error: (err) => {
          this.enviando.set(false);
          this.error.set(mensajeServidor(err, 'No pudimos crear la cuenta. Intenta de nuevo.'));
        },
      });
  }

  protected volver(): void {
    this.error.set(null);
    this.codigo.set('');
    this.paso.set(1);
  }
}
