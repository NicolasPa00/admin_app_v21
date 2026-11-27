import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import { Subject, debounceTime, distinctUntilChanged, switchMap, of } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  AlertCircle,
  Ban,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Trophy,
  X,
} from '../../../core/icons/phosphor';
import { JuegosAdminService } from '../../data-access/juegos-admin.service';
import {
  AliadoCampana,
  CampanaAdmin,
  CampanaForm,
  JuegoAdmin,
  NegocioAliable,
  PartidaDetalle,
  TopFila,
} from '../../models/juegos.models';
import { LoadingState } from '../../models/admin.models';

const ZONA = 'America/Bogota';

/** ISO del servidor → `YYYY-MM-DDTHH:mm` en hora de Bogotá, para un `datetime-local`. */
function aLocal(iso: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: ZONA,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return `${p['year']}-${p['month']}-${p['day']}T${p['hour']}:${p['minute']}`;
}

/** Papeles de aliado que ya entienden los juegos (texto libre en la base; esto solo sugiere). */
const ROLES_SUGERIDOS = ['valla', 'meta', 'camisetas', 'almuerzo'];

/**
 * Juegos (super admin): campañas, aliados y la REVISIÓN DEL TOP antes de premiar.
 *
 * Lo que se decide aquí tiene dinero detrás (premios de verdad), así que la vista empuja a
 * mirar cada partida del top: su recorrido dibujado, sus eventos y su historial, y deja anular la
 * partida o bloquear a la persona. El ranking no se edita a mano: lo recalculan los disparadores
 * de `jug_mejor` en el backend. Ver `admin_ws/docs/juegos/plataforma.md` §8.
 */
@Component({
  selector: 'app-juegos-admin',
  standalone: true,
  imports: [LucideAngularModule],
  templateUrl: './juegos-admin.component.html',
  styleUrl: './juegos-admin.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        AlertCircle,
        Ban,
        Check,
        Pencil,
        Plus,
        RefreshCw,
        Search,
        Trash2,
        Trophy,
        X,
      }),
    },
  ],
})
export class JuegosAdminComponent implements OnInit {
  private readonly api = inject(JuegosAdminService);
  private readonly sanitizer = inject(DomSanitizer);

  private readonly _estado = signal<LoadingState>('idle');
  private readonly _juegos = signal<JuegoAdmin[]>([]);
  private readonly _idJuego = signal<number | null>(null);
  private readonly _idCampana = signal<number | null>(null);
  private readonly _aviso = signal<{ tono: 'ok' | 'mal'; texto: string } | null>(null);

  readonly estado = this._estado.asReadonly();
  readonly juegos = this._juegos.asReadonly();
  readonly aviso = this._aviso.asReadonly();
  readonly roles = ROLES_SUGERIDOS;

  readonly juego = computed(
    () => this._juegos().find((j) => j.id_juego === this._idJuego()) ?? null,
  );
  readonly campana = computed(
    () => this.juego()?.campanas.find((c) => c.id_campana === this._idCampana()) ?? null,
  );

  // ── Formulario de campaña ──
  readonly editando = signal<{ id: number | null; form: CampanaForm } | null>(null);
  readonly guardando = signal(false);

  // ── Top ──
  readonly top = signal<TopFila[]>([]);
  readonly cargandoTop = signal(false);

  // ── Aliados ──
  readonly aliados = signal<AliadoCampana[]>([]);
  readonly aliadosCambiados = signal(false);
  readonly busqueda = signal('');
  readonly resultados = signal<NegocioAliable[]>([]);
  private readonly buscar$ = new Subject<string>();

  // ── Detalle de una partida ──
  readonly detalle = signal<PartidaDetalle | null>(null);
  readonly svg = computed<SafeHtml | null>(() => {
    const s = this.detalle()?.svg;
    // el SVG lo arma el backend (visor.js) con números y un apodo ya limpio de < y &
    return s ? this.sanitizer.bypassSecurityTrustHtml(s) : null;
  });
  readonly filaDetalle = computed(
    () => this.top().find((f) => f.id_partida === this.detalle()?.id_partida) ?? null,
  );
  readonly motivo = signal('');
  readonly accionando = signal(false);

