import {
  Component,
  OnInit,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
} from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  Plus,
  Check,
  AlertCircle,
  Loader2,
  Tag,
  Palette,
  UtensilsCrossed,
  Car,
  Scissors,
  ShoppingCart,
  Dumbbell,
  Wrench,
  PiggyBank,
  Landmark,
  Store,
  Building2,
  Calendar,
  Briefcase,
  // El resto del catálogo ya trae estos íconos guardados en gener_tipo_negocio.icono —
  // faltaban aquí, así que `iconoDe()` los descartaba y todos caían al genérico 'store'.
  Coffee,
  Croissant,
  IceCreamCone,
  Beer,
  Sandwich,
  Pizza,
  Sparkles,
  Flower2,
  Hand,
  HandHeart,
  Stethoscope,
  Syringe,
  PenTool,
  PawPrint,
  Dog,
  Hotel,
  BedDouble,
  Tent,
  // Módulo CELULARES: tienda de celulares y repuestos de moto (ADR-030).
  Smartphone,
  Bike,
} from '../../../core/icons/phosphor';

import { AdminService } from '../../data-access/admin.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { TipoNegocio, LoadingState } from '../../models/admin.models';

/** Íconos curados que un tipo de negocio puede usar (nombres lucide). */
const ICONOS_DISPONIBLES = [
  'store',
  'utensils-crossed',
  'car',
  'scissors',
  'shopping-cart',
  'dumbbell',
  'wrench',
  'piggy-bank',
  'landmark',
  'building-2',
  'calendar',
  'briefcase',
  'coffee',
  'croissant',
  'ice-cream-cone',
  'beer',
  'sandwich',
  'pizza',
  'sparkles',
  'flower-2',
  'hand',
  'hand-heart',
  'stethoscope',
  'syringe',
  'pen-tool',
  'paw-print',
  'dog',
  'hotel',
  'bed-double',
  'tent',
  'smartphone',
  'bike',
];

/** Nombre de cada ícono para quien no lo ve (lector de pantalla y `title`). */
const NOMBRE_ICONO: Record<string, string> = {
  store: 'Tienda',
  'utensils-crossed': 'Cubiertos',
  car: 'Carro',
  scissors: 'Tijeras',
  'shopping-cart': 'Carrito de compras',
  dumbbell: 'Pesa',
  wrench: 'Llave de herramienta',
  'piggy-bank': 'Alcancía',
  landmark: 'Edificio público',
  'building-2': 'Edificio',
  calendar: 'Calendario',
  briefcase: 'Maletín',
  coffee: 'Café',
  croissant: 'Croissant',
  'ice-cream-cone': 'Helado',
  beer: 'Cerveza',
  sandwich: 'Sándwich',
  pizza: 'Pizza',
  sparkles: 'Destellos',
  'flower-2': 'Flor',
  hand: 'Mano',
  'hand-heart': 'Mano con corazón',
  stethoscope: 'Estetoscopio',
  syringe: 'Jeringa',
  'pen-tool': 'Pluma',
  'paw-print': 'Huella',
  dog: 'Perro',
  hotel: 'Hotel',
  'bed-double': 'Cama',
  tent: 'Carpa',
  smartphone: 'Celular',
  bike: 'Moto',
};

const COLOR_DEFAULT = '#5d5497';

/**
 * RegistrarComponent — Registro de clientes (Super Admin).
 *
 * Fase 1: creación y listado de TIPOS DE NEGOCIO (nombre, descripción,
 * ícono y color de acento). Las siguientes fases añadirán el registro
 * de negocios (clientes) y su administrador.
 */
