import { AssetService } from '../../../core/services/asset.service';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  AlertCircle,
  BarChart3,
  Check,
  CircleCheck,
  History,
  ImageIcon,
  Loader2,
  Lock,
  Megaphone,
  Pause,
  Play,
  Reply,
  Send,
  Smartphone,
  TriangleAlert,
  Users,
  X,
} from '../../../core/icons/phosphor';

import { PromocionesService } from '../../data-access/promociones.service';
import {
  Audiencia,
  Campana,
  CodigoSegmento,
  Disponibilidad,
  EstadoCampana,
  InformeCampana,
  MotivoGate,
  PlantillaPromo,
  Simulacion,
} from '../../models/promociones.models';
import { ModalCabeceraComponent } from '../../../shared/modal-cabecera/modal-cabecera.component';
import { ToastService } from '../../../shared/toast/toast.service';

type Vista = 'nueva' | 'historial';

/** Pesos por dólar con que el simulador del backend estima el costo de Meta (fx de referencia). */
const COP_POR_USD = 3900;
const MAX_OFERTA = 360;
const PLANTILLA_TEXTO = 'promocion_escalapp';
const PLANTILLA_IMAGEN = 'promocion_escalapp_imagen';

/** Cómo se dice cada estado, y de qué color va su sello (la palabra siempre va). */
const ESTADOS: Record<EstadoCampana, { texto: string; tono: string }> = {
  BORRADOR: { texto: 'Borrador', tono: 'neutral' },
  PENDIENTE_PLANTILLA: { texto: 'Esperando a WhatsApp', tono: 'warning' },
  LISTA: { texto: 'Lista', tono: 'info' },
  PROGRAMADA: { texto: 'Programada', tono: 'info' },
  ENVIANDO: { texto: 'Enviando', tono: 'primary' },
  PAUSADA: { texto: 'En pausa', tono: 'warning' },
  ENVIADA: { texto: 'Enviada', tono: 'success' },
  CANCELADA: { texto: 'Cancelada', tono: 'neutral' },
  FALLIDA: { texto: 'Falló', tono: 'error' },
};

/**
 * Los segmentos, dichos para EscalApp. El backend los nombra como en un restaurante («vinieron
 * hace…, todavía se acuerdan del negocio»); aquí el hecho es la ACTIVIDAD del cliente registrado:
 * que nos escribió por WhatsApp o que aceptó los términos (`hechos/escalapp.js`, 2026-12-06).
 */
const SEGMENTOS_ESCALAPP: Partial<Record<CodigoSegmento, { nombre: string; descripcion: string }>> =
  {
    en_riesgo: {
      nombre: 'Hace 1 a 4 meses',
      descripcion: 'Su última actividad fue hace entre 45 días y 4 meses.',
    },
    dormido: {
      nombre: 'Hace más de 4 meses',
      descripcion: 'Sin actividad hace más de 4 meses.',
    },
    ocasional: { nombre: 'Recientes', descripcion: 'Tuvieron actividad en los últimos 45 días.' },
    intermedio: { nombre: 'Activos', descripcion: 'Dos o tres veces, la última hace poco.' },
    frecuente: {
      nombre: 'Muy activos',
      descripcion: 'Cuatro veces o más, la última hace poco.',
    },
    sin_actividad: {
      nombre: 'Sin actividad',
      descripcion: 'Nunca nos escribieron ni aceptaron los términos.',
    },
  };

/** Motivos de omisión del informe, en palabras del panel. */
const OMISIONES: Record<string, string> = {
  se_dio_de_baja: 'Se dio de baja antes de salir',
  bloqueo_whatsapp: 'Tiene el chat bloqueado',
  campana_cancelada: 'La promoción se canceló',
};

/**
 * Promociones del WhatsApp de EscalApp — campañas masivas a NUESTROS contactos (2026-12-06).
 *
 * Es la misma maquinaria de los negocios (`/admin/promociones/*`, v1 de `master`) con el negocio
 * fijo de tipo ESCALAPP. Lo propio de EscalApp vive en el backend:
 *
 * - **A quién**: solo quien le escribió al WhatsApp de EscalApp (`hechos/escalapp.js`), sin los de
 *   baja ni los que bloquearon. Los administradores que nunca nos escribieron NO entran salvo
 *   decisión del dueño (`PROMOS_ESCALAPP_CLIENTES_PANEL`, Ley 1581). Filtros: clientes con plan
 *   vigente, plan vencido, interesados sin cuenta.
 * - **Qué dice**: la plantilla `promocion_escalapp` («porque tienes cuenta en EscalApp»), no
 *   la de los restaurantes.
 * - **Quién**: solo super administrador (403 `PROMOS_SOLO_SUPER_ADMIN`), y solo si el negocio
 *   EscalApp tiene `permite_promociones`.
 *
 * Nada sale sin pasar la compuerta del backend: plantilla aprobada por Meta, número conectado y
 * una prueba entregada a un celular. La pantalla enseña los motivos; no decide.
 */
