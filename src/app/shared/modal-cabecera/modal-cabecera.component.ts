import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LUCIDE_ICONS, LucideAngularModule, LucideIconProvider } from 'lucide-angular';
import {
  Bot,
  Building2,
  CalendarClock,
  CalendarRange,
  Check,
  CircleAlert,
  CreditCard,
  Eye,
  FileText,
  History,
  Info,
  KeyRound,
  Layers,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Power,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Tag,
  Tags,
  Trash2,
  TriangleAlert,
  User,
  UserMinus,
  UserPlus,
  UserRound,
  Users,
  Wallet,
  X,
} from '../../core/icons/phosphor';
import { ModalTecladoDirective } from '../modal-teclado/modal-teclado.directive';

/**
 * ModalCabeceraComponent — la cabecera estándar de TODOS los modales del admin.
 *
 * ```html
 * <app-modal-cabecera icono="trash-2" titulo="Eliminar negocio" tituloId="neg-del-title"
 *                     (cerrar)="cancelar()" />
 *
 * <!-- Ficha de una persona: avatar con iniciales y sellos debajo del título -->
 * <app-modal-cabecera avatar="PP" titulo="Perfil Prueba" subtitulo="CC 8900…" (cerrar)="…">
 *   <span class="es-sello es-sello--success" sellos>Activo</span>
 * </app-modal-cabecera>
 * ```
 *
 * ## Cabecera clara (ronda 2 Magma, 2026-12-11; sin filo desde la ronda 3)
 *
 * Hasta el 2026-12-11 era una franja oscura con el título en blanco (comentario 3.1 del dueño,
 * 2026-12-06). En la ronda 2 de Magma el dueño pidió lo contrario: «los encabezados de los modales
 * no deben ser oscuros». Ahora es la superficie blanca, el título en Bricolage (`--font-titulo`),
 * y el ícono de la acción. En la ronda 3 se quitó el filo de los estratos de arriba («estas líneas
 * no son de mi agrado») y el ícono pasó de magma a frailejón-600. Los estilos viven
 * en `_theme.scss` (`.es-modal__cab*`) para que un modal con cabecera propia use la misma.
 *
 * A la izquierda el ícono de la acción, suelto y de 20 px (o el avatar de 48 px con las iniciales,
 * si se pasa `avatar`); a la derecha la X. El ícono NO es un botón: no reacciona y se oculta a los
 * lectores de pantalla.
 *
 * ## El color del ícono es UNO
 *
 * Frailejón-600 para todos, salvo la acción destructiva (desactivar, eliminar): con
 * `tono="peligro"` el ícono toma el carmesí del botón de peligro del pie, para que cabecera y botón
 * digan lo mismo (ronda 4, 2026-12-16).
 *
 * ## Iconos por acción (convención)
 * eliminar → `trash-2` · ver → `eye` · editar → `pencil` · crear/registrar → `plus` ·
 * historial → `history` · inactivar/activar → `power`. Para el resto, el que mejor diga qué es.
 *
 * ## Por qué el set de íconos va en `viewProviders`
 *
 * El nombre del ícono llega por `input`, así que el componente tiene que traer los suyos. Va en
 * `viewProviders` y NO en `providers` (regla del equipo tras un fallo de íconos en producción):
 * `viewProviders` limita el set a la vista de este componente y no lo expone al contenido
 * proyectado ni a los demás componentes del anfitrión. Si un modal necesita un ícono que no está
 * en la lista, se añade AQUÍ.
 */
@Component({
  selector: 'app-modal-cabecera',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalTecladoDirective],
  viewProviders: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Bot, Building2, CalendarClock, CalendarRange, Check, CircleAlert, CreditCard, Eye,
        FileText, History, Info, KeyRound, Layers, Lock, Mail, MapPin, MessageSquare, Pencil,
        Phone, Plus, Power, Receipt, Search, Settings, ShieldCheck, Store, Tag, Tags, Trash2,
        TriangleAlert, User, UserMinus, UserPlus, UserRound, Users, Wallet, X,
      }),
    },
  ],
  template: `
    <!-- Esc, foco dentro y de vuelta al cerrar: \`ModalTecladoDirective\` (todos los modales). -->
    <header
      class="es-modal__cab"
      appModalTeclado
      [bloqueado]="bloqueado()"
      (pedirCierre)="cerrar.emit()"
    >
      <div class="es-modal__cab-lado">
        @if (avatar()) {
          <span class="es-modal__cab-avatar" aria-hidden="true">{{ avatar() }}</span>
        } @else {
          <span
            class="es-modal__cab-icono"
            [class.es-modal__cab-icono--peligro]="tono() === 'peligro'"
            aria-hidden="true"
          >
            <lucide-icon [name]="icono() || 'info'" [size]="20" />
          </span>
        }
        <div class="es-modal__cab-texto">
          <h2 class="es-modal__cab-titulo" [attr.id]="tituloId()">{{ titulo() }}</h2>
          @if (subtitulo()) {
            <p class="es-modal__cab-sub">{{ subtitulo() }}</p>
          }
          <div class="es-modal__cab-sellos">
            <ng-content select="[sellos]" />
          </div>
        </div>
      </div>
      <button
        type="button"
        class="es-modal__cab-x"
        [disabled]="bloqueado()"
        (click)="cerrar.emit()"
        aria-label="Cerrar"
      >
        <lucide-icon name="x" [size]="18" aria-hidden="true" />
      </button>
    </header>
  `,
  // La piel vive en `_theme.scss` (`.es-modal__cab*`); aquí solo cómo se coloca el anfitrión.
  styles: `
    :host {
      display: block;
      flex: none;
    }
  `,
})
export class ModalCabeceraComponent {
  /** Nombre del ícono de lucide (`trash-2`, `eye`, `pencil`…). Tiene que estar en el set de arriba. */
  readonly icono = input<string>();
  /** Iniciales de una persona: en lugar del ícono, un avatar de 48 px (fichas de usuario). */
  readonly avatar = input<string>();
  readonly titulo = input.required<string>();
  readonly subtitulo = input<string>();
  /** `id` del título, para el `aria-labelledby` del diálogo. */
  readonly tituloId = input<string>();
  /** Deshabilita la X mientras hay algo guardándose. */
  readonly bloqueado = input(false);
  /** `'peligro'`: ícono en el carmesí del botón de peligro (desactivar, eliminar). */
  readonly tono = input<'peligro' | null>(null);

  readonly cerrar = output<void>();
}