  constructor() {
    this.buscar$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((q) => (q.trim().length >= 2 ? this.api.buscarNegocios(q.trim()) : of([]))),
        takeUntilDestroyed(),
      )
      .subscribe((r) => this.resultados.set(r));
  }

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this._estado.set('loading');
    this.api.resumen().subscribe({
      next: (juegos) => {
        this._juegos.set(juegos);
        if (!juegos.some((j) => j.id_juego === this._idJuego()))
          this._idJuego.set(juegos[0]?.id_juego ?? null);
        const lista = this.juego()?.campanas ?? [];
        if (!lista.some((c) => c.id_campana === this._idCampana())) {
          this.elegirCampana(lista.find((c) => c.en_curso) ?? lista[0] ?? null);
        } else {
          this.cargarCampana();
        }
        this._estado.set('success');
      },
      error: () => this._estado.set('error'),
    });
  }

  elegirJuego(id: number): void {
    this._idJuego.set(id);
    const lista = this.juego()?.campanas ?? [];
    this.elegirCampana(lista.find((c) => c.en_curso) ?? lista[0] ?? null);
  }

  elegirCampana(c: CampanaAdmin | null): void {
    this._idCampana.set(c?.id_campana ?? null);
    this.detalle.set(null);
    this.cargarCampana();
  }

  private cargarCampana(): void {
    const id = this._idCampana();
    this.top.set([]);
    this.aliados.set([]);
    this.aliadosCambiados.set(false);
    if (!id) return;
    this.cargandoTop.set(true);
    this.api.top(id).subscribe({
      next: (t) => {
        this.top.set(t);
        this.cargandoTop.set(false);
      },
      error: () => this.cargandoTop.set(false),
    });
    this.api.aliados(id).subscribe((a) => this.aliados.set(a));
  }

  // ── Campañas ──

  estadoCampana(c: CampanaAdmin): { label: string; tono: 'ok' | 'aviso' | 'neutro' } {
    if (c.estado === 'I') return { label: 'Apagada', tono: 'neutro' };
    if (c.en_curso) return { label: 'En curso', tono: 'ok' };
    return new Date(c.desde) > new Date()
      ? { label: 'Programada', tono: 'aviso' }
      : { label: 'Terminada', tono: 'neutro' };
  }

  nuevaCampana(): void {
    const j = this.juego();
    if (!j) return;
    const ahora = new Date();
    const en30 = new Date(ahora.getTime() + 30 * 86400e3);
    this.editando.set({
      id: null,
      form: {
        id_juego: j.id_juego,
        nombre: '',
        desde: aLocal(ahora.toISOString()),
        hasta: aLocal(en30.toISOString()),
        premios: '',
        estado: 'A',
      },
    });
  }

  editarCampana(c: CampanaAdmin): void {
    this.editando.set({
      id: c.id_campana,
      form: {
        id_juego: c.id_juego,
        nombre: c.nombre,
        desde: aLocal(c.desde),
        hasta: aLocal(c.hasta),
        premios: c.premios ?? '',
        estado: c.estado,
      },
    });
  }

  campo<K extends keyof CampanaForm>(k: K, v: CampanaForm[K]): void {
    const e = this.editando();
    if (e) this.editando.set({ ...e, form: { ...e.form, [k]: v } });
  }

  guardarCampana(): void {
    const e = this.editando();
    if (!e) return;
    this.guardando.set(true);
    this.api.guardarCampana({ ...e.form, premios: e.form.premios || null }, e.id).subscribe({
      next: () => {
        this.guardando.set(false);
        this.editando.set(null);
        this.avisar('ok', 'Campaña guardada. El juego la ve en menos de 30 s.');
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        this.avisar('mal', this.mensaje(err, 'No se pudo guardar la campaña.'));
      },
    });
  }

  // ── Aliados ──

  onBuscar(q: string): void {
    this.busqueda.set(q);
    this.buscar$.next(q);
  }

  agregarAliado(n: NegocioAliable): void {
    this.aliados.update((l) => [
      ...l,
      { id_negocio: n.id_negocio, nombre: n.nombre, rol: 'valla', texto: null },
    ]);
    this.aliadosCambiados.set(true);
    this.busqueda.set('');
    this.resultados.set([]);
  }

  cambiarAliado(i: number, k: 'rol' | 'texto', v: string): void {
    this.aliados.update((l) =>
      l.map((a, j) => (j === i ? { ...a, [k]: k === 'rol' ? v.trim().toLowerCase() : v } : a)),
    );
    this.aliadosCambiados.set(true);
  }

  quitarAliado(i: number): void {
    this.aliados.update((l) => l.filter((_, j) => j !== i));
    this.aliadosCambiados.set(true);
  }

  guardarAliados(): void {
    const id = this._idCampana();
    if (!id) return;
    this.guardando.set(true);
    this.api.guardarAliados(id, this.aliados()).subscribe({
      next: (a) => {
        this.guardando.set(false);
        this.aliados.set(a);
        this.aliadosCambiados.set(false);
        // la tarjeta de la campaña cuenta sus aliados: que no se quede con el número de antes
        this._juegos.update((js) =>
          js.map((j) => ({
            ...j,
            campanas: j.campanas.map((c) =>
              c.id_campana === id ? { ...c, aliados: a.length } : c,
            ),
          })),
        );
        this.avisar('ok', 'Aliados guardados. El juego los pinta en menos de 30 s.');
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        this.avisar(
          'mal',
          this.mensaje(
            err,
            'No se pudieron guardar los aliados. El papel va en minúsculas, sin espacios.',
          ),
        );
      },
    });
  }

  // ── Revisión ──

  verPartida(f: TopFila): void {
    this.motivo.set('');
    this.detalle.set(null);
    this.api.partida(f.id_partida).subscribe({
      next: (d) => this.detalle.set(d),
      error: (err: HttpErrorResponse) =>
        this.avisar('mal', this.mensaje(err, 'No se pudo abrir la partida.')),
    });
  }

  cerrarDetalle(): void {
    this.detalle.set(null);
  }

  aprobar(): void {
    const d = this.detalle();
    if (!d) return;
    this.accionar(this.api.aprobar(d.id_partida), 'Partida marcada como revisada.');
  }

  anular(): void {
    const d = this.detalle();
    if (!d || this.motivo().trim().length < 3) return;
    this.accionar(
      this.api.anular(d.id_partida, this.motivo().trim()),
      `Partida de ${d.apodo} anulada: sale del ranking.`,
    );
  }

  bloquear(bloquear: boolean): void {
    const d = this.detalle();
    if (!d) return;
    const motivo = this.motivo().trim() || null;
    this.accionar(
      this.api.bloquear(d.id_jugador, bloquear, motivo),
      bloquear
        ? `${d.apodo} bloqueado: sale del ranking y no puede jugar.`
        : `${d.apodo} desbloqueado.`,
    );
  }

  private accionar(peticion: ReturnType<JuegosAdminService['aprobar']>, ok: string): void {
    this.accionando.set(true);
    peticion.subscribe({
      next: () => {
        this.accionando.set(false);
        this.detalle.set(null);
        this.avisar('ok', ok);
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.accionando.set(false);
        this.avisar('mal', this.mensaje(err, 'No se pudo completar.'));
      },
    });
  }

  // ── Formato ──

  tiempo(ms: number | null): string {
    if (ms == null) return '—';
    const s = Math.round(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  fecha(iso: string | null): string {
    if (!iso) return '—';
    return new Intl.DateTimeFormat('es-CO', {
      timeZone: ZONA,
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  }

  puntos(n: number): string {
    return new Intl.NumberFormat('es-CO').format(n);
  }

  private avisar(tono: 'ok' | 'mal', texto: string): void {
    this._aviso.set({ tono, texto });
    setTimeout(() => {
      if (this._aviso()?.texto === texto) this._aviso.set(null);
    }, 6000);
  }

  private mensaje(err: HttpErrorResponse, porDefecto: string): string {
    return (err?.error as { message?: string } | null)?.message &&
      err.status < 500 &&
      err.status !== 422
      ? (err.error as { message: string }).message
      : porDefecto;
  }
}
