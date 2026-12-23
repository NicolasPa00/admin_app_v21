import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { LUCIDE_ICONS, LucideAngularModule, LucideIconProvider } from 'lucide-angular';
import { Observable } from 'rxjs';

import {
  CircleAlert,
  Loader2,
  Plus,
  Smartphone,
  Trash2,
  UserPlus,
} from '../../../core/icons/phosphor';
import { ModalCabeceraComponent } from '../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../shared/toast/toast.service';
import {
  Autorizado,
  NumeroPropio,
  NumerosPropios,
  NumerosService,
} from '../../data-access/numeros.service';

/** El alta en curso: primero los datos, después el código que llega al celular. */
interface Alta {
  id: string | null;
  numero: string;
  nombre: string;
  codigo: string;
  enviado: boolean;
}

/**
 * Números de EscalApp: agregar un número de WhatsApp de la empresa sin entrar a Meta, decir para
 * qué se usa y quién puede escribirle al agente contable. Solo super admin.
 */
@Component({
  selector: 'app-numeros',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        Loader2,
        Plus,
        Smartphone,
        Trash2,
        UserPlus,
      }),
    },
  ],
  templateUrl: './numeros.component.html',
  styleUrl: './numeros.component.scss',
})
export class NumerosComponent implements OnInit {
  private readonly api = inject(NumerosService);
  private readonly toast = inject(ToastService);

  protected readonly datos = signal<NumerosPropios | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal(false);
  protected readonly ocupado = signal(false);
  protected readonly alta = signal<Alta | null>(null);
  protected readonly errorAlta = signal<string | null>(null);

  protected readonly persona = signal('');
  protected readonly celular = signal('');
  protected readonly puedeAutorizar = computed(
    () => !!this.persona() && this.celular().replace(/\D/g, '').length >= 10 && !this.ocupado(),
  );

  ngOnInit(): void {
    this.cargar();
  }

  protected cargar(): void {
    this.cargando.set(true);
    this.error.set(false);
    this.api.listar().subscribe({
      next: (d) => {
        this.datos.set(d);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set(true);
        this.cargando.set(false);
      },
    });
  }

  // ── Alta ────────────────────────────────────────────────
  protected abrirAlta(n?: NumeroPropio): void {
    this.errorAlta.set(null);
    this.alta.set({
      id: n?.id ?? null,
      numero: n?.numero ?? '',
      nombre: n?.nombre ?? 'EscalApp',
      codigo: '',
      enviado: false,
    });
  }

  protected cambiar(cambios: Partial<Alta>): void {
    this.alta.update((a) => a && { ...a, ...cambios });
  }

  protected cerrarAlta(): void {
    if (this.ocupado()) return;
    const quedoAMedias = !!this.alta()?.id;
    this.alta.set(null);
    if (quedoAMedias) this.cargar();
  }

  protected enviarAlta(): void {
    const a = this.alta();
    if (!a || this.ocupado()) return;
    if (!a.id) {
      this.enAlta(this.api.agregar(a.numero, a.nombre), (id) => this.cambiar({ id }));
      return;
    }
    if (a.enviado) {
      this.enAlta(this.api.verificar(a.id, a.codigo), (aviso) => {
        this.alta.set(null);
        this.listo(aviso);
      });
    }
  }

  protected pedirCodigo(medio: 'SMS' | 'VOICE'): void {
    const id = this.alta()?.id;
    if (id) this.enAlta(this.api.pedirCodigo(id, medio), () => this.cambiar({ enviado: true }));
  }

  private enAlta<T>(accion: Observable<T>, alTerminar: (valor: T) => void): void {
    this.errorAlta.set(null);
    this.ocupado.set(true);
    accion.subscribe({
      next: (v) => {
        this.ocupado.set(false);
        alTerminar(v);
      },
      error: (err) => {
        this.ocupado.set(false);
        this.errorAlta.set(
          err?.error?.message || 'No se pudo completar el paso. Intenta otra vez.',
        );
      },
    });
  }

  private listo(aviso: string | null): void {
    if (aviso) this.toast.aviso(aviso);
    else this.toast.exito('El número quedó activo. Ahora escoge para qué se usa.');
    this.cargar();
  }

  // ── Números y personas ──────────────────────────────────
  protected activar(n: NumeroPropio): void {
    this.accion(this.api.activar(n.id), (aviso) => this.listo(aviso));
  }

  protected usar(n: NumeroPropio, uso: string): void {
    this.accion(this.api.usar(n.id, uso || null), () => {
      this.toast.exito(uso ? 'Listo. Empieza a atender en un minuto.' : 'El número quedó sin uso.');
      this.cargar();
    });
  }

  protected autorizar(): void {
    if (!this.puedeAutorizar()) return;
    this.accion(this.api.autorizar(this.celular(), Number(this.persona())), () => {
      this.persona.set('');
      this.celular.set('');
      this.toast.exito('Persona autorizada.');
      this.cargar();
    });
  }

  protected quitar(a: Autorizado): void {
    this.accion(this.api.quitarAutorizado(a.numero), () => {
      this.toast.exito(`${a.nombre} ya no puede registrar gastos por WhatsApp.`);
      this.cargar();
    });
  }

  private accion<T>(pedido: Observable<T>, alTerminar: (valor: T) => void): void {
    this.ocupado.set(true);
    pedido.subscribe({
      next: (v) => {
        this.ocupado.set(false);
        alTerminar(v);
      },
      error: (err) => {
        this.ocupado.set(false);
        this.toast.errorHttp(err);
        this.cargar(); // el desplegable vuelve a lo que de verdad quedó guardado
      },
    });
  }

  /** 573001234567 → 300 123 4567 */
  protected legible(numero: string): string {
    const m = numero.match(/^57(\d{3})(\d{3})(\d{4})$/);
    return m ? `${m[1]} ${m[2]} ${m[3]}` : `+${numero}`;
  }
}