@Component({
  selector: 'app-asistente-promociones',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, LucideAngularModule, ModalCabeceraComponent],
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        AlertCircle,
        BarChart3,
        Check,
        CircleCheck,
        History,
        ImageIcon,
        Loader2,
        Lock,
        Megaphone,
        Pause,
        Play,
        Reply,
        Send,
        Smartphone,
        TriangleAlert,
        Users,
        X,
      }),
    },
  ],
  templateUrl: './asistente-promociones.component.html',
  styleUrl: './asistente-promociones.component.scss',
})
export class AsistentePromocionesComponent implements OnInit {
  protected readonly pulpo = inject(AssetService).getAssetPath(
    'marca/magma/pulpo-descanso-480-magma.webp',
  );
  private readonly api = inject(PromocionesService);
  private readonly toast = inject(ToastService);
  private readonly platformId = inject(PLATFORM_ID);

  /** El negocio de tipo ESCALAPP (lo trae el resumen del asistente). */
  readonly idNegocio = input.required<number>();

  readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  readonly vista = signal<Vista>('nueva');

  private readonly _disp = signal<Disponibilidad | null>(null);
  private readonly _audiencia = signal<Audiencia | null>(null);
  private readonly _plantillas = signal<PlantillaPromo[]>([]);
  private readonly _campanas = signal<Campana[]>([]);
  readonly disp = this._disp.asReadonly();
  readonly audiencia = this._audiencia.asReadonly();
  readonly plantillas = this._plantillas.asReadonly();
  readonly campanas = this._campanas.asReadonly();

  // ── La promoción que se arma ──
  readonly segmentosSel = signal<CodigoSegmento[]>([]);
  readonly filtro = signal<string | null>(null);
  readonly simulacion = signal<Simulacion | null>(null);
  readonly simulando = signal(false);
  readonly nombre = signal('');
  readonly oferta = signal('');
  readonly conImagen = signal(false);
  readonly imagenUrl = signal<string | null>(null);
  /** El nombre del archivo elegido, para que el recuadro diga cuál quedó. */
  readonly nombreImagen = signal<string | null>(null);
  /**
   * La imagen elegida, leída en el navegador (`blob:`), para verla en el acto en el recuadro y en
   * el teléfono de la vista previa. La URL del servidor (`imagenUrl`) es la que viaja al enviar;
   * no se usa para pintar porque llega después de subir y, en local, apunta a otro origen.
   */
  readonly imagenVista = signal<string | null>(null);
  /** Lo que se pinta: la del navegador si hay, si no la del servidor. */
  readonly imagenAMostrar = computed(() => this.imagenVista() ?? this.imagenUrl());

  /** Los botones que trae la plantilla (los de respuesta rápida), en su orden. */
  readonly botonesPrevia = computed(() => {
    const botones = (this.plantillaActual()?.botones ?? [])
      .filter((b) => b.tipo === 'QUICK_REPLY')
      .map((b) => b.texto);
    return botones.length ? botones : ['Quiero saber más', 'No quiero promociones'];
  });
  readonly subiendo = signal(false);
  readonly preparando = signal(false);
  /** La recién preparada: debajo aparecen la prueba y el envío. */
  readonly preparada = signal<Campana | null>(null);
  readonly telefonoPrueba = signal('');
  readonly accionEnCurso = signal<string | null>(null);
  readonly ultimoBloqueo = signal<MotivoGate[]>([]);

  // ── Informe ──
  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  readonly informe = signal<InformeCampana | null>(null);
  readonly cargandoInforme = signal(false);

  readonly MAX_OFERTA = MAX_OFERTA;
  readonly ESTADOS = ESTADOS;

