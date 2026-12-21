import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Ban,
  Check,
  CircleAlert,
  DotsThree,
  History,
  Mail,
  Pause,
  Play,
  RefreshCw,
  UserCheck,
  UserPlus,
  X,
} from '../../../core/icons/phosphor';

import { AssetService } from '../../../core/services/asset.service';
import { AuthService } from '../../../auth/data-access/auth.service';
import { ADMINISTRADOR_ROL, esSuperAdmin, normalizarRol } from '../../../auth/models/roles';
import {
  ActividadContador,
  ContadorDelNegocio,
  ESTADO_VINCULO,
  VinculosContadorService,
} from '../../data-access/vinculos-contador.service';
import { diaCorto, fechaHora, mensajeDeError } from '../contador/contador-utils';
import { MenuAcciones } from '../../../shared/menu-acciones/menu-acciones';
import { ModalCabeceraComponent } from '../../../shared/modal-cabecera/modal-cabecera.component';

type Pestana = 'contadores' | 'solicitudes';
type Dialogo =
  | { tipo: 'crear' }
  | { tipo: 'invitar' }
  | { tipo: 'aceptar'; v: ContadorDelNegocio }
  | { tipo: 'revocar'; v: ContadorDelNegocio }
  /** Rechazar una solicitud o suspender una cuenta: se confirman antes (juez UI 2026-12-01). */
  | { tipo: 'directa'; v: ContadorDelNegocio; accion: 'rechazar' | 'suspender' }
  | null;

const CORREO = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

/** Una frase, como pidió producto: lo que puede y lo que no. */
export const TEXTO_ACEPTAR =
  'Tu contador podrá emitir facturas, notas y documentos soporte a nombre de tu negocio; no podrá cobrar, mover la caja ni ver tus chats. Puedes quitarle el acceso cuando quieras.';

/** Encargo de tratamiento de datos (Ley 1581 de 2012), versión ENCARGO-2026-11. */
export const TEXTO_ENCARGO =
  'Como responsable de los datos de tu negocio, encargas a tu contador el tratamiento de la información fiscal y contable (ventas, documentos electrónicos, compras, terceros y, si la habilitas, la nómina) solo para llevar tu contabilidad, con la reserva que exige la Ley 43 de 1990. Al quitarle el acceso termina el encargo.';

/**
 * «Mi contador» (ADR-034 Enmienda 1) — la pantalla del DUEÑO.
 *
 * Dos pestañas con raya (cambian de sección): «Contadores» (los que tienen o tuvieron acceso y las
 * invitaciones enviadas) y «Solicitudes» (contadores que piden acceso por el NIT). Crear un contador
 * LIGADO no fija contraseña: le llega a él un enlace de activación. Aceptar una solicitud exige la
 * contraseña del dueño y el encargo de tratamiento. Suspender y restablecer la clave solo aplican al
 * contador creado por el negocio; a uno independiente solo se le quita el acceso.
 */
@Component({
  selector: 'app-mi-contador',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Ban,
        Check,
        CircleAlert,
        DotsThree,
        History,
        Mail,
        Pause,
        Play,
        RefreshCw,
        UserCheck,
        UserPlus,
        X,
      }),
    },
  ],
  host: {
    '(document:pointerdown)': 'menu.clicFuera($event)',
    '(window:resize)': 'menu.cerrar(false)',
  },
  templateUrl: './mi-contador.component.html',
  styleUrl: './mi-contador.component.scss',
})
export class MiContadorComponent {
  readonly pulpo = inject(AssetService).getAssetPath('marca/magma/pulpo-descanso-480-magma.webp');
  private readonly servicio = inject(VinculosContadorService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialogoEl = viewChild<ElementRef<HTMLDialogElement>>('dlg');

  protected readonly ESTADO = ESTADO_VINCULO;
  protected readonly TEXTO_ACEPTAR = TEXTO_ACEPTAR;
  protected readonly TEXTO_ENCARGO = TEXTO_ENCARGO;
  protected readonly fechaHora = fechaHora;
  protected readonly diaCorto = diaCorto;

  /** Negocios donde quien entra es ADMINISTRADOR (el super admin ve todos los suyos). */
  protected readonly negocios = computed(() => {
    const user = this.auth.currentUser();
    const sup = esSuperAdmin(user);
    return (user?.negocios ?? [])
      .filter(
        (n) =>
          sup || (n.roles ?? []).some((r) => normalizarRol(r.descripcion) === ADMINISTRADOR_ROL),
      )
      .map((n) => ({ id: n.id_negocio, nombre: n.nombre }));
  });
  protected readonly idNegocio = signal<number | null>(null);
  /** Nombre del negocio elegido (el vacío de «Contadores» lo muestra). */
  protected readonly nombreNegocio = computed(
    () => this.negocios().find((n) => n.id === this.idNegocio())?.nombre ?? '',
  );

  protected readonly pestana = signal<Pestana>(
    this.route.snapshot.queryParamMap.get('pestana') === 'solicitudes'
      ? 'solicitudes'
      : 'contadores',
  );
  protected readonly vinculos = signal<ContadorDelNegocio[]>([]);
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);

