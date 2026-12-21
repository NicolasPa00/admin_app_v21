import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LucideAngularModule, LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  AlertCircle,
  Building2,
  Check,
  CircleCheck,
  CirclePlay,
  FileText,
  Info,
  Loader2,
  Save,
  Store,
  TriangleAlert,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  LayoutDashboard,
  ListOrdered,
  Pencil,
  Receipt,
  ReceiptText,
  ShieldCheck,
  Users,
} from '../../../core/icons/phosphor';

import { forkJoin, of } from 'rxjs';
import {
  EmpresaEscalapp,
  EmpresaEscalappService,
} from '../../data-access/empresa-escalapp.service';
import { AdminService } from '../../data-access/admin.service';
import { AuthService } from '../../../auth/data-access/auth.service';
import { esSuperAdmin } from '../../guards/admin.guard';
import { esSoloContador } from '../../../auth/models/roles';
import { FeOperacionComponent, SeccionEmision } from './fe-operacion/fe-operacion.component';
import {
  DocumentoHabilitacion,
  FeHabilitacionComponent,
} from './fe-habilitacion/fe-habilitacion.component';
import { FacturacionService } from '../../data-access/facturacion.service';
import { FeCertificadosRevisionComponent } from './fe-certificados-revision/fe-certificados-revision.component';
import { Negocio } from '../../models/admin.models';
import { TelefonoPaisComponent } from '../../../shared/telefono-pais/telefono-pais.component';
import {
  NegocioSelector,
  SelectorNegocioComponent,
} from '../../../shared/selector-negocio/selector-negocio.component';
import {
  CatalogosFiscales,
  Declaracion,
  EstadoEmision,
  EstadoRegistro,
  FeVista,
  FichaFiscal,
  ModoFacturacion,
  TipoPersona,
} from '../../models/facturacion.models';
import {
  TEXTO_CONTRIBUYENTE,
  TEXTO_MODO,
  TEXTO_REGIMEN,
  TEXTO_TRIBUTO,
  conPuntos,
  describirResponsabilidad,
} from './facturacion-textos';

/** Las pestañas de la pantalla. El id es el que va en la URL (`?seccion=`). */
export type SeccionFacturacion = SeccionEmision | 'datos-legales' | 'otros';

interface Pestana {
  id: SeccionFacturacion;
  nombre: string;
  icono: string;
  /** Sello ámbar al lado del nombre («Pendiente»). */
  marca?: string;
}

const SECCIONES_EMISION: SeccionEmision[] = [
  'resumen',
  'habilitacion',
  'certificado',
  'numeracion',
  'factura',
];

/**
 * Las pestañas de antes (eran 9 y no cabían ni a 1440 px), a la nueva que las contiene. Los
 * enlaces viejos (`?seccion=cobros`, del portal o de un correo) siguen funcionando.
 */
const SECCION_VIEJA: Record<string, { seccion: SeccionFacturacion; doc?: 'soporte' | 'nomina' }> = {
  impuestos: { seccion: 'factura' },
  cobros: { seccion: 'factura' },
  soporte: { seccion: 'otros', doc: 'soporte' },
  nomina: { seccion: 'otros', doc: 'nomina' },
};

/** El tipo de documento de la ficha, dicho dentro de una frase. */
const TIPO_DOCUMENTO: Record<string, string> = {
  '31': 'NIT',
  '13': 'cédula',
  '22': 'cédula de extranjería',
  '41': 'pasaporte',
};