  /** Apagado para EscalApp (lista blanca): se enseña la pantalla bloqueada, con cómo encenderlo. */
  readonly apagado = computed(() => this._disp()?.motivo === 'PROMOS_NO_HABILITADO');
  readonly puedeEnviar = computed(() => this._disp()?.envio_disponible === true);
  readonly motivosEnvio = computed(() => this._disp()?.envio_motivos ?? []);
  readonly avisosEnvio = computed(() => this._disp()?.avisos ?? []);

  readonly segmentos = computed(() =>
    [...(this._audiencia()?.segmentos ?? [])]
      .filter((s) => s.personas > 0 || s.recomendado)
      .sort((a, b) => a.orden - b.orden)
      .map((s) => ({ ...s, ...(SEGMENTOS_ESCALAPP[s.codigo] ?? {}) })),
  );
  readonly filtros = computed(() => this._audiencia()?.filtros ?? []);

  readonly plantillaElegida = computed(() =>
    this.conImagen() ? PLANTILLA_IMAGEN : PLANTILLA_TEXTO,
  );
  readonly plantillaActual = computed(
    () => this._plantillas().find((p) => p.nombre === this.plantillaElegida()) ?? null,
  );

  readonly destinatarios = computed(() => this.simulacion()?.enviables ?? null);
  readonly costoMeta = computed(() => {
    const s = this.simulacion();
    if (!s) return null;
    return s.meta.costo_estimado_local ?? Math.round(s.meta.costo_usd * COP_POR_USD);
  });

  readonly listaParaPreparar = computed(
    () =>
      !this.apagado() &&
      this.nombre().trim().length >= 3 &&
      this.oferta().trim().length >= 10 &&
      (this.destinatarios() ?? 0) > 0 &&
      (!this.conImagen() || !!this.imagenUrl()) &&
      !this.preparando(),
  );

  /** La vista previa, con el cuerpo que guarda el backend (el mismo que revisa Meta). */
  readonly vistaPrevia = computed(() => {
    const cuerpo =
      this.plantillaActual()?.cuerpo ??
      'Hola {{1}}, te escribimos de {{2}} 👋\n\n{{3}}\n\nRecibes este mensaje porque tienes ' +
        'cuenta en EscalApp. Si te interesa, toca «Quiero saber más» o respóndenos por aquí.';
    const oferta =
      this.oferta().trim() || 'Aquí va tu oferta: corta, con una sola idea y hasta cuándo vale.';
    const [antes, despues] = cuerpo
      .replace('{{1}}', 'Carolina')
      .replace('{{2}}', 'EscalApp')
      .split('{{3}}');
    return { antes, oferta, despues: despues ?? '' };
  });