  // ── «Más acciones» de cada contador (rediseño 2026-12, tanda 3) ──
  // A la vista: Actividad y, si aplica, Reactivar. En «···»: enviarle código, suspender y (tras
  // la raya, en rojo) quitar el acceso. Las mismas condiciones y ventanas de confirmación de antes.
  protected readonly menu = new MenuAcciones('mc-menu');
  protected readonly vinculoDelMenu = computed(() => {
    const m = this.menu.abierto();
    return m ? (this.vinculos().find((v) => v.id_vinculo === m.id) ?? null) : null;
  });

  /** ¿Se le puede enviar código o suspender? (contador creado por el negocio y con acceso). */
  protected ligadoActivo(v: ContadorDelNegocio): boolean {
    return v.modo === 'LIGADO' && v.estado === 'ACTIVO';
  }

  /** ¿Se le puede quitar el acceso o cancelar la invitación? */
  protected revocable(v: ContadorDelNegocio): boolean {
    return v.estado === 'ACTIVO' || v.estado === 'SUSPENDIDO' || v.estado === 'INVITADO';
  }

  /** Cuántas opciones lleva su «···» (0 = no se pinta). */
  protected opcionesMas(v: ContadorDelNegocio): number {
    return (this.ligadoActivo(v) ? 2 : 0) + (this.revocable(v) ? 1 : 0);
  }

  /** Cierra el menú y abre lo que se eligió. */
  protected desdeMenu(accion: 'clave' | 'suspender' | 'revocar'): void {
    const v = this.vinculoDelMenu();
    this.menu.cerrar(false);
    if (!v) return;
    if (accion === 'clave') this.accionDirecta(v, 'restablecer-clave');
    else if (accion === 'suspender') this.abrir({ tipo: 'directa', v, accion: 'suspender' });
    else this.abrir({ tipo: 'revocar', v });
  }

  /** Sello del estado: solo «Sin acceso» (error) va relleno, porque pide actuar. */
  protected claseEstado(tono: 'ok' | 'aviso' | 'neutro' | 'error'): string {
    return tono === 'ok'
      ? 'es-sello--success'
      : tono === 'aviso'
        ? 'es-sello--warning'
        : tono === 'error'
          ? 'es-sello--error es-sello--accion'
          : 'es-sello--neutral';
  }

  protected readonly solicitudes = computed(() =>
    this.vinculos().filter((v) => v.estado === 'PENDIENTE'),
  );
  protected readonly contadores = computed(() =>
    this.vinculos().filter((v) => v.estado !== 'PENDIENTE'),
  );
  /**
   * ¿Se ve el vacío de «Contadores» (que trae sus propias dos acciones)? Entonces la cabecera no
   * las repite. Misma condición que la plantilla: con negocio, en esa pestaña, ya cargado y sin
   * contadores.
   */
  protected readonly vacioALaVista = computed(
    () =>
      !!this.idNegocio() &&
      this.pestana() === 'contadores' &&
      this.contadores().length === 0 &&
      !(this.cargando() && this.vinculos().length === 0),
  );

  // Diálogo
  protected readonly dialogo = signal<Dialogo>(null);
  protected readonly enviando = signal(false);
  /** El vínculo con una acción directa en vuelo: un doble clic no manda dos correos. */
  protected readonly ocupado = signal<number | null>(null);
  protected readonly errorDialogo = signal<string | null>(null);
  protected readonly intento = signal(false);
  protected readonly f = {
    nombres: signal(''),
    apellidos: signal(''),
    documento: signal(''),
    correo: signal(''),
    tarjeta: signal(''),
    clave: signal(''),
    motivo: signal(''),
    encargo: signal(false),
  };