/**
 * FacturacionComponent — los datos fiscales del negocio (FE-1).
 *
 * ## Lo que esta pantalla NO hace, y es lo más importante de ella
 *
 * **No abre con un formulario.** Abre con una sola pregunta: *«¿tu negocio está registrado en
 * Cámara de Comercio y tiene RUT?»*. Buena parte de los clientes de EscalApp son negocios
 * informales, y ayudarlos a crecer es parte de por qué existe el producto. Si al entrar aquí se
 * encontraran veinte campos pidiendo códigos de responsabilidad fiscal, la lectura sería «esto
 * no es para mí» — y el cliente pequeño de hoy es el grande de dentro de dos años.
 *
 * De ahí los tres caminos, que salen de `estado_registro`:
 *
 *   NO_DECLARADO → se le pregunta
 *   SIN_REGISTRO → **se le deja en paz**, con un mensaje amable y ni un campo más
 *   REGISTRADO   → ahora sí, el formulario
 *
 * La diferencia entre los dos primeros parece un matiz y es justo lo contrario: si se pierde,
 * la pantalla acaba dándole la lata para siempre a alguien que **ya contestó**.
 *
 * ## Por qué la lista de «lo que falta» no está aquí
 *
 * Viene del backend, en `estado.faltan`, ya redactada en español. La tentación era escribirla en
 * el frontend —es una lista de campos obligatorios, parece cosa de formulario— pero lo que la
 * DIAN exige cambia, y con la lista duplicada cambiaría en dos sitios y se olvidaría uno.
 * Aquí solo se pinta.
 *
 * ## El dígito de verificación se calcula solo, y eso no es adivinar
 *
 * Si se escribe el NIT sin DV, el backend lo calcula: el DV es una función del número. Lo que
 * **no** se adivina es dónde termina el NIT cuando llega todo pegado. Y si se escribe un DV que
 * no corresponde, se rechaza diciendo cuál era — vale la pena que reviente aquí, porque si pasa,
 * la DIAN rechaza *cada* documento de ese negocio y su mensaje no siempre dice que el problema
 * era el DV.
 *
 * ## Datos y declaración se guardan por separado
 *
 * Dos botones y dos endpoints, a propósito. Corregir una dirección no es lo mismo que declarar
 * la situación legal del negocio: lo segundo queda firmado con quién y cuándo, y es lo único que
 * respalda a EscalApp si el cliente declara algo que no es cierto. Eso, además, tiene que estar
 * en los términos y condiciones — ver `admin_ws/docs/obligaciones-escalapp.md` §6.
 */
