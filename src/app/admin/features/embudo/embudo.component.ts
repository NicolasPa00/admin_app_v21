import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { AlertCircle, AlertTriangle, Phone, RefreshCw, Users } from '../../../core/icons/phosphor';

import { EstadisticasService } from '../../data-access/estadisticas.service';
import { Embudo, EstadoEmbudo, NegocioEmbudo } from '../../models/embudo.models';
import { LoadingState } from '../../models/admin.models';
import { PaginadorComponent, paginar } from '../../../shared/paginador/paginador.component';
import { AssetService } from '../../../core/services/asset.service';

type Rango = 'todo' | '90' | '30';

/** Etiqueta y tono de cada estado. La pastilla SIEMPRE lleva la palabra, nunca solo el color. */
const ESTADOS: Record<EstadoEmbudo, { label: string; tono: 'ok' | 'aviso' | 'mal' | 'neutro' }> = {
  cliente: { label: 'Cliente', tono: 'ok' },
  en_prueba: { label: 'En prueba', tono: 'neutro' },
  cortesia: { label: 'Cortesía', tono: 'neutro' },
  cliente_vencido: { label: 'Plan vencido', tono: 'aviso' },
  prueba_vencida: { label: 'Prueba vencida', tono: 'mal' },
  baja: { label: 'Baja', tono: 'mal' },
};

/**
 * Tildes de las palabras que salen en las claves de oficio (se guardan en mayúsculas y sin tilde:
 * «SERVICIO TECNICO CELULARES»). Solo presentación: el dato no cambia.
 */
const TILDES: Record<string, string> = {
  tecnico: 'técnico',
  tecnica: 'técnica',
  tecnologia: 'tecnología',
  estetica: 'estética',
  barberia: 'barbería',
  peluqueria: 'peluquería',
  panaderia: 'panadería',
  pasteleria: 'pastelería',
  cafeteria: 'cafetería',
  heladeria: 'heladería',
  pizzeria: 'pizzería',
  papeleria: 'papelería',
  ferreteria: 'ferretería',
  drogueria: 'droguería',
  carniceria: 'carnicería',
  licoreria: 'licorería',
  joyeria: 'joyería',
  optica: 'óptica',
  gestion: 'gestión',
  clinica: 'clínica',
  odontologia: 'odontología',
  veterinaria: 'veterinaria',
  electronica: 'electrónica',
  telefonia: 'telefonía',
  accesorios: 'accesorios',
  gimnasio: 'gimnasio',
  musica: 'música',
  fotografia: 'fotografía',
  lavanderia: 'lavandería',
  floristeria: 'floristería',
  rapida: 'rápida',
  comidas: 'comidas',
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Pruebas y conversión (super admin, INTERNO).
 *
 * Contesta dos preguntas: ¿en qué paso se nos caen los registros? y ¿a quién llamo hoy?
 * Registrado → configuró → primera venta → pagó. A diferencia de «Estadísticas», esta no se
 * enseña a un interesado: lleva nombres y alertas comerciales.
 */
@Component({
  selector: 'app-embudo',
  standalone: true,
  imports: [LucideAngularModule, PaginadorComponent],
  templateUrl: './embudo.component.html',
  styleUrl: './embudo.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({ AlertCircle, AlertTriangle, Phone, RefreshCw, Users }),
    },
  ],
})
export class EmbudoComponent implements OnInit {
  protected readonly pulpo = inject(AssetService).getAssetPath(
    'marca/magma/pulpo-descanso-480-magma.webp',
  );
  private readonly service = inject(EstadisticasService);

  private readonly _estado = signal<LoadingState>('idle');
  private readonly _datos = signal<Embudo | null>(null);
  private readonly _rango = signal<Rango>('todo');
  private readonly _filtro = signal<EstadoEmbudo | 'todos'>('todos');

  readonly estado = this._estado.asReadonly();
  readonly datos = this._datos.asReadonly();
  readonly rango = this._rango.asReadonly();
  readonly filtro = this._filtro.asReadonly();

  readonly rangos: { valor: Rango; label: string }[] = [
    { valor: 'todo', label: 'Todo' },
    { valor: '90', label: '90 días' },
    { valor: '30', label: '30 días' },
  ];

  /** Los cuatro escalones, con su % sobre los registrados y la caída frente al anterior. */
  readonly escalones = computed(() => {
    const k = this._datos()?.kpis;
    if (!k) return [];
    const pasos = [
      { label: 'Se registraron', n: k.registrados, ayuda: 'Negocios creados (sin demos ni sedes)' },
      { label: 'Configuraron', n: k.configurados, ayuda: 'Terminaron la configuración inicial' },
      { label: 'Vendieron algo', n: k.con_venta, ayuda: 'Al menos una venta, cita u orden real' },
      { label: 'Pagaron', n: k.pagaron, ayuda: 'Al menos una mensualidad pagada' },
    ];
    return pasos.map((p, i) => ({
      ...p,
      pct: k.registrados ? Math.round((p.n / k.registrados) * 100) : 0,
      // Con cero, sin barra: el ancho mínimo pintaba un punto de color que parecía «algo».
      ancho: k.registrados && p.n ? Math.max(4, (p.n / k.registrados) * 100) : 0,
      caida: i > 0 && pasos[i - 1].n ? Math.round((1 - p.n / pasos[i - 1].n) * 100) : null,
    }));
  });

  /**
   * Lo accionable primero: los negocios con alguna señal roja (se está yendo) y luego los que
   * traen alerta del embudo, los de prueba que vence antes arriba.
   */
  readonly pendientes = computed(() =>
    (this._datos()?.negocios ?? [])
      .filter((n) => n.alerta || this.rojas(n) > 0)
      .sort(
        (a, b) =>
          this.rojas(b) - this.rojas(a) || (a.dias_prueba ?? 999) - (b.dias_prueba ?? 999),
      ),
  );

