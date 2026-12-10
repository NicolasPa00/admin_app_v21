import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  CircleAlert,
  ChevronDown,
  CircleCheck,
  Clock,
  Copy,
  DotsThree,
  ExternalLink,
  Inbox,
  KeyRound,
  Loader2,
  MailCheck,
  Monitor,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Timer,
  TriangleAlert,
  Upload,
  X,
} from '../../../core/icons/phosphor';

import { NegociosAdminService } from '../../data-access/negocios-admin.service';
import { PagosVerificadosService } from '../../data-access/pagos-verificados.service';
import { NegocioAdmin } from '../../models/admin.models';
import {
  AvisoPago,
  AvisoSinNegocio,
  Buzon,
  CambiosBuzon,
  Totem,
} from '../../models/pagos-verificados.models';
import {
  NegocioSelector,
  SelectorNegocioComponent,
} from '../../../shared/selector-negocio/selector-negocio.component';
import { ModalCabeceraComponent } from '../../../shared/modal-cabecera/modal-cabecera.component';
import { SaludCelularesComponent } from './salud-celulares.component';
import { ToastService } from '../../../shared/toast/toast.service';
import { MenuAcciones } from '../../../shared/menu-acciones/menu-acciones';
import {
  FiltroAvisos,
  UMBRAL_TOTEM_SEG,
  Validacion,
  agregarSinRepetir,
  dinero,
  fechaHora,
  esInformativo,
  estadoEnPalabras,
  filtrarAvisos,
  formatearSegundos,
  interpretarLatencia,
  montoNumero,
  motivoEnPalabras,
  validarCorreo,
  validarCuenta,
  validarTitular,
} from './pagos-verificados.logic';

type Seccion = 'buzon' | 'avisos' | 'totems' | 'sin-negocio';
type Lista = 'correos' | 'cuentas' | 'titulares';

/** Lo que pide confirmación propia (nunca `confirm()` del navegador). */
type Confirmacion = { tipo: 'rotar' } | { tipo: 'regenerar'; totem: Totem };

const LIMITES: Record<Lista, number> = { correos: 10, cuentas: 10, titulares: 5 };
const VALIDADORES: Record<Lista, (t: string) => Validacion> = {
  correos: validarCorreo,
  cuentas: validarCuenta,
  titulares: validarTitular,
};

/**
 * PagosVerificadosComponent — el buzón de avisos del banco y los tótems de un negocio (ADR-035).
 *
 * Solo super admin. El alta se hace CON el dueño, en una llamada: se le da su dirección de
 * reenvío y el filtro de Gmail ya escrito, se le lee el código de confirmación que Gmail nos
 * manda, y se apuntan sus correos, cuentas y titulares. Hasta que se ACTIVA, los avisos se
 * guardan y se ven aquí, pero no concilian ni hay tótem.
 *
 * Las reglas que deciden si un aviso es auténtico viven en el backend; aquí solo se explican
 * (`pagos-verificados.logic.ts`).
 */