  readonly resumenHistorial = computed(() => {
    const lista = this._campanas();
    const salieron = lista.reduce((n, c) => n + (c.encolados ?? 0), 0);
    const costo = lista.reduce((n, c) => {
      const enviada = ['ENVIADA', 'ENVIANDO', 'PAUSADA'].includes(c.estado);
      if (!enviada || !c.destinatarios) return n;
      // Estimado sobre lo que salió (el costo guardado es de toda la lista).
      const porMensaje = Number(c.costo_usd || 0) / c.destinatarios;
      return n + porMensaje * (c.encolados ?? 0);
    }, 0);
    return {
      enviadas: lista.filter((c) => !!c.enviando_desde).length,
      salieron,
      costo: Math.round(costo * COP_POR_USD),
      enCurso: lista.filter((c) => ['ENVIANDO', 'PROGRAMADA', 'PAUSADA'].includes(c.estado)).length,
    };
  });

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) this.cargar();
  }

  cargar(): void {
    const id = this.idNegocio();
    this.estado.set('cargando');
    this.api.disponible(id).subscribe({
      next: (d) => {
        this._disp.set(d);
        if (d.motivo === 'PROMOS_NO_HABILITADO') {
          this.estado.set('listo');
          return;
        }
        forkJoin({
          audiencia: this.api.audiencia(id),
          plantillas: this.api.plantillas(id).pipe(catchError(() => of([] as PlantillaPromo[]))),
          campanas: this.api.campanas(id),
        }).subscribe({
          next: (r) => {
            this._audiencia.set(r.audiencia);
            this._plantillas.set(r.plantillas);
            this._campanas.set(r.campanas);
            // Primera vez: lo recomendado ya marcado, para que la cifra no arranque en cero.
            if (!this.segmentosSel().length) {
              this.segmentosSel.set(
                r.audiencia.segmentos.filter((s) => s.recomendado).map((s) => s.codigo),
              );
            }
            this.estado.set('listo');
            this.recalcular();
          },
          error: () => this.estado.set('error'),
        });
      },
      error: () => this.estado.set('error'),
    });
  }

  verVista(v: Vista): void {
    this.vista.set(v);
  }

  // ── A quién ──

  estaElegido(codigo: CodigoSegmento): boolean {
    return this.segmentosSel().includes(codigo);
  }

  alternarSegmento(codigo: CodigoSegmento): void {
    this.segmentosSel.update((l) =>
      l.includes(codigo) ? l.filter((c) => c !== codigo) : [...l, codigo],
    );
    this.recalcular();
  }

  elegirFiltro(codigo: string | null): void {
    this.filtro.set(codigo);
    this.recalcular();
  }

  recalcular(): void {
    const segmentos = this.segmentosSel();
    if (!segmentos.length && !this.filtro()) {
      this.simulacion.set(null);
      return;
    }
    this.simulando.set(true);
    this.api.simular({ idNegocio: this.idNegocio(), segmentos, filtro: this.filtro() }).subscribe({
      next: (s) => {
        this.simulacion.set(s);
        this.simulando.set(false);
      },
      error: (e: unknown) => {
        this.simulando.set(false);
        this.toast.errorHttp(e, 'No se pudo calcular a cuántos les llega.');
      },
    });
  }

  // ── Qué dice ──

  elegirImagen(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) return;
    this.soltarVista();
    this.imagenVista.set(URL.createObjectURL(archivo));
    this.nombreImagen.set(archivo.name);
    this.subiendo.set(true);
    this.api.subirImagen(this.idNegocio(), archivo).subscribe({
      next: (r) => {
        this.imagenUrl.set(r.url);
        this.nombreImagen.set(archivo.name);
        this.subiendo.set(false);
      },
      error: (e: unknown) => {
        this.subiendo.set(false);
        this.soltarVista();
        this.nombreImagen.set(null);
        input.value = '';
        this.toast.errorHttp(e, 'No se pudo subir la imagen.');
      },
    });
  }

  /** Quita la imagen elegida (y limpia el input, para poder volver a elegir la misma). */
  quitarImagen(input: HTMLInputElement): void {
    this.soltarVista();
    this.imagenUrl.set(null);
    this.nombreImagen.set(null);
    input.value = '';
  }

  /** Libera la imagen leída en el navegador (si no, queda en memoria hasta cerrar la pestaña). */
  private soltarVista(): void {
    const url = this.imagenVista();
    if (url) URL.revokeObjectURL(url);
    this.imagenVista.set(null);
  }

  // ── Preparar, probar y enviar ──

  preparar(): void {
    if (!this.listaParaPreparar()) return;
    this.preparando.set(true);
    this.api
      .crearCampana({
        idNegocio: this.idNegocio(),
        nombre: this.nombre().trim(),
        plantilla: this.plantillaElegida(),
        oferta: this.oferta().trim(),
        imagenUrl: this.conImagen() ? this.imagenUrl() : null,
        segmentos: this.segmentosSel(),
        filtro: this.filtro(),
      })
      .subscribe({
        next: (c) => {
          this.preparando.set(false);
          this.preparada.set(c);
          this.toast.exito('Promoción preparada. Todavía no ha salido nada.');
          this.refrescarCampanas();
        },
        error: (e: unknown) => {
          this.preparando.set(false);
          this.toast.errorHttp(e, 'No se pudo preparar la promoción.');
        },
      });
  }

  mandarPrueba(c: Campana): void {
    const tel = this.telefonoPrueba().trim();
    if (!tel) return;
    this.accionEnCurso.set(`prueba:${c.id_campana}`);
    this.api.prueba(this.idNegocio(), c.id_campana, tel).subscribe({
      next: (r) => {
        this.accionEnCurso.set(null);
        this.toast.exito(`Prueba enviada a ${r.telefono}. Mira que llegue antes de enviar.`);
      },
      error: (e: unknown) => this.fallo(e, 'No se pudo mandar la prueba.'),
    });
  }

  enviar(c: Campana): void {
    this.accionEnCurso.set(`enviar:${c.id_campana}`);
    this.ultimoBloqueo.set([]);
    this.api.enviar(this.idNegocio(), c.id_campana).subscribe({
      next: () => {
        this.accionEnCurso.set(null);
        this.toast.exito('Promoción en marcha: sale con ritmo, entre las 8:00 y las 21:00.');
        if (this.preparada()?.id_campana === c.id_campana) this.preparada.set(null);
        this.refrescarCampanas();
      },
      error: (e: unknown) => this.fallo(e, 'No se pudo enviar la promoción.'),
    });
  }

  pausar(c: Campana): void {
    this.accionEnCurso.set(`pausar:${c.id_campana}`);
    this.api.pausar(this.idNegocio(), c.id_campana).subscribe({
      next: () => {
        this.accionEnCurso.set(null);
        this.toast.exito('Promoción pausada. Lo que ya salió no se puede deshacer.');
        this.refrescarCampanas();
      },
      error: (e: unknown) => this.fallo(e, 'No se pudo pausar.'),
    });
  }

  cancelar(c: Campana): void {
    this.accionEnCurso.set(`cancelar:${c.id_campana}`);
    this.api.cancelar(this.idNegocio(), c.id_campana).subscribe({
      next: () => {
        this.accionEnCurso.set(null);
        this.toast.exito('Promoción cancelada: lo pendiente no saldrá.');
        if (this.preparada()?.id_campana === c.id_campana) this.preparada.set(null);
        this.refrescarCampanas();
      },
      error: (e: unknown) => this.fallo(e, 'No se pudo cancelar.'),
    });
  }

  /** Un error de la compuerta trae los motivos: se enseñan todos, no solo el primero. */
  private fallo(e: unknown, porDefecto: string): void {
    this.accionEnCurso.set(null);
    const errores = (e as HttpErrorResponse)?.error?.errors;
    const detalle = Array.isArray(errores?.detalle) ? (errores.detalle as MotivoGate[]) : [];
    this.ultimoBloqueo.set(detalle);
    this.toast.errorHttp(e, porDefecto);
  }

  ocupado(accion: string, c: Campana): boolean {
    return this.accionEnCurso() === `${accion}:${c.id_campana}`;
  }

  private refrescarCampanas(): void {
    this.api.campanas(this.idNegocio()).subscribe({
      next: (l) => this._campanas.set(l),
      error: () => undefined,
    });
  }

  // ── Historial ──

  sePuedeEnviar(c: Campana): boolean {
    return ['LISTA', 'PENDIENTE_PLANTILLA'].includes(c.estado);
  }
  sePuedeReanudar(c: Campana): boolean {
    return c.estado === 'PAUSADA';
  }
  sePuedePausar(c: Campana): boolean {
    return ['ENVIANDO', 'PROGRAMADA'].includes(c.estado);
  }
  sePuedeCancelar(c: Campana): boolean {
    return !['ENVIADA', 'CANCELADA', 'FALLIDA'].includes(c.estado);
  }
  tieneInforme(c: Campana): boolean {
    return !!c.enviando_desde;
  }

  costoDe(c: Campana): number | null {
    if (!c.costo_usd) return null;
    const salio = ['ENVIADA', 'ENVIANDO', 'PAUSADA'].includes(c.estado);
    const usd = Number(c.costo_usd);
    // Lo que ya salió, o lo presupuestado si todavía no sale.
    const base = salio && c.destinatarios ? (usd / c.destinatarios) * (c.encolados ?? 0) : usd;
    return Math.round(base * COP_POR_USD);
  }

  verInforme(c: Campana): void {
    this.informe.set(null);
    this.cargandoInforme.set(true);
    const d = this.dialogo()?.nativeElement;
    if (d && !d.open) d.showModal();
    this.api.informe(this.idNegocio(), c.id_campana).subscribe({
      next: (i) => {
        this.informe.set(i);
        this.cargandoInforme.set(false);
      },
      error: (e: unknown) => {
        this.cargandoInforme.set(false);
        this.cerrarInforme();
        this.toast.errorHttp(e, 'No se pudo leer el informe.');
      },
    });
  }

  cerrarInforme(): void {
    this.dialogo()?.nativeElement.close();
  }

  motivoOmision(m: string | null): string {
    return (m && OMISIONES[m]) || m || 'Otro motivo';
  }

  fecha(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('es-CO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  pesos(v: number | null): string {
    if (v == null) return '—';
    return '$' + v.toLocaleString('es-CO');
  }
}