  readonly filtros = computed(() => {
    const por = this._datos()?.por_estado ?? {};
    return (Object.keys(ESTADOS) as EstadoEmbudo[])
      .filter((e) => (por[e] ?? 0) > 0)
      .map((e) => ({ valor: e, label: ESTADOS[e].label, n: por[e] ?? 0 }));
  });

  readonly negociosFiltrados = computed(() => {
    const f = this._filtro();
    const lista = this._datos()?.negocios ?? [];
    return f === 'todos' ? lista : lista.filter((n) => n.estado === f);
  });

  // ── Paginación en el cliente (antes eran 46 filas seguidas: 4.600 px de página) ──
  private readonly _pagina = signal(1);
  readonly tamano = signal(10);

  readonly pagina = computed(() => {
    const ultima = Math.max(1, Math.ceil(this.negociosFiltrados().length / this.tamano()));
    return Math.min(this._pagina(), ultima);
  });

  readonly negociosPagina = computed(() =>
    paginar(this.negociosFiltrados(), this.pagina(), this.tamano()),
  );

  irAPagina(p: number): void {
    this._pagina.set(p);
  }

  cambiarTamano(t: number): void {
    this.tamano.set(t);
    this._pagina.set(1);
  }

  /** «Embudo de …» en la cabecera de la tarjeta destacada. */
  readonly rangoTexto = computed(() =>
    this._rango() === 'todo' ? 'todo el historial' : `los últimos ${this._rango()} días`,
  );

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    // Spinner solo en la primera carga; al refrescar se queda lo que había (sin parpadeo).
    if (!this._datos()) this._estado.set('loading');
    const { desde } = this.fechas(this._rango());
    this.service.getEmbudo(desde, null).subscribe({
      next: (d) => {
        this._datos.set(d);
        this._estado.set('success');
      },
      error: () => this._estado.set(this._datos() ? 'success' : 'error'),
    });
  }

  cambiarRango(r: Rango): void {
    if (r === this._rango()) return;
    this._rango.set(r);
    this._filtro.set('todos');
    this._pagina.set(1);
    this._datos.set(null);
    this.cargar();
  }

  cambiarFiltro(f: EstadoEmbudo | 'todos'): void {
    this._filtro.set(f);
    this._pagina.set(1);
  }

  rojas(n: NegocioEmbudo): number {
    return (n.senales ?? []).filter((s) => s.nivel === 'rojo').length;
  }

  etiquetaEstado(e: EstadoEmbudo): string {
    return ESTADOS[e].label;
  }

  tonoEstado(e: EstadoEmbudo): string {
    return ESTADOS[e].tono;
  }

  /**
   * Sello del estado. «Prueba vencida» es un hecho, no una acción: va gris (antes 28 de 46 filas
   * en rojo, todo gritaba). Relleno solo para la prueba que vence en 3 días o menos.
   */
  /** La única tarea que pesa más que las otras: el negocio dejó de usar EscalApp. */
  riesgoDeBaja(n: NegocioEmbudo): boolean {
    return !!n.alerta && n.alerta.includes('riesgo de baja');
  }

  /** El texto de la tarea; con el sello «Riesgo de baja» delante no se repite al final. */
  textoAlerta(n: NegocioEmbudo): string {
    const t = n.alerta ?? '';
    return this.riesgoDeBaja(n) ? t.replace(/:\s*riesgo de baja\s*$/, '') : t;
  }

  selloEstado(n: NegocioEmbudo): { tono: string; accion: boolean } {
    switch (n.estado) {
      case 'cliente':
        return { tono: 'success', accion: false };
      case 'en_prueba':
        return { tono: 'info', accion: n.dias_prueba !== null && n.dias_prueba <= 3 };
      case 'cliente_vencido':
        return { tono: 'warning', accion: false };
      default:
        return { tono: 'neutral', accion: false };
    }
  }

  /** `SERVICIO TECNICO CELULARES` → `Servicio técnico celulares`: mayúscula solo al inicio. */
  oficio(rubro: string | null | undefined): string | null {
    if (!rubro) return null;
    const t = rubro
      .toLowerCase()
      .replace(/_/g, ' ')
      .split(' ')
      .map((w) => TILDES[w] ?? w)
      .join(' ');
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  fecha(iso: string | null): string {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '—' : `${d.getDate()} ${MESES[d.getMonth()]}`;
  }

  mes(clave: string): string {
    const [a, m] = clave.split('-');
    return `${MESES[Number(m) - 1]} ${a}`;
  }

  pct(parte: number, total: number): string {
    return total ? `${Math.round((parte / total) * 100)} %` : '—';
  }

  uso(n: NegocioEmbudo): string {
    if (!n.n_tx) return 'Sin ventas';
    if (n.dias_sin_uso === 0) return 'Hoy';
    return n.dias_sin_uso === 1 ? 'Ayer' : `Hace ${n.dias_sin_uso} días`;
  }

  /** Pesos en es-CO, sin espacio tras el signo: `$20.700` (la misma forma en toda la consola). */
  dinero(v: number): string {
    const n = Math.round(Number(v) || 0);
    return `${n < 0 ? '-' : ''}$${n === 0 ? '0' : Math.abs(n).toLocaleString('es-CO')}`;
  }

  private fechas(r: Rango): { desde: string | null } {
    if (r === 'todo') return { desde: null };
    const d = new Date();
    d.setDate(d.getDate() - Number(r));
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return { desde: `${y}-${m}-${dia}` };
  }
}