@Component({
  selector: 'app-facturacion',
  standalone: true,
  imports: [
    FormsModule,
    LucideAngularModule,
    TelefonoPaisComponent,
    SelectorNegocioComponent,
    RouterLink,
    FeOperacionComponent,
    FeHabilitacionComponent,
    FeCertificadosRevisionComponent,
  ],
  templateUrl: './facturacion.component.html',
  styleUrl: './facturacion.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: LUCIDE_ICONS,
      multi: true,
      useValue: new LucideIconProvider({
        AlertCircle,
        Building2,
        Check,
        CircleCheck,
        CirclePlay,
        FileText,
        Info,
        Loader2,
        Save,
        Store,
        TriangleAlert,
        ArrowLeft,
        ArrowRight,
        BadgeCheck,
        LayoutDashboard,
        ListOrdered,
        Pencil,
        Receipt,
        ReceiptText,
        ShieldCheck,
        Users,
      }),
    },
  ],
})
export class FacturacionComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly facturacion = inject(FacturacionService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly empresas = inject(EmpresaEscalappService);
  private readonly injector = inject(Injector);
  private readonly enNavegador = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly barraPestanas = viewChild<ElementRef<HTMLElement>>('barraPestanas');

  /**
   * La emisión —credenciales del proveedor, rangos, activar— la configura EscalApp, no el
   * inquilino: el bloque de abajo solo existe para el super admin. Ocultarlo aquí no es lo que
   * lo protege; sus rutas responden 403 a cualquier otro.
   */
  readonly esSuper = computed(() => esSuperAdmin(this.auth.currentUser()));

  /**
   * Quien solo es contador edita los DATOS fiscales (decisión del dueño, 2026-11-30), pero no la
   * declaración legal (constituido / obligado / modo de facturación): esa deja firma de quien
   * responde por el negocio, y el servidor se la niega con 403. Aquí no se le ofrecen esos botones.
   */
  readonly soloContador = computed(() => esSoloContador(this.auth.currentUser()));

  // ── Estado ────────────────────────────────────────────────────
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);

  readonly negocios = signal<Negocio[]>([]);
  readonly idNegocio = signal<number | null>(null);

  /**
   * El negocio de tipo ESCALAPP (la empresa), solo para el super admin. Su facturación es la de
   * EscalApp —emite las mensualidades—, así que la pantalla abre ahí. Los negocios de los clientes
   * siguen en el selector: desde aquí se les configura la «Emisión».
   */
  readonly empresa = signal<EmpresaEscalapp | null>(null);
  readonly viendoEmpresa = computed(
    () =>
      this.esSuper() && this.empresa() !== null && this.idNegocio() === this.empresa()!.id_negocio,
  );

  /**
   * Para el super admin, «Facturación» del menú es SOLO la de EscalApp (decisión del dueño,
   * 2026-12-11): sin selector de negocios. La emisión de un cliente se abre desde Negocios → «Más
   * acciones» → «Facturación» (`?negocio=<id>`), igual que su contabilidad. Los demás roles
   * conservan el selector entre sus negocios. Si no aparece el negocio ESCALAPP, el de siempre.
   */
  readonly verSelector = computed(() => !this.esSuper() || this.empresa() === null);

  /** El super admin viendo la facturación de un cliente (abierta desde Negocios). */
  readonly viendoCliente = computed(
    () => this.esSuper() && this.empresa() !== null && !this.viendoEmpresa(),
  );

  /** Los chips de negocio. Sin estado por negocio: no hay dato barato de dónde sacarlo. */
  readonly opcionesNegocio = computed<NegocioSelector[]>(() => {
    const emp = this.empresa();
    const lista = this.negocios()
      .filter((n) => n.id_negocio !== emp?.id_negocio)
      .map((n) => ({ id: n.id_negocio, nombre: n.nombre }));
    return emp ? [{ id: emp.id_negocio, nombre: `${emp.nombre} (la empresa)` }, ...lista] : lista;
  });
  readonly ficha = signal<FichaFiscal | null>(null);
  readonly estado = signal<EstadoEmision | null>(null);
  readonly catalogos = signal<CatalogosFiscales>({ departamentos: [], impuestos: [] });

  /** Copia editable del formulario. La ficha del servidor se deja intacta para comparar. */
  readonly form = signal<Partial<FichaFiscal>>({});

  // ── Asistente ─────────────────────────────────────────────────
  readonly pasos = [
    { id: 'dian', corto: 'DIAN', titulo: 'Datos del negocio ante la DIAN' },
    { id: 'impuestos', corto: 'Impuestos', titulo: 'Régimen e impuestos' },
    { id: 'contacto', corto: 'Contacto', titulo: 'Dirección y contacto' },
    { id: 'activar', corto: 'Activar', titulo: 'Activar la facturación' },
  ];
  readonly enAsistente = signal(false);
  readonly paso = signal(0);

  /**
   * ¿El plan del negocio incluye facturación? Hoy ningún plan lo distingue, así que está libre.
   * Cuando el plan traiga la marca, se lee aquí y el último paso se bloquea solo.
   */
  readonly planPermiteFacturar = computed(() => true);

  // ── Derivados ─────────────────────────────────────────────────
  readonly negocioActual = computed(() =>
    this.negocios().find((n) => n.id_negocio === this.idNegocio()),
  );

  readonly estadoRegistro = computed<EstadoRegistro>(
    () => this.ficha()?.estado_registro ?? 'NO_DECLARADO',
  );

  /** ¿Toca enseñar el formulario fiscal? Solo si el negocio dijo que está registrado. */
  readonly mostrarFormulario = computed(() => this.estadoRegistro() === 'REGISTRADO');

  readonly esPersonaNatural = computed(() => this.form().tipo_persona === '2');

  /**
   * Una persona jurídica está obligada a facturar SIEMPRE, sin umbral. No es algo que tenga
   * sentido preguntarle: se le informa.
   */
  readonly obligadaPorSerJuridica = computed(() => this.form().tipo_persona === '1');

  readonly puedeEmitir = computed(() => this.estado()?.puede === true);
  readonly faltantes = computed(() => this.estado()?.faltan ?? []);

  // ── Pestañas ──────────────────────────────────────────────────

  /**
   * La emisión del negocio (solo super admin), para decidir el orden de las pestañas y si la
   * pregunta «¿está constituido?» todavía tiene sentido. Se carga UNA vez aquí y se le pasa a
   * `FeOperacion` (`precargada`), que avisa al cambiarla.
   */
  readonly emision = signal<FeVista | null>(null);
  /** De qué negocio es la emisión que hay (o la que se intentó leer y falló). */
  private readonly emisionDe = signal<number | null>(null);
  /** Ya se sabe (o se intentó saber) la emisión del negocio elegido. */
  readonly emisionLista = computed(
    () => this.idNegocio() !== null && this.emisionDe() === this.idNegocio(),
  );

  /** Ya emite documentos reales: activo y en producción. */
  readonly enProduccion = computed(() => {
    const c = this.emision()?.config;
    return c?.estado === 'ACTIVO' && c?.ambiente === 'PRODUCCION';
  });

  /**
   * Con el facturador encendido la pregunta «¿Tu negocio está constituido?» sobra: ya contestó
   * que sí y está facturando (o en pruebas). Entonces se enseñan sus datos legales.
   */
  readonly facturadorEncendido = computed(() => {
    if (this.estadoRegistro() !== 'REGISTRADO') return false;
    // Solo cuenta lo que de verdad emite: haber elegido un modo en la declaración no basta.
    const estado = this.emision()?.config?.estado;
    return estado === 'ACTIVO' || estado === 'EN_PRUEBAS';
  });

  /**
   * Quien no es super admin no puede leer la emisión: no sabe si el facturador está encendido.
   * Si ya contestó la pregunta, se le enseña su respuesta en una línea con «Cambiar».
   */
  readonly cambiandoRegistro = signal(false);
  readonly preguntaColapsada = computed(
    () =>
      !this.esSuper() &&
      !this.soloContador() &&
      this.estadoRegistro() !== 'NO_DECLARADO' &&
      !this.cambiandoRegistro(),
  );

  /** «NIT», «cédula»… para las frases del certificado. */
  readonly tipoDocumentoLegal = computed(
    () => TIPO_DOCUMENTO[this.ficha()?.tipo_documento ?? ''] ?? 'NIT',
  );

  /**
   * Las pestañas. Quien no es super admin solo tiene sus datos legales (la emisión la configura
   * EscalApp). Mientras el negocio no emite en producción, «Pruebas ante la DIAN» va de segunda y
   * marcada; después baja al final como «Ambiente y estado».
   */
  readonly pestanas = computed<Pestana[]>(() => {
    if (!this.esSuper()) return [];
    const habilitacion: Pestana = this.enProduccion()
      ? { id: 'habilitacion', nombre: 'Ambiente y estado', icono: 'badge-check' }
      : {
          id: 'habilitacion',
          nombre: 'Pruebas ante la DIAN',
          icono: 'badge-check',
          marca: 'Pendiente',
        };
    // Siete como mucho: más no caben en la raya (a 1440 px ya se salían nueve).
    return [
      { id: 'resumen', nombre: 'Resumen', icono: 'layout-dashboard' },
      ...(this.enProduccion() ? [] : [habilitacion]),
      { id: 'datos-legales', nombre: 'Datos legales', icono: 'building-2' },
      { id: 'certificado', nombre: 'Certificado', icono: 'shield-check' },
      { id: 'numeracion', nombre: 'Numeración', icono: 'list-ordered' },
      { id: 'factura', nombre: 'Factura', icono: 'receipt' },
      { id: 'otros', nombre: 'Otros documentos', icono: 'receipt-text' },
      ...(this.enProduccion() ? [habilitacion] : []),
    ];
  });

  /** Dentro de «Otros documentos»: documento soporte o nómina (`?doc=`). */
  private readonly docPedido = signal<string | null>(null);
  readonly otroDocumento = computed<DocumentoHabilitacion>(() =>
    this.docPedido() === 'nomina' ? 'NOMINA' : 'DS',
  );

  irADocumento(doc: DocumentoHabilitacion): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { seccion: 'otros', doc: doc === 'NOMINA' ? 'nomina' : 'soporte' },
      queryParamsHandling: 'merge',
    });
  }

  /** Lo que pide la URL (`?seccion=`); se valida contra las pestañas que existen. */
  private readonly seccionPedida = signal<string | null>(null);

  readonly seccion = computed<SeccionFacturacion>(() => {
    const lista = this.pestanas();
    if (lista.length === 0) return 'datos-legales';
    const pedida = this.seccionPedida();
    return lista.find((p) => p.id === pedida)?.id ?? 'resumen';
  });

  /** Si la pestaña es de la emisión, cuál; si no, null (y `FeOperacion` no se pinta). */
  readonly seccionEmision = computed<SeccionEmision | null>(() => {
    const s = this.seccion();
    return (SECCIONES_EMISION as string[]).includes(s) ? (s as SeccionEmision) : null;
  });

  /** Cambia de pestaña dejándolo en la URL, para poder enlazarla. */
  irA(id: string): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { seccion: id },
      queryParamsHandling: 'merge',
    });
  }

  // ── Datos legales, dichos para una persona ────────────────────

  protected readonly conPuntos = conPuntos;

  /** El nombre legal: la razón social o, en una persona natural, sus nombres y apellidos. */
  readonly nombreLegal = computed(() => {
    const f = this.ficha();
    if (!f) return '';
    const persona = [f.primer_nombre, f.otros_nombres, f.primer_apellido, f.segundo_apellido]
      .filter((x) => !!x && String(x).trim())
      .join(' ');
    return f.razon_social || persona || '';
  });

  readonly documentoLegal = computed(() => {
    const f = this.ficha();
    if (!f?.numero_documento) return null;
    const tipo =
      { '31': 'NIT', '13': 'Cédula', '22': 'Cédula de extranjería', '41': 'Pasaporte' }[
        f.tipo_documento ?? ''
      ] ?? 'Documento';
    return `${tipo} ${conPuntos(f.numero_documento)}${f.dv ? '-' + f.dv : ''}`;
  });

  readonly tipoPersonaTexto = computed(() => {
    const t = this.ficha()?.tipo_persona;
    return t === '1' ? 'Empresa (persona jurídica)' : t === '2' ? 'Persona natural' : null;
  });

  readonly responsabilidades = computed(() =>
    (this.ficha()?.responsabilidades_fiscales ?? []).map((codigo) => ({
      codigo,
      texto: describirResponsabilidad(codigo),
    })),
  );

  readonly impuestosQueCobra = computed(() =>
    (this.ficha()?.tributos ?? []).map((t) => TEXTO_TRIBUTO[t] ?? t).join(', '),
  );

  /** «Pasto, Nariño»; el código DANE va aparte (`ciudadDane`), como dato secundario. */
  readonly ciudad = computed(() => {
    const f = this.ficha();
    if (!f?.municipio_dane && !f?.departamento_dane) return null;
    const depto = this.catalogos().departamentos.find((d) => d.codigo === f.departamento_dane);
    // El backend ya puede traerlo con el departamento («Pasto, Nariño»): no se repite.
    if (f.municipio_nombre?.includes(',')) return f.municipio_nombre;
    const municipio =
      f.municipio_nombre || (f.municipio_dane ? `Municipio DANE ${f.municipio_dane}` : null);
    return [municipio, depto?.nombre ?? null].filter(Boolean).join(', ');
  });
  readonly ciudadDane = computed(() => {
    const f = this.ficha();
    return f?.municipio_nombre && f.municipio_dane ? `DANE ${f.municipio_dane}` : null;
  });

  /** `+573000000000` → «+57 300 000 0000». Lo que no se reconoce se deja como llegó. */
  readonly telefonoLegal = computed(() => {
    const t = String(this.ficha()?.telefono_facturacion ?? '').trim();
    if (!t) return null;
    const d = t.replace(/\D/g, '');
    const m = /^(?:57)?(\d{3})(\d{3})(\d{4})$/.exec(d);
    return m && (d.length === 10 || d.startsWith('57')) ? `+57 ${m[1]} ${m[2]} ${m[3]}` : t;
  });

  /**
   * Lo que le falta a la ficha, en UNA lista: lo que exige la DIAN para emitir (lo redacta el
   * backend) más lo que conviene tener aunque no bloquee (actividad, régimen, contribuyente).
   */
  readonly faltaEnFicha = computed(() => {
    const f = this.ficha();
    const lista = this.puedeEmitir() ? [] : [...this.faltantes()];
    const ya = (palabra: RegExp) => lista.some((x) => palabra.test(x));
    if (f && !f.actividad_ciiu && !ya(/CIIU|actividad/i))
      lista.push('La actividad económica (CIIU), casilla 46 del RUT');
    if (f && !f.regimen && !ya(/r[ée]gimen/i)) lista.push('El régimen');
    if (f && !f.tipo_contribuyente && !ya(/contribuyente/i)) lista.push('El tipo de contribuyente');
    return lista;
  });
  /** «Completar» abre el asistente donde está lo primero que falta. */
  readonly pasoQueFalta = computed(() => {
    const f = this.ficha();
    if (!f?.numero_documento || !(f.razon_social || f.primer_nombre)) return 0;
    if (!f.actividad_ciiu || !f.regimen || !f.tipo_contribuyente) return 1;
    return 2;
  });

  readonly textoRegimen = (r: string | null | undefined) => (r ? (TEXTO_REGIMEN[r] ?? r) : null);
  readonly textoContribuyente = (t: string | null | undefined) =>
    t ? (TEXTO_CONTRIBUYENTE[t] ?? t) : null;
  readonly textoModo = (m: string | null | undefined) => TEXTO_MODO[m ?? 'NINGUNO'] ?? m;

  /** `2026-11-14T…` → «14/11/2026». */
  readonly fechaDeclaracion = computed(() => {
    const d = this.ficha()?.declarado_en;
    const m = d ? /^(\d{4})-(\d{2})-(\d{2})/.exec(d) : null;
    return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
  });

  constructor() {
    // La pestaña activa siempre a la vista en la raya (en el celular la raya se desplaza).
    effect(() => {
      // También cuando aparece la raya (llega después de cargar) o cambian las pestañas.
      this.seccion();
      this.pestanas();
      const barra = this.barraPestanas();
      if (!this.enNavegador || !barra) return;
      afterNextRender(
        () => {
          const activa =
            this.barraPestanas()?.nativeElement.querySelector<HTMLElement>('.ui-pestana--on');
          if (typeof activa?.scrollIntoView === 'function') {
            activa.scrollIntoView({ inline: 'nearest', block: 'nearest' });
          }
        },
        { injector: this.injector },
      );
    });
  }

  ngOnInit(): void {
    // Al super admin se le suma el negocio de EscalApp (puede no estar asignado a él) y abre ahí.
    const empresa$ = this.esSuper() ? this.empresas.empresa() : of(null);
    forkJoin({ negocios: this.adminService.getMisNegociosUsuario(), empresa: empresa$ }).subscribe({
      next: ({ negocios, empresa }) => {
        this.negocios.set(negocios);
        this.empresa.set(empresa);
        const ids = [
          ...(empresa ? [empresa.id_negocio] : []),
          ...negocios.map((n) => n.id_negocio),
        ];
        if (ids.length > 0) {
          // El portal del contador y Negocios abren aquí con `?negocio=<id>`: la ficha de UNA
          // empresa no puede terminar mostrando (y dejando editar) el RUT de otra. Si no está en la
          // lista, la primera (para el super admin, EscalApp). Se escucha la URL y no solo la
          // primera lectura: del cliente al menú «Facturación» Angular reusa el componente.
          this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
            const vieja = SECCION_VIEJA[q.get('seccion') ?? ''];
            if (vieja) {
              // Un enlace de antes: se lleva a la pestaña nueva sin dejar el viejo en el historial.
              this.router.navigate([], {
                relativeTo: this.route,
                queryParams: { seccion: vieja.seccion, doc: vieja.doc ?? null },
                queryParamsHandling: 'merge',
                replaceUrl: true,
              });
              return;
            }
            this.seccionPedida.set(q.get('seccion'));
            this.docPedido.set(q.get('doc'));
            const pedido = Number(q.get('negocio'));
            const id = ids.includes(pedido) ? pedido : ids[0];
            if (id !== this.idNegocio()) this.seleccionar(id);
          });
        } else {
          this.cargando.set(false);
        }
      },
      error: () => {
        this.error.set('No se pudieron cargar tus negocios.');
        this.cargando.set(false);
      },
    });

    this.facturacion.getCatalogos().subscribe({
      next: (c) => this.catalogos.set(c),
      // Sin catálogos la pantalla sigue siendo usable: los desplegables quedan vacíos y el
      // resto del formulario funciona. No merece tapar la vista con un error.
      error: () => this.catalogos.set({ departamentos: [], impuestos: [] }),
    });
  }

  /** Abre el asistente de los datos legales, en el paso pedido (0 = el primero). */
  abrirAsistente(paso = 0): void {
    this.paso.set(paso);
    this.error.set(null);
    this.aviso.set(null);
    this.enAsistente.set(true);
  }

  cerrarAsistente(): void {
    this.enAsistente.set(false);
  }

  siguiente(): void {
    this.paso.update((p) => Math.min(p + 1, this.pasos.length - 1));
  }

  atras(): void {
    if (this.paso() === 0) this.cerrarAsistente();
    else this.paso.update((p) => p - 1);
  }

  /** Al terminar «Dirección y contacto» se guarda todo el formulario y se pasa a activar. */
  guardarYContinuar(): void {
    this.guardar(() => this.siguiente());
  }

  seleccionar(idNegocio: number): void {
    // Nada del negocio anterior puede quedar a la vista (ni, peor, en el formulario que se guarda).
    this.enAsistente.set(false);
    this.cambiandoRegistro.set(false);
    this.idNegocio.set(idNegocio);
    this.ficha.set(null);
    this.estado.set(null);
    this.form.set({});
    this.emision.set(null);
    this.emisionDe.set(null);
    if (this.esSuper()) this.cargarEmision(idNegocio);
    this.cargando.set(true);
    this.error.set(null);
    this.aviso.set(null);

    this.facturacion.getDatosFiscales(idNegocio).subscribe({
      next: ({ ficha, estado }) => {
        if (idNegocio !== this.idNegocio()) return; // llegó tarde: ya se cambió de negocio
        this.ficha.set(ficha);
        this.estado.set(estado);
        this.form.set({ ...ficha });
        this.cargando.set(false);
      },
      error: (err) => {
        if (idNegocio !== this.idNegocio()) return;
        this.error.set(err?.error?.message ?? 'No se pudieron cargar los datos fiscales.');
        this.cargando.set(false);
      },
    });
  }

  /** Lee la emisión (una sola vez por negocio; `FeOperacion` la recibe ya cargada). */
  cargarEmision(idNegocio = this.idNegocio()): void {
    if (idNegocio === null) return;
    this.facturacion.getEmision(idNegocio).subscribe({
      next: (v) => {
        if (idNegocio !== this.idNegocio()) return;
        this.emision.set(v);
        this.emisionDe.set(idNegocio);
      },
      // Sin la emisión la pantalla sigue: solo no sabe aún si el facturador está encendido, y
      // `FeOperacion` la vuelve a pedir y enseña el error.
      error: () => {
        if (idNegocio !== this.idNegocio()) return;
        this.emision.set(null);
        this.emisionDe.set(idNegocio);
      },
    });
  }

  /** Actualiza un campo del formulario sin perder el resto. */
  set<K extends keyof FichaFiscal>(campo: K, valor: FichaFiscal[K]): void {
    this.form.update((f) => ({ ...f, [campo]: valor }));
  }

  /** Lee un valor del formulario para enlazarlo con `ngModel`. */
  get<K extends keyof FichaFiscal>(campo: K): FichaFiscal[K] | null {
    return (this.form()[campo] ?? null) as FichaFiscal[K] | null;
  }

  esTributoActivo(codigo: string): boolean {
    return (this.form().tributos ?? []).includes(codigo);
  }

  alternarTributo(codigo: string): void {
    const actuales = this.form().tributos ?? [];
    const nuevos = actuales.includes(codigo)
      ? actuales.filter((c) => c !== codigo)
      : [...actuales, codigo];
    this.set('tributos', nuevos);
  }

  /** Las responsabilidades del RUT se escriben separadas por coma: la lista real es larga. */
  responsabilidadesTexto(): string {
    return (this.form().responsabilidades_fiscales ?? []).join(', ');
  }

  fijarResponsabilidades(texto: string): void {
    const lista = texto
      .split(',')
      .map((t) => t.trim().toUpperCase())
      .filter((t) => t.length > 0);
    this.set('responsabilidades_fiscales', lista);
  }

  // ── Declaración (endpoint aparte, deja firma) ─────────────────

  declararRegistro(estadoRegistro: EstadoRegistro): void {
    this.enviarDeclaracion({ estado_registro: estadoRegistro });
  }

  declararObligacion(obligado: boolean): void {
    this.enviarDeclaracion({ obligado_a_facturar: obligado });
  }

  declararModo(modo: ModoFacturacion): void {
    this.enviarDeclaracion({ modo_facturacion: modo });
  }

  private enviarDeclaracion(declaracion: Declaracion): void {
    const id = this.idNegocio();
    if (!id) return;

    this.guardando.set(true);
    this.error.set(null);
    this.aviso.set(null);

    this.facturacion.declarar(id, declaracion).subscribe({
      next: ({ ficha, estado }) => {
        this.ficha.set(ficha);
        this.estado.set(estado);
        this.form.update((f) => ({ ...f, ...ficha }));
        this.guardando.set(false);
        this.cambiandoRegistro.set(false);
        this.aviso.set('Declaración guardada.');
      },
      error: (err) => {
        // El backend contesta con frases pensadas para una persona («un negocio que no está
        // registrado… no puede emitir»). Se enseñan tal cual en vez de traducirlas otra vez.
        this.error.set(err?.error?.message ?? 'No se pudo guardar la declaración.');
        this.guardando.set(false);
      },
    });
  }

  // ── Datos ─────────────────────────────────────────────────────

  guardar(alTerminar?: () => void): void {
    const id = this.idNegocio();
    if (!id) return;

    this.guardando.set(true);
    this.error.set(null);
    this.aviso.set(null);

    // Solo se manda lo que se puede escribir por este endpoint: la declaración va por el suyo.
    const f = this.form();
    const campos: Partial<FichaFiscal> = {
      tipo_persona: f.tipo_persona ?? null,
      tipo_documento: f.tipo_documento ?? null,
      numero_documento: f.numero_documento ?? null,
      dv: f.dv ?? null,
      razon_social: f.razon_social ?? null,
      nombre_comercial: f.nombre_comercial ?? null,
      primer_apellido: f.primer_apellido ?? null,
      segundo_apellido: f.segundo_apellido ?? null,
      primer_nombre: f.primer_nombre ?? null,
      otros_nombres: f.otros_nombres ?? null,
      responsabilidades_fiscales: f.responsabilidades_fiscales ?? null,
      tributos: f.tributos ?? null,
      regimen: f.regimen ?? null,
      tipo_contribuyente: f.tipo_contribuyente ?? null,
      actividad_ciiu: f.actividad_ciiu ?? null,
      matricula_mercantil: f.matricula_mercantil ?? null,
      direccion_fiscal: f.direccion_fiscal ?? null,
      municipio_dane: f.municipio_dane ?? null,
      departamento_dane: f.departamento_dane ?? null,
      codigo_postal: f.codigo_postal ?? null,
      correo_facturacion: f.correo_facturacion ?? null,
      telefono_facturacion: f.telefono_facturacion ?? null,
    };

    this.facturacion.guardar(id, campos).subscribe({
      next: ({ ficha, estado }) => {
        this.ficha.set(ficha);
        this.estado.set(estado);
        // Se relee del servidor: el DV pudo haberse calculado allá y el número, normalizado.
        this.form.set({ ...ficha });
        this.guardando.set(false);
        this.aviso.set('Datos guardados.');
        alTerminar?.();
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'No se pudieron guardar los datos.');
        this.guardando.set(false);
      },
    });
  }

  /** Para el `@for` de la plantilla. */
  trackNegocio = (_: number, n: Negocio) => n.id_negocio;
  trackTexto = (i: number, t: string) => `${i}-${t}`;
}