@Component({
  selector: 'app-pagos-verificados',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    LucideAngularModule,
    SelectorNegocioComponent,
    ModalCabeceraComponent,
    SaludCelularesComponent,
  ],
  templateUrl: './pagos-verificados.component.html',
  styleUrl: './pagos-verificados.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:pointerdown)': 'menu.clicFuera($event)',
    '(window:resize)': 'menu.cerrar(false)',
  },
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        CircleAlert,
        ChevronDown,
        CircleCheck,
        Clock,
        Copy,
        DotsThree,
        ExternalLink,
        Inbox,
        KeyRound,
        Loader2,
        MailCheck,
        Monitor,
        Plus,
        Power,
        QrCode,
        RefreshCw,
        Save,
        Search,
        ShieldCheck,
        Timer,
        TriangleAlert,
        Upload,
        X,
      }),
    },
  ],
})
export class PagosVerificadosComponent implements OnInit {
  private readonly api = inject(PagosVerificadosService);
  private readonly negociosApi = inject(NegociosAdminService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly motivoEnPalabras = motivoEnPalabras;
  protected readonly estadoEnPalabras = estadoEnPalabras;
  protected readonly esInformativo = esInformativo;
  protected readonly formatearSegundos = formatearSegundos;
  protected readonly montoNumero = montoNumero;
  protected readonly dinero = dinero;
  protected readonly fechaHora = fechaHora;
  protected readonly UMBRAL = UMBRAL_TOTEM_SEG;
  protected readonly LIMITES = LIMITES;

  // ── Negocios ──────────────────────────────────────────────────
  readonly negocios = signal<NegocioAdmin[]>([]);
  readonly idNegocio = signal<number | null>(null);
  readonly busqueda = signal('');
  readonly cargandoNegocios = signal(true);

  readonly opcionesNegocio = computed<NegocioSelector[]>(() => {
    const q = this.busqueda().trim().toLowerCase();
    const id = this.idNegocio();
    return this.negocios()
      .filter((n) => !q || n.nombre.toLowerCase().includes(q) || n.id_negocio === id)
      .map((n) => ({ id: n.id_negocio, nombre: n.nombre }));
  });

  readonly seccion = signal<Seccion>('buzon');

  // ── Buzón ─────────────────────────────────────────────────────
  readonly buzon = signal<Buzon | null>(null);
  readonly cargando = signal(false);
  readonly errorCarga = signal<string | null>(null);
  readonly guardando = signal(false);
  /** El 422 del backend (`BUZON_INCOMPLETO`…), junto al botón Guardar. */
  readonly errorGuardar = signal<{ mensaje: string; code: string | null } | null>(null);

  readonly correos = signal<string[]>([]);
  readonly cuentas = signal<string[]>([]);
  readonly titulares = signal<string[]>([]);
  readonly llave = signal('');
  readonly titularCobro = signal('');
  readonly activo = signal(false);
  readonly simular = signal(false);
  /** «Anunciar pagos en voz alta» en el POS del negocio (2026-12-10). Nace apagada. */
  readonly voz = signal(false);
  /** «Verificar transferencias del POS» (2026-12-10). Nace apagada. */
  readonly transferenciasPos = signal(false);
  /** El QR Bre-B del banco (lo que pinta el tótem) y la llave que dice. */
  readonly qrCobro = signal<string | null>(null);
  readonly qrLlave = signal<string | null>(null);
  readonly leyendoQr = signal(false);
  readonly errorQr = signal<string | null>(null);

  /** Lo que se está escribiendo en cada lista antes de «Agregar», y su error. */
  readonly borrador = signal<Record<Lista, string>>({ correos: '', cuentas: '', titulares: '' });
  readonly errorLista = signal<Record<Lista, string | null>>({
    correos: null,
    cuentas: null,
    titulares: null,
  });

  readonly cambiosPendientes = computed(() => {
    const b = this.buzon();
    if (!b) return false;
    const igual = (x: string[], y: string[]) => x.join('|') === y.join('|');
    return (
      !igual(this.correos(), b.correos) ||
      !igual(this.cuentas(), b.cuentas) ||
      !igual(this.titulares(), b.titulares) ||
      this.llave().trim() !== (b.llave_cobro ?? '') ||
      this.titularCobro().trim() !== (b.titular_cobro ?? '') ||
      this.activo() !== b.activo ||
      this.simular() !== b.simular_pagos ||
      this.voz() !== (b.anunciar_pagos_voz === true) ||
      this.transferenciasPos() !== (b.verificar_transferencias_pos === true) ||
      this.qrCobro() !== (b.qr_cobro ?? null)
    );
  });

  /** Lo que falta para poder activar (el backend lo vuelve a comprobar con BUZON_INCOMPLETO). */
  readonly faltaParaActivar = computed(() => {
    const f: string[] = [];
    if (!this.correos().length) f.push('al menos un correo del dueño');
    if (!this.llave().trim()) f.push('la llave de cobro');
    return f;
  });

  readonly latencia = computed(() => interpretarLatencia(this.buzon()?.latencia));

  // ── Avisos ────────────────────────────────────────────────────
  readonly avisos = signal<AvisoPago[]>([]);
  readonly cargandoAvisos = signal(false);
  readonly filtro = signal<FiltroAvisos>('todos');
  readonly avisosFiltrados = computed(() => filtrarAvisos(this.avisos(), this.filtro()));
  readonly conteo = computed(() => {
    const a = this.avisos();
    const autenticos = a.filter((x) => x.autentico).length;
    return { todos: a.length, autenticos, rechazados: a.length - autenticos };
  });

  // ── Tótems ────────────────────────────────────────────────────
  readonly totems = signal<Totem[]>([]);
  readonly cargandoTotems = signal(false);
  readonly nombreTotem = signal('');
  readonly creandoTotem = signal(false);
  readonly totemOcupado = signal<number | null>(null);

  // ── Sin negocio ───────────────────────────────────────────────
  readonly sinNegocio = signal<AvisoSinNegocio[]>([]);
  /** Errores de carga, en línea en su bloque (sin toast: el toast es para lo que hizo el usuario). */
  readonly errorAvisos = signal<string | null>(null);
  readonly errorTotems = signal<string | null>(null);
  readonly errorSinNegocio = signal<string | null>(null);

  // ── «Más acciones» de un tótem ──
  protected readonly menu = new MenuAcciones('pv-menu');

  protected readonly totemDelMenu = computed(() => {
    const m = this.menu.abierto();
    return m ? (this.totems().find((t) => t.id_totem === m.id) ?? null) : null;
  });

  protected desdeMenu(accion: 'regenerar' | 'alternar'): void {
    const t = this.totemDelMenu();
    if (!t) return;
    this.menu.cerrar(false);
    if (accion === 'regenerar') this.pedirRegenerar(t);
    else this.alternarTotem(t);
  }

  /** Sello del estado de un aviso (solo presentación). */
  protected tonoEstado(estado: string | null | undefined): { tono: string; accion: boolean } {
    switch (estado) {
      case 'CONCILIADO':
        return { tono: 'success', accion: false };
      case 'REVISAR':
        return { tono: 'warning', accion: true };
      case 'LIBRE':
        return { tono: 'warning', accion: false };
      default:
        return { tono: 'neutral', accion: false };
    }
  }
  readonly cargandoSinNegocio = signal(false);
  private sinNegocioCargado = false;

  // ── Confirmación ──────────────────────────────────────────────
  readonly confirmacion = signal<Confirmacion | null>(null);
  readonly confirmando = signal(false);

  ngOnInit(): void {
    this.negociosApi.getNegocios().subscribe({
      next: (lista) => {
        const activos = lista
          .filter((n) => n.estado === 'A')
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
        this.negocios.set(activos);
        this.cargandoNegocios.set(false);
        const pedido = Number(this.route.snapshot.queryParamMap.get('negocio'));
        const elegido = activos.find((n) => n.id_negocio === pedido) ?? activos[0];
        if (elegido) this.seleccionar(elegido.id_negocio);
      },
      error: (err) => {
        this.cargandoNegocios.set(false);
        this.errorCarga.set(err?.error?.message ?? 'No se pudieron cargar los negocios.');
      },
    });
  }

  seleccionar(id: number): void {
    this.idNegocio.set(id);
    this.errorGuardar.set(null);
    this.cargarBuzon();
    this.cargarAvisos();
    this.cargarTotems();
  }

  /** Desde «Pagos sin dueño»: abre los avisos de ese negocio para asignar o devolver el pago. */
  verAvisosDe(idNegocio: number): void {
    if (!this.negocios().some((n) => n.id_negocio === idNegocio)) {
      this.toast.aviso('Ese negocio no está entre los activos.');
      return;
    }
    this.busqueda.set('');
    if (this.idNegocio() !== idNegocio) this.seleccionar(idNegocio);
    this.cambiarSeccion('avisos');
    this.filtro.set('todos');
  }

  cambiarSeccion(s: Seccion): void {
    this.seccion.set(s);
    if (s === 'sin-negocio' && !this.sinNegocioCargado) this.cargarSinNegocio();
  }

  // ── Buzón ─────────────────────────────────────────────────────

  cargarBuzon(): void {
    const id = this.idNegocio();
    if (!id) return;
    this.cargando.set(true);
    this.errorCarga.set(null);
    this.api.obtenerBuzon(id).subscribe({
      next: (b) => {
        if (this.idNegocio() !== id) return;
        this.aplicarBuzon(b);
        this.cargando.set(false);
      },
      error: (err) => {
        if (this.idNegocio() !== id) return;
        this.buzon.set(null);
        this.errorCarga.set(err?.error?.message ?? 'No se pudo cargar el buzón de pagos.');
        this.cargando.set(false);
      },
    });
  }

  private aplicarBuzon(b: Buzon): void {
    this.buzon.set(b);
    this.correos.set([...b.correos]);
    this.cuentas.set([...b.cuentas]);
    this.titulares.set([...b.titulares]);
    this.llave.set(b.llave_cobro ?? '');
    this.titularCobro.set(b.titular_cobro ?? '');
    this.activo.set(b.activo);
    this.simular.set(b.simular_pagos === true);
    this.voz.set(b.anunciar_pagos_voz === true);
    this.transferenciasPos.set(b.verificar_transferencias_pos === true);
    this.qrCobro.set(b.qr_cobro ?? null);
    this.qrLlave.set(b.qr_llave ?? null);
    this.errorQr.set(null);
    this.borrador.set({ correos: '', cuentas: '', titulares: '' });
    this.errorLista.set({ correos: null, cuentas: null, titulares: null });
  }

  lista(l: Lista): string[] {
    return l === 'correos' ? this.correos() : l === 'cuentas' ? this.cuentas() : this.titulares();
  }

  private fijarLista(l: Lista, valores: string[]): void {
    if (l === 'correos') this.correos.set(valores);
    else if (l === 'cuentas') this.cuentas.set(valores);
    else this.titulares.set(valores);
  }

  escribir(l: Lista, texto: string): void {
    this.borrador.update((b) => ({ ...b, [l]: texto }));
    if (this.errorLista()[l]) this.errorLista.update((e) => ({ ...e, [l]: null }));
  }

  agregar(l: Lista): void {
    const v = VALIDADORES[l](this.borrador()[l]);
    if (!v.ok) {
      this.errorLista.update((e) => ({ ...e, [l]: v.error }));
      return;
    }
    if (this.lista(l).length >= LIMITES[l]) {
      this.errorLista.update((e) => ({ ...e, [l]: `Máximo ${LIMITES[l]}.` }));
      return;
    }
    this.fijarLista(l, agregarSinRepetir(this.lista(l), v.valor, LIMITES[l]));
    this.borrador.update((b) => ({ ...b, [l]: '' }));
  }

  quitar(l: Lista, valor: string): void {
    this.fijarLista(
      l,
      this.lista(l).filter((x) => x !== valor),
    );
  }

  descartar(): void {
    const b = this.buzon();
    if (b) this.aplicarBuzon(b);
    this.errorGuardar.set(null);
  }

  guardar(): void {
    const id = this.idNegocio();
    if (!id || this.guardando()) return;

    // Lo escrito y no agregado se agrega solo si es válido: es lo que la persona espera.
    for (const l of ['correos', 'cuentas', 'titulares'] as Lista[]) {
      if (this.borrador()[l].trim()) this.agregar(l);
    }
    if (Object.values(this.errorLista()).some(Boolean)) return;

    const cambios: CambiosBuzon = {
      correos: this.correos(),
      cuentas: this.cuentas(),
      titulares: this.titulares(),
      llave_cobro: this.llave().trim() || null,
      titular_cobro: this.titularCobro().trim() || null,
      activo: this.activo(),
      qr_cobro: this.qrCobro(),
      ...(this.buzon()?.es_demo ? { simular_pagos: this.simular() } : {}),
      anunciar_pagos_voz: this.voz(),
      verificar_transferencias_pos: this.transferenciasPos(),
    };
    this.guardando.set(true);
    this.errorGuardar.set(null);
    this.api.guardarBuzon(id, cambios).subscribe({
      next: (b) => {
        this.aplicarBuzon(b);
        this.guardando.set(false);
        this.toast.exito(b.activo ? 'Buzón guardado y activo.' : 'Buzón guardado.');
      },
      error: (err) => {
        this.guardando.set(false);
        const e = err?.error ?? {};
        const detalle = Array.isArray(e.errors) && e.errors[0]?.msg ? ` (${e.errors[0].msg})` : '';
        this.errorGuardar.set({
          mensaje: (e.message ?? 'No se pudo guardar el buzón.') + detalle,
          code: e.code ?? null,
        });
        // BUZON_INCOMPLETO: el backend lo dejó inactivo; el interruptor lo refleja.
        if (e.code === 'BUZON_INCOMPLETO') this.activo.set(false);
      },
    });
  }

  // ── Avisos ────────────────────────────────────────────────────

  // ── QR de cobro ───────────────────────────────────────────────

  /**
   * Lee la captura del QR del banco (Nequi → Bre-B → «Mi QR», sin valor). La imagen solo viaja
   * para leerla; lo que se guarda es su contenido, y solo al pulsar «Guardar».
   */
  async subirQr(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (!archivo) return;
    if (!archivo.type.startsWith('image/')) {
      this.errorQr.set('Sube una imagen (la captura del QR).');
      return;
    }
    this.leyendoQr.set(true);
    this.errorQr.set(null);
    let imagen: string;
    try {
      imagen = await imagenParaLeer(archivo);
    } catch {
      this.leyendoQr.set(false);
      this.errorQr.set('No se pudo abrir la imagen.');
      return;
    }
    this.api.leerQr(imagen).subscribe({
      next: (r) => {
        this.leyendoQr.set(false);
        this.qrCobro.set(r.qr_cobro);
        this.qrLlave.set(r.llave);
        // La llave del QR llena «Llave de cobro» si estaba vacía: es la misma cuenta.
        if (r.llave && !this.llave().trim()) this.llave.set(r.llave);
        this.toast.exito('QR leído. Pulsa «Guardar» para publicarlo en el tótem.');
      },
      error: (err) => {
        this.leyendoQr.set(false);
        this.errorQr.set(err?.error?.message ?? 'No se pudo leer el QR.');
      },
    });
  }

  quitarQr(): void {
    this.qrCobro.set(null);
    this.qrLlave.set(null);
    this.errorQr.set(null);
  }

  cargarAvisos(): void {
    const id = this.idNegocio();
    if (!id) return;
    this.cargandoAvisos.set(true);
    this.errorAvisos.set(null);
    this.api.avisos(id, 200).subscribe({
      next: (a) => {
        if (this.idNegocio() !== id) return;
        this.avisos.set(a);
        this.cargandoAvisos.set(false);
      },
      error: (err) => {
        if (this.idNegocio() !== id) return;
        this.avisos.set([]);
        this.cargandoAvisos.set(false);
        // Error de carga: se dice en línea, en su bloque (el toast queda para lo que hace el usuario).
        this.errorAvisos.set(err?.error?.message ?? 'No se pudieron cargar los avisos.');
      },
    });
  }

  private readonly salud = viewChild(SaludCelularesComponent);

  /** El único «Actualizar» de la página: la sección abierta y la salud de los celulares. */
  refrescar(): void {
    this.salud()?.cargar();
    if (!this.idNegocio()) return;
    if (this.seccion() === 'sin-negocio') {
      this.cargarSinNegocio();
      return;
    }
    this.cargarBuzon();
    this.cargarAvisos();
  }

  /**
   * «Reintentar» del aviso de error: sin negocios cargados, vuelve a pedir la lista. En los dos
   * casos recarga también la salud de los celulares (es el único «Reintentar» de la página: la
   * tarjeta de salud se esconde mientras la página ya está diciendo que falló).
   */
  reintentar(): void {
    if (!this.negocios().length) {
      this.salud()?.cargar();
      this.errorCarga.set(null);
      this.cargandoNegocios.set(true);
      this.ngOnInit();
      return;
    }
    this.refrescar();
  }

  // ── Tótems ────────────────────────────────────────────────────

  cargarTotems(): void {
    const id = this.idNegocio();
    if (!id) return;
    this.cargandoTotems.set(true);
    this.errorTotems.set(null);
    this.api.totems(id).subscribe({
      next: (t) => {
        if (this.idNegocio() !== id) return;
        this.totems.set(t);
        this.cargandoTotems.set(false);
      },
      error: (err) => {
        if (this.idNegocio() !== id) return;
        this.totems.set([]);
        this.cargandoTotems.set(false);
        this.errorTotems.set(err?.error?.message ?? 'No se pudieron cargar los tótems.');
      },
    });
  }

  crearTotem(): void {
    const id = this.idNegocio();
    const nombre = this.nombreTotem().trim();
    if (!id || nombre.length < 2 || this.creandoTotem()) return;
    this.creandoTotem.set(true);
    this.api.crearTotem(id, nombre).subscribe({
      next: (t) => {
        this.totems.update((l) => [...l, t]);
        this.nombreTotem.set('');
        this.creandoTotem.set(false);
        this.toast.exito(`Tótem «${t.nombre}» creado.`);
      },
      error: (err) => {
        this.creandoTotem.set(false);
        this.toast.errorHttp(err, 'No se pudo crear el tótem.');
      },
    });
  }

  alternarTotem(t: Totem): void {
    this.actualizarTotem(
      t,
      { activo: !t.activo },
      t.activo ? 'Tótem desactivado.' : 'Tótem activado.',
    );
  }

  private actualizarTotem(
    t: Totem,
    cambios: { activo?: boolean; regenerar?: boolean },
    mensaje: string,
    alTerminar?: () => void,
  ): void {
    const id = this.idNegocio();
    if (!id) return;
    this.totemOcupado.set(t.id_totem);
    this.api.actualizarTotem(id, t.id_totem, cambios).subscribe({
      next: (nuevo) => {
        this.totems.update((l) => l.map((x) => (x.id_totem === nuevo.id_totem ? nuevo : x)));
        this.totemOcupado.set(null);
        this.toast.exito(mensaje);
        alTerminar?.();
      },
      error: (err) => {
        this.totemOcupado.set(null);
        this.toast.errorHttp(err, 'No se pudo actualizar el tótem.');
        alTerminar?.();
      },
    });
  }

  // ── Sin negocio ───────────────────────────────────────────────

  cargarSinNegocio(): void {
    this.cargandoSinNegocio.set(true);
    this.errorSinNegocio.set(null);
    this.api.avisosSinNegocio(100).subscribe({
      next: (a) => {
        this.sinNegocio.set(a);
        this.sinNegocioCargado = true;
        this.cargandoSinNegocio.set(false);
      },
      error: (err) => {
        this.cargandoSinNegocio.set(false);
        this.errorSinNegocio.set(
          err?.error?.message ?? 'No se pudieron cargar los avisos sin negocio.',
        );
      },
    });
  }

  // ── Confirmaciones ────────────────────────────────────────────

  pedirRotar(): void {
    this.confirmacion.set({ tipo: 'rotar' });
  }

  pedirRegenerar(t: Totem): void {
    this.confirmacion.set({ tipo: 'regenerar', totem: t });
  }

  cerrarConfirmacion(): void {
    if (!this.confirmando()) this.confirmacion.set(null);
  }

  confirmar(): void {
    const c = this.confirmacion();
    const id = this.idNegocio();
    if (!c || !id || this.confirmando()) return;
    this.confirmando.set(true);
    const fin = () => {
      this.confirmando.set(false);
      this.confirmacion.set(null);
    };

    if (c.tipo === 'rotar') {
      this.api.rotarDireccion(id).subscribe({
        next: (b) => {
          this.aplicarBuzon(b);
          fin();
          this.toast.aviso('Dirección nueva. Cambia el reenvío en el Gmail del dueño.');
        },
        error: (err) => {
          fin();
          this.toast.errorHttp(err, 'No se pudo cambiar la dirección.');
        },
      });
      return;
    }
    this.actualizarTotem(
      c.totem,
      { regenerar: true },
      `Código nuevo para «${c.totem.nombre}». Configura otra vez la pantalla.`,
      fin,
    );
  }

  // ── Utilidades ────────────────────────────────────────────────

  async copiar(texto: string, que: string): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || !texto) return;
    try {
      await navigator.clipboard.writeText(texto);
      this.toast.exito(`${que} copiado.`);
    } catch {
      this.toast.error('No se pudo copiar: selecciónalo y cópialo a mano.');
    }
  }

  valorInput(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }
}

/**
 * La captura lista para enviar: si es grande, se reduce a 1400 px de ancho (un QR se sigue leyendo
 * de sobra y el cuerpo no pasa de ~1 MB). Las pequeñas van tal cual.
 */
async function imagenParaLeer(archivo: File): Promise<string> {
  const original = await new Promise<string>((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(String(lector.result));
    lector.onerror = () => mal(lector.error);
    lector.readAsDataURL(archivo);
  });
  if (archivo.size <= 900_000) return original;
  const bitmap = await createImageBitmap(archivo);
  const escala = Math.min(1, 1400 / bitmap.width);
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(bitmap.width * escala);
  lienzo.height = Math.round(bitmap.height * escala);
  const ctx = lienzo.getContext('2d');
  if (!ctx) return original;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
  return lienzo.toDataURL('image/png');
}