  // Actividad desplegada
  protected readonly actividadDe = signal<number | null>(null);
  protected readonly actividad = signal<ActividadContador[]>([]);
  protected readonly cargandoActividad = signal(false);

  protected readonly erroresCrear = computed(() => ({
    nombres: this.f.nombres().trim().length < 2 ? 'Escribe sus nombres' : null,
    apellidos: this.f.apellidos().trim().length < 2 ? 'Escribe sus apellidos' : null,
    documento: /^\d{5,15}$/.test(this.f.documento().trim())
      ? null
      : 'De 5 a 15 dígitos, sin puntos',
    correo: CORREO.test(this.f.correo().trim()) ? null : 'Escribe un correo válido',
    encargo: this.f.encargo() ? null : 'Debes aceptar el encargo de tratamiento',
  }));

  constructor() {
    const primero = this.negocios()[0]?.id ?? null;
    this.idNegocio.set(primero);
    if (primero) this.cargar();
  }

  protected elegirNegocio(valor: string): void {
    this.idNegocio.set(Number(valor) || null);
    this.actividadDe.set(null);
    this.cargar();
  }

  protected elegirPestana(p: Pestana): void {
    this.pestana.set(p);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pestana: p === 'solicitudes' ? 'solicitudes' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected cargar(): void {
    const id = this.idNegocio();
    if (!id) return;
    this.cargando.set(true);
    this.error.set(null);
    this.servicio.listarDelNegocio(id).subscribe({
      next: (lista) => {
        this.vinculos.set(lista);
        this.cargando.set(false);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(mensajeDeError(err, 'No se pudo cargar la lista de contadores.'));
      },
    });
  }

  protected abrir(d: Exclude<Dialogo, null>): void {
    this.errorDialogo.set(null);
    this.intento.set(false);
    for (const s of [
      this.f.nombres,
      this.f.apellidos,
      this.f.documento,
      this.f.correo,
      this.f.tarjeta,
      this.f.clave,
      this.f.motivo,
    ]) {
      s.set('');
    }
    this.f.encargo.set(false);
    this.dialogo.set(d);
    queueMicrotask(() => this.dialogoEl()?.nativeElement.showModal());
  }

  protected cerrar(): void {
    this.dialogoEl()?.nativeElement.close();
    this.dialogo.set(null);
  }

  /** Título de la franja del diálogo (la cabecera común de los modales). */
  protected tituloDialogo(d: NonNullable<Dialogo>): string {
    switch (d.tipo) {
      case 'crear':
        return 'Crear contador';
      case 'invitar':
        return 'Invitar a tu contador';
      case 'aceptar':
        return `Aceptar a ${d.v.nombre}`;
      case 'revocar':
        return d.v.estado === 'INVITADO'
          ? 'Cancelar la invitación'
          : `Quitar el acceso a ${d.v.nombre || d.v.correo}`;
      case 'directa':
        return d.accion === 'rechazar'
          ? `Rechazar la solicitud de ${d.v.nombre || d.v.correo}`
          : `Suspender a ${d.v.nombre || d.v.correo}`;
    }
  }

  /** Ícono de la acción, de la convención de `app-modal-cabecera`. */
  protected iconoDialogo(d: NonNullable<Dialogo>): string {
    switch (d.tipo) {
      case 'crear':
        return 'user-plus';
      case 'invitar':
        return 'mail';
      case 'aceptar':
        return 'check';
      case 'revocar':
        return 'user-minus';
      case 'directa':
        return 'power';
    }
  }

  protected campo(s: { set: (v: string) => void }, ev: Event): void {
    s.set((ev.target as HTMLInputElement).value);
  }

  protected confirmar(): void {
    const d = this.dialogo();
    const id = this.idNegocio();
    if (!d || !id || this.enviando()) return;
    this.intento.set(true);
    let peticion;
    let exito = '';
    if (d.tipo === 'crear') {
      if (Object.values(this.erroresCrear()).some(Boolean)) return;
      peticion = this.servicio.crearLigado(id, {
        nombres: this.f.nombres().trim(),
        apellidos: this.f.apellidos().trim(),
        num_identificacion: this.f.documento().trim(),
        email: this.f.correo().trim(),
        tarjeta_profesional: this.f.tarjeta().trim() || null,
      });
      exito = `Le enviamos a ${this.f.correo().trim()} un enlace para que elija su contraseña.`;
    } else if (d.tipo === 'invitar') {
      if (!CORREO.test(this.f.correo().trim()) || !this.f.encargo()) return;
      peticion = this.servicio.invitar(id, this.f.correo().trim());
      exito = 'Si el correo es válido, le llegará la invitación. Vence en 7 días.';
    } else if (d.tipo === 'aceptar') {
      if (!this.f.clave() || !this.f.encargo()) return;
      peticion = this.servicio.aceptarSolicitud(id, d.v.id_vinculo, this.f.clave());
      exito = `${d.v.nombre ?? 'Tu contador'} ya tiene acceso.`;
    } else if (d.tipo === 'directa') {
      peticion = this.servicio.accion(id, d.v.id_vinculo, d.accion);
      exito =
        d.accion === 'rechazar'
          ? 'Solicitud rechazada.'
          : 'Cuenta suspendida: no entra hasta que la reactives.';
    } else {
      const m = this.f.motivo().trim();
      if (m.length < 10 || m.length > 300) return;
      peticion = this.servicio.accion(id, d.v.id_vinculo, 'revocar', m);
      exito = d.v.estado === 'INVITADO' ? 'Invitación cancelada.' : 'Le quitaste el acceso.';
    }
    this.enviando.set(true);
    this.errorDialogo.set(null);
    peticion.subscribe({
      next: () => {
        this.enviando.set(false);
        this.cerrar();
        this.aviso.set(exito);
        this.cargar();
      },
      error: (err) => {
        this.enviando.set(false);
        this.errorDialogo.set(mensajeDeError(err, 'No se pudo completar la acción.'));
      },
    });
  }

  protected accionDirecta(
    v: ContadorDelNegocio,
    accion: 'rechazar' | 'suspender' | 'reactivar' | 'restablecer-clave',
  ): void {
    const id = this.idNegocio();
    if (!id || this.ocupado()) return;
    const textos = {
      rechazar: 'Solicitud rechazada.',
      suspender: 'Cuenta suspendida: no entra hasta que la reactives.',
      reactivar: 'Cuenta reactivada.',
      'restablecer-clave': 'Le enviamos a su correo un código para elegir una contraseña nueva.',
    };
    this.aviso.set(null);
    this.error.set(null);
    this.ocupado.set(v.id_vinculo);
    this.servicio.accion(id, v.id_vinculo, accion).subscribe({
      next: () => {
        this.ocupado.set(null);
        this.aviso.set(textos[accion]);
        this.cargar();
      },
      error: (err) => {
        this.ocupado.set(null);
        this.error.set(mensajeDeError(err, 'No se pudo completar la acción.'));
      },
    });
  }

  protected verActividad(v: ContadorDelNegocio): void {
    const id = this.idNegocio();
    if (!id) return;
    if (this.actividadDe() === v.id_vinculo) {
      this.actividadDe.set(null);
      return;
    }
    this.actividadDe.set(v.id_vinculo);
    this.cargandoActividad.set(true);
    this.actividad.set([]);
    this.servicio.actividad(id, v.id_vinculo).subscribe({
      next: (filas) => {
        this.actividad.set(filas.slice(0, 50));
        this.cargandoActividad.set(false);
      },
      error: () => this.cargandoActividad.set(false),
    });
  }

  protected modoTexto(v: ContadorDelNegocio): string {
    if (v.modo === 'LIGADO') return 'Creado por tu negocio';
    if (v.modo === 'PROPIO') return 'Cuenta propia del contador';
    return 'Invitación por correo';
  }

  protected accionTexto(a: ActividadContador): string {
    const mapa: Record<string, string> = {
      EMISION: 'Emitió',
      CREADO: 'Cuenta creada',
      INVITADO: 'Invitación enviada',
      INVITACION_ACEPTADA: 'Aceptó la invitación',
      SOLICITUD: 'Pidió acceso',
      ACEPTADO: 'Acceso aceptado',
      RECHAZADO: 'Solicitud rechazada',
      REVOCADO: 'Acceso quitado',
      SUSPENDIDO: 'Cuenta suspendida',
      REACTIVADO: 'Cuenta reactivada',
      RENUNCIA: 'Se desligó',
      RESTABLECER_CLAVE: 'Se le envió un código de contraseña',
      MIGRADO: 'Acceso desde antes',
    };
    return mapa[a.accion] ?? a.accion.replace(/_/g, ' ').toLowerCase();
  }
}