@Component({
  selector: 'app-registrar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        Plus,
        Check,
        AlertCircle,
        Loader2,
        Tag,
        Palette,
        UtensilsCrossed,
        Car,
        Scissors,
        ShoppingCart,
        Dumbbell,
        Wrench,
        PiggyBank,
        Landmark,
        Store,
        Building2,
        Calendar,
        Briefcase,
        Coffee,
        Croissant,
        IceCreamCone,
        Beer,
        Sandwich,
        Pizza,
        Sparkles,
        Flower2,
        Hand,
        HandHeart,
        Stethoscope,
        Syringe,
        PenTool,
        PawPrint,
        Dog,
        Hotel,
        BedDouble,
        Tent,
        Smartphone,
        Bike,
      }),
    },
  ],
  templateUrl: './registrar.component.html',
  styleUrl: './registrar.component.scss',
})
export class RegistrarComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly toast = inject(ToastService);

  protected readonly iconos = ICONOS_DISPONIBLES;

  // ── Formulario ──────────────────────────────────────────────
  protected readonly nombre = signal('');
  protected readonly descripcion = signal('');
  protected readonly icono = signal('store');
  protected readonly color = signal(COLOR_DEFAULT);

  protected readonly saving = signal(false);

  /** El aplicativo que atiende al tipo (id de Restaurante o Reserva). Obligatorio. */
  protected readonly idModulo = signal('');

  /** Lo que se puede elegir como aplicativo: los tipos que son módulo, con nombre legible. */
  protected readonly modulos = computed(() =>
    this.tipos()
      .filter((t) => t.es_modulo)
      .map((t) => ({ id: t.id_tipo_negocio, nombre: t.aplicativo ?? t.nombre })),
  );

  protected readonly nombreValido = computed(
    () => this.nombre().trim().length > 0 && this.idModulo() !== '',
  );

  /** Qué falta para crear (bajo el botón deshabilitado): las mismas dos validaciones. */
  protected readonly falta = computed(() => {
    const sinNombre = this.nombre().trim().length === 0;
    const sinModulo = this.idModulo() === '';
    if (sinNombre && sinModulo) return 'Falta el nombre y el aplicativo';
    if (sinNombre) return 'Falta el nombre';
    if (sinModulo) return 'Falta el aplicativo';
    return null;
  });

  protected nombreIcono(ic: string): string {
    return NOMBRE_ICONO[ic] ?? ic;
  }

  // ── Listado ─────────────────────────────────────────────────
  protected readonly loadingState = signal<LoadingState>('idle');
  protected readonly tipos = signal<TipoNegocio[]>([]);

  ngOnInit(): void {
    this.loadTipos();
  }

  // ── Form handlers ───────────────────────────────────────────
  protected setNombre(e: Event): void {
    this.nombre.set((e.target as HTMLInputElement).value);
  }

  protected setDescripcion(e: Event): void {
    this.descripcion.set((e.target as HTMLTextAreaElement).value);
  }

  protected setModulo(e: Event): void {
    this.idModulo.set((e.target as HTMLSelectElement).value);
  }

  protected setColor(e: Event): void {
    this.color.set((e.target as HTMLInputElement).value);
  }

  protected selectIcono(name: string): void {
    this.icono.set(name);
  }

  protected submit(): void {
    if (!this.nombreValido() || this.saving()) return;

    this.saving.set(true);
    this.adminService
      .createTipoNegocio({
        nombre: this.nombre().trim(),
        descripcion: this.descripcion().trim() || null,
        icono: this.icono(),
        color_hex: this.color(),
        id_tipo_modulo: Number(this.idModulo()),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.exito('Tipo de negocio creado correctamente.');
          this.nombre.set('');
          this.descripcion.set('');
          this.loadTipos();
        },
        error: (err) => {
          this.saving.set(false);
          this.toast.errorHttp(err, 'No se pudo crear el tipo de negocio.');
        },
      });
  }

  // ── Helpers de presentación ─────────────────────────────────
  protected iconoDe(t: TipoNegocio): string {
    return t.icono && this.iconos.includes(t.icono) ? t.icono : 'store';
  }

  /**
   * ¿La clave guardada dice algo que la descripción no dice? Se comparan sin tildes, sin
   * mayúsculas y sin `_`/espacios: «CENTRO DE ESTETICA» bajo «Centro de estética» es lo mismo.
   */
  protected claveDistinta(t: TipoNegocio): boolean {
    if (!t.descripcion) return false;
    const plano = (x: string) =>
      x
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[\s_-]+/g, '')
        .toLowerCase();
    return plano(t.descripcion) !== plano(t.nombre);
  }

  private loadTipos(): void {
    this.loadingState.set('loading');
    this.adminService.getTiposNegocio().subscribe({
      next: (tipos) => {
        this.tipos.set(tipos);
        this.loadingState.set('success');
      },
      error: () => this.loadingState.set('error'),
    });
  }
}
