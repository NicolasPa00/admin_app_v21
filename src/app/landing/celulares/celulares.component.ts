import {
  ChangeDetectionStrategy,
  WritableSignal,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { AssetService } from '../../core/services/asset.service';
import { SeoService } from '../../core/services/seo.service';
import { montarEntradas } from '../shared/entradas';
import { abrirPruebaSiLaPiden } from '../shared/abrir-prueba';
import {
  PRECIO_EMPRENDEDOR,
  PlanFe,
  TRAMOS_FE,
  calcularFe,
  eleccionFe,
  indiceTramoFe,
} from '../shared/facturacion';
import {
  Ciclo,
  ahorroAnual,
  equivalenteMensual,
  precioAnual,
  precioDelCiclo,
  sufijoCiclo,
} from '../shared/ciclo';
import { CicloSelectorComponent } from '../shared/ciclo-selector.component';
import { PreciosCondicionesComponent } from '../shared/precios-condiciones.component';
import { TemaSelectorComponent } from '../shared/tema-selector.component';
import { VitrinaCelularComponent } from './vitrina-celular.component';
import { AppsTiendasComponent } from './apps-tiendas.component';
import { PruebaGratisStore } from '../shared/prueba-gratis.store';
import { environment } from '../../../environments/environment';

/**
 * La página de EscalApp Tiendas: celulares, tecnología y videojuegos, repuestos de moto.
 *
 * Rediseño 2026-12-18 con la identidad «Índigo de pantalla» (opción 15 v3, decidida por el dueño):
 * índigo #1E1594 solo para acción, foco y lo elegido; negro OLED #02051B en los campos oscuros (la
 * pantalla apagada); luz #B4C0FF solo sobre lo oscuro; vidrio #F4F5FB de fondo. Tono serio de
 * software empresarial: nada de franjas decorativas ni fondos teñidos. Notas y capturas en
 * `entregables/maquetas/landing-catalogo/LEEME.md`.
 *
 * ## La idea
 *
 * Lo que distingue a esta tienda de cualquier otra es que cada equipo tiene un número propio, su
 * IMEI o serial. El recorrido sigue un día de la tienda por el sistema: un iPhone 15 de 128 GB
 * entra al inventario con su IMEI, alguien lo pregunta por WhatsApp de noche, se separa con un
 * abono y se vende con factura y garantía; en el taller, el celular de OTRO cliente (no el que se
 * vendió: el dueño no quiere sugerir que lo vendido vuelve) se recibe, se presupuesta y sale
 * reparado. El recorrido avanza solo (ver `avanzarSolo`). Las pantallas de
 * Inventario, WhatsApp y la página pública son capturas reales de una tienda de prueba («Nivel 99»);
 * el separado, la venta y la orden de servicio técnico van dibujados con el mismo aspecto de la app,
 * con datos de ejemplo. La conversación del héroe es una demostración escrita y lo dice.
 *
 * Lo que esta página NO hace: no promete asesoría legal, no lleva cifras de clientes (no hay
 * todavía una tienda con datos publicables) y no ofrece una app para descargar (la app móvil abre
 * solo el restaurante; ver `shared/descargas-apps.component.ts`).
 */

interface Regla {
  titulo: string;
  texto: string;
  /** Cómo se ve en la app, en una línea: la prueba de que el sistema lo hace. */
  muestra: string;
}

/** Un oficio que atiende el sistema, con lo que lo hace distinto. */
interface Oficio {
  clave: 'celulares' | 'tecnologia' | 'repuestos';
  nombre: string;
  frase: string;
  puntos: string[];
  /** La etiqueta de la pieza: con qué número se lleva cada cosa en ese oficio. */
  etiqueta: string;
  codigo: string;
  datos: string[];
}

/** Un paso del recorrido: qué pantalla se ve y qué se lee al lado. */
interface PasoEquipo {
  id: 'entra' | 'pregunta' | 'separa' | 'vende' | 'repara';
  etiqueta: string;
  titulo: string;
  frase: string;
  detalles: string[];
  /** Captura real (`tiendas/<imagen>-1280.webp` y `-640.webp`) o null si se dibuja en HTML. */
  imagen: string | null;
  alt: string;
  /** La barra del navegador de mentira encima de la pantalla. */
  ruta: string;
}

/**
 * Un plan, como se ve en su tarjeta. Lo completo vive en la tabla de `COMPARACION`.
 *
 * La tarjeta del asistente NO repite lo del Emprendedor: arranca con «Todo lo del Emprendedor,
 * más:» y enseña solo lo que la distingue.
 */
interface Plan {
  id: 'base' | 'asistente';
  nombre: string;
  /** Lo que cuesta al mes, en pesos. El año y lo que se ahorra salen de `shared/ciclo.ts`. */
  mensual: number;
  que: string;
  /** La línea que abre la lista, cuando la lista es «lo de antes, más esto». */
  antesDeLista?: string;
  /** Lo que se ve en la tarjeta. Seis, no más. */
  destacados: string[];
  /** La diferencia entre los dos, dicha con las mismas palabras en ambos. */
  sello: string;
}

/**
 * Una fila de la tabla que compara los dos planes. `true` es un visto, `false` una raya («no
 * incluido») y un texto se escribe tal cual (las cantidades: «15», «2»).
 */
interface FilaComparada {
  texto: string;
  base: boolean | string;
  asistente: boolean | string;
}

interface GrupoComparado {
  titulo: string;
  filas: FilaComparada[];
}

/** Una burbuja del chat. El único trozo de interfaz dibujado a mano, porque es lo que se anima. */
interface Burbuja {
  de: 'cliente' | 'asistente';
  texto: string;
  hora: string;
}

const OFICIOS: Oficio[] = [
  {
    clave: 'celulares',
    nombre: 'Celulares',
    frase: 'Equipos nuevos, usados y reacondicionados, con su servicio técnico.',
    puntos: ['Cada equipo con su IMEI', 'Usados por serial y en permuta', 'Garantía en cada venta'],
    etiqueta: 'IMEI',
    codigo: '350000000010138',
    datos: ['iPhone 15 128 GB Negro', 'Nuevo · garantía de 12 meses'],
  },
  {
    clave: 'tecnologia',
    nombre: 'Tecnología y videojuegos',
    frase: 'Consolas, juegos, controles y accesorios en el mismo inventario.',
    puntos: [
      'Consolas por serial',
      'Juegos y accesorios por cantidad',
      'Preventas de lanzamientos',
    ],
    etiqueta: 'Serial',
    codigo: 'E01-4471-2096',
    datos: ['Consola PS5 Slim 1 TB', 'Juegos y controles, por cantidad'],
  },
  {
    clave: 'repuestos',
    nombre: 'Repuestos de moto',
    frase: 'Miles de referencias, buscadas como las pide el cliente.',
    puntos: ['Búsqueda por moto y por referencia', 'Ubicación en la bodega', 'Carga desde Excel'],
    etiqueta: 'Referencia',
    codigo: '13101-KWW-640',
    datos: ['Pistón estándar · CB 110', 'Bodega A3, estante 2'],
  },
];

/**
 * El recorrido de un día en la tienda, en el orden en que pasa. Las capturas son del sistema real; los tres pasos
 * sin imagen se dibujan en la plantilla con el aspecto de la app y datos de ejemplo.
 */
/** Cuánto se queda cada paso del recorrido cuando avanza solo. */
const AVANCE_MS = 6500;

const PASOS_EQUIPO: PasoEquipo[] = [
  {
    id: 'entra',
    etiqueta: 'Inventario',
    titulo: 'Llega con su IMEI y su costo.',
    frase:
      'La compra al proveedor sube al inventario equipo por equipo. Sabes cuánto tienes invertido en el local sin sacar cuentas.',
    detalles: [
      'Cada unidad con su IMEI o serial, su condición y su estado',
      'Costo promedio y precio, lado a lado',
      'Lo buscas por modelo o escaneas el código',
    ],
    imagen: 'inventario-imei',
    alt: 'La pantalla de Inventario buscando «iPhone 15»: 25 equipos en el local, $57.920.000 invertidos al costo, y cuatro iPhone 15 de 128 GB, dos azules y dos negros, cada uno con su IMEI, condición, estado Disponible, costo y precio.',
    ruta: 'Inventario',
  },
  {
    id: 'pregunta',
    etiqueta: 'WhatsApp',
    titulo: 'Lo preguntan por WhatsApp a las 11 de la noche.',
    frase:
      'El asistente contesta con el precio del catálogo y dice cuándo lo revisaste. Si hace falta una persona, la conversación pasa a tu equipo.',
    detalles: [
      'Responde precio y disponibilidad de cada equipo',
      'Si el precio cambió, lo corriges ahí mismo',
      'Tomas la conversación y se la devuelves cuando termines',
    ],
    imagen: 'bandeja',
    alt: 'La conversación de Tatiana en la Bandeja de WhatsApp: pregunta por el iPhone 15 de 128 y el asistente propone la respuesta con el precio del catálogo, $3.190.000, y la oferta de apartarlo con un abono.',
    ruta: 'WhatsApp',
  },
  {
    id: 'separa',
    etiqueta: 'Separados',
    titulo: 'Lo separa con un abono.',
    frase:
      'El equipo queda apartado para ella y deja de estar disponible. Cada abono baja el saldo y el sistema te avisa antes de que venza.',
    detalles: [
      'El mismo IMEI no se vende dos veces',
      'Abonos con cualquier medio de pago',
      'Vencidos y cancelados, cada uno en su lista',
    ],
    imagen: null,
    alt: '',
    ruta: 'Separados',
  },
  {
    id: 'vende',
    etiqueta: 'Venta',
    titulo: 'Se vende con factura y garantía.',
    frase:
      'El cobro sale con el IMEI en la descripción y la garantía de 12 meses. El saldo lo paga por transferencia y la caja la ve entrar.',
    detalles: [
      'Factura electrónica cuando el cliente la pide',
      'Transferencias verificadas: nadie paga con un pantallazo',
      'Certificado de garantía impreso en la venta',
    ],
    imagen: null,
    alt: '',
    ruta: 'Ventas',
  },
  {
    id: 'repara',
    etiqueta: 'Servicio técnico',
    titulo: 'El taller, en el mismo sistema.',
    frase:
      'Julián trae su Galaxy A54 con la pantalla rota. Lo recibes con una constancia de cómo llegó, le mandas el presupuesto por WhatsApp y, cuando lo aprueba, sigue hasta quedar listo para entregar.',
    detalles: [
      'Constancia de recepción con el estado del equipo y sus fotos',
      'Diagnóstico y presupuesto en un solo paso',
      'El presupuesto va por WhatsApp y queda anotado si lo aprobó',
      'Cuatro etapas: recibido, en reparación, listo y entregado',
    ],
    imagen: null,
    alt: '',
    ruta: 'Servicio técnico',
  },
];

const REGLAS: Regla[] = [
  {
    titulo: 'Factura con IMEI',
    texto: 'El IMEI de cada equipo vendido queda en la factura y en el certificado de la venta.',
    muestra: 'iPhone 15 128 GB Negro · IMEI 350000000010138',
  },
  {
    titulo: 'Garantía legal',
    texto:
      'Defines la garantía de equipos nuevos y usados una vez; cada venta la calcula sola y la imprime en el certificado.',
    muestra: 'Garantía: 12 meses, hasta el 19 dic 2027',
  },
  {
    titulo: 'Retracto en ventas a distancia',
    texto:
      'Si vendes por WhatsApp o con envío, el sistema marca hasta cuándo el cliente puede retractarse (5 días hábiles).',
    muestra: 'Venta a distancia · retracto de 5 días hábiles',
  },
  {
    titulo: 'Aviso de tu autorización AVETM',
    texto:
      'Registras el número y la fecha de vencimiento de tu autorización del MinTIC y el panel te avisa con tiempo para renovarla.',
    muestra: 'Autorización AVETM · vence en 45 días',
  },
];

/**
 * La conversación del héroe.
 *
 * **No es de un cliente real.** Es una demostración escrita con lo que hace el asistente: contesta
 * el precio del catálogo y, cuando hace falta una persona (aquí, para recibir el abono), pasa la
 * conversación al equipo en vez de inventarse una respuesta.
 */
const CONVERSACION: Burbuja[] = [
  { de: 'cliente', texto: 'Hola, ¿tiene el iPhone 15 de 128?', hora: '11:42 p. m.' },
  {
    de: 'asistente',
    texto:
      'Sí, nos quedan 2 en negro: $3.190.000, nuevo y con garantía de 12 meses. ¿Quieres que te lo separe?',
    hora: '11:42 p. m.',
  },
  { de: 'cliente', texto: 'Sí, sepáremelo porfa', hora: '11:43 p. m.' },
  {
    de: 'asistente',
    texto: 'Listo. Mañana a las 9 te escribe Camila para recibir el abono y dejarlo a tu nombre.',
    hora: '11:43 p. m.',
  },
];

/** Cómo son los 30 días de prueba, en el cierre. */
const PASOS_PRUEBA: { cuando: string; que: string }[] = [
  { cuando: 'Hoy', que: 'Te registras con tu cédula y tu correo. Sin tarjeta.' },
  { cuando: 'En dos minutos', que: 'Tu tienda queda creada, con todo abierto.' },
  { cuando: 'Durante el mes', que: 'Cargas tu inventario y vendes con tu equipo de verdad.' },
  { cuando: 'El día 30', que: 'Eliges plan o lo dejas. No hay contrato.' },
];

const PLANES: Plan[] = [
  {
    id: 'base',
    nombre: 'Emprendedor',
    mensual: PRECIO_EMPRENDEDOR,
    que: 'El sistema completo para llevar tu tienda desde el primer día.',
    destacados: [
      '15 usuarios y 1 caja incluidos',
      'Inventario por IMEI o serial, con costo promedio',
      'Ventas y caja, con garantía en cada equipo',
      'Separados y preventas con abonos',
      'Servicio técnico con orden de recepción',
      'Página pública de tu tienda, con pedido a WhatsApp',
    ],
    sello: 'El WhatsApp lo sigues contestando tú.',
  },
  {
    id: 'asistente',
    nombre: 'Emprendedor con asistente',
    mensual: TRAMOS_FE[0].asistente,
    que: 'Un asistente que atiende tu WhatsApp por ti.',
    antesDeLista: 'Todo lo del Emprendedor, más:',
    destacados: [
      'Usuarios ilimitados y 2 cajas incluidas',
      'Contesta precio y disponibilidad a cualquier hora',
      'Te pasa el turno si hace falta una persona',
      'Aviso por WhatsApp de «equipo listo» en servicio técnico',
      '300 facturas electrónicas al mes incluidas',
    ],
    sello: 'El WhatsApp lo contesta el asistente, también de madrugada.',
  },
];

/**
 * La comparación completa, por temas. El asistente va primero porque es la diferencia; el resto
 * lo traen los dos y se lee de un vistazo bajando por la columna de vistos.
 */
const COMPARACION: GrupoComparado[] = [
  {
    titulo: 'El asistente en WhatsApp',
    filas: [
      {
        texto: 'Contesta al instante, a cualquier hora, también con el negocio cerrado',
        base: false,
        asistente: true,
      },
      { texto: 'Responde precio y disponibilidad de cada equipo', base: false, asistente: true },
      {
        texto: 'Avisa por WhatsApp cuando el equipo en servicio técnico está listo',
        base: false,
        asistente: true,
      },
      {
        texto: 'Si hace falta una persona, te pasa el turno en vez de inventarse una respuesta',
        base: false,
        asistente: true,
      },
      {
        texto: 'Ves y contestas todas las conversaciones desde el sistema',
        base: false,
        asistente: true,
      },
      {
        texto: 'Conectas el WhatsApp de tu negocio. Si no puedes, lo hacemos contigo',
        base: false,
        asistente: true,
      },
    ],
  },
  {
    titulo: 'Inventario y clientes',
    filas: [
      { texto: 'Inventario por IMEI y accesorios', base: true, asistente: true },
      {
        texto: 'Separados y preventas con abonos y alerta de vencimiento',
        base: true,
        asistente: true,
      },
      { texto: 'Servicio técnico con orden de recepción', base: true, asistente: true },
      { texto: 'Página pública de tu tienda con pedido a WhatsApp', base: true, asistente: true },
      { texto: 'Clientes con su historial', base: true, asistente: true },
    ],
  },
  {
    titulo: 'Caja y ventas',
    filas: [
      { texto: 'Ventas con garantía automática y factura con IMEI', base: true, asistente: true },
      { texto: 'Caja con varios medios de pago', base: true, asistente: true },
      { texto: 'Transferencias verificadas con el aviso del banco', base: true, asistente: true },
      {
        texto: 'Reportes de ventas, utilidad, inventario y servicio técnico',
        base: true,
        asistente: true,
      },
    ],
  },
  {
    titulo: 'Tu equipo',
    filas: [
      { texto: 'Usuarios incluidos', base: '15', asistente: 'Ilimitados' },
      { texto: 'Cajas incluidas', base: '1', asistente: '2' },
      { texto: 'Cada persona entra con su usuario y sus permisos', base: true, asistente: true },
      { texto: 'Funciona en celular, tablet y computador', base: true, asistente: true },
    ],
  },
];

/**
 * Los oficios que ofrece el registro de esta página: los del módulo de catálogo
 * (`admin_ws/migrations/catalogo_rubros.js`). El `nombre` es lo que viaja al backend; se validan contra la
 * base al registrarse. Las etiquetas son el respaldo para cuando la API no contesta (prerender).
 */
const OFICIOS_CELULARES: { nombre: string; label: string }[] = [
  { nombre: 'TIENDA DE CELULARES', label: 'Tienda de celulares' },
  { nombre: 'SERVICIO TECNICO CELULARES', label: 'Servicio técnico de celulares' },
  { nombre: 'TECNOLOGIA Y VIDEOJUEGOS', label: 'Tecnología y videojuegos' },
  { nombre: 'REPUESTOS DE MOTO', label: 'Repuestos de moto' },
];

/**
 * La historia de «Las transferencias se confirman solas», en el orden en que la cuenta la maqueta.
 * El paso i se marca cuando la maqueta llega a su estado i + 1 (ver `ESCENA_TRANSFER_MS`).
 */
const PASOS_TRANSFER: { titulo: string; texto: string }[] = [
  {
    titulo: 'Entra la transferencia',
    texto:
      'El cliente paga a tu cuenta por Nequi, Bre-B o transferencia, y, en cuanto el banco avisa, la transferencia aparece en el sistema.',
  },
  {
    titulo: 'Aparece en la caja',
    texto:
      'Al cobrar salen solo las del mismo valor que nadie ha tomado. Si hay dos iguales, le preguntas el nombre al cliente.',
  },
  {
    titulo: 'La eliges y queda cobrada',
    texto: 'Un toque y la venta queda pagada, con el aviso del banco detrás.',
  },
];

/**
 * Las dos escenas que se representan solas al verse: cuándo (ms desde que arrancan) pasa cada
 * estado. Estado 0 = el principio; el último = la escena completa.
 *
 * Transferencias: 1 llega el aviso · 2 aparece en la caja · 3 se elige · 4 cobrado.
 * Vitrina: 1 baja por la vitrina · 2 el Galaxy entra al pedido · 3 toca «Pedir por WhatsApp» ·
 * 4 se abre WhatsApp · 5 el mensaje sale escrito · 6 la tienda contesta.
 */
const ESCENA_TRANSFER_MS = [700, 2000, 3500, 4700];
const ESCENA_VITRINA_MS = [900, 3000, 4500, 5100, 5900, 7300];

/** Lo que dice el pie del celular de la vitrina en cada estado. */
const TEXTOS_VITRINA = [
  'El cliente entra a tu vitrina.',
  'Recorre lo que tienes, con precio.',
  'Agrega el Galaxy A56 a su pedido.',
  'Toca «Pedir por WhatsApp».',
  'El pedido te llega por WhatsApp…',
  '…ya escrito, con producto, condición y precio.',
  'Y le contestas en el mismo chat.',
];

type NombreEscena = 'transfer' | 'vitrina';

/** Los pasos de la escena del héroe. El último deja la tarjeta del pedido dentro del panel. */
const PASOS_ESCENA = CONVERSACION.length + 1;

@Component({
  selector: 'app-celulares',
  standalone: true,
  imports: [
    RouterLink,
    TemaSelectorComponent,
    CicloSelectorComponent,
    PreciosCondicionesComponent,
    VitrinaCelularComponent,
    AppsTiendasComponent,
  ],
  providers: [PruebaGratisStore],
  templateUrl: './celulares.component.html',
  styleUrls: ['./celulares.component.scss', './celulares-calculadora.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CelularesComponent {
  private readonly seo = inject(SeoService);
  private readonly assets = inject(AssetService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly documento = inject(DOCUMENT);

  /**
   * El propio elemento del componente, para buscar dentro los hitos del relevo.
   *
   * La app corre **sin zone.js** (`NoopNgZone`), así que una señal escrita desde el callback de un
   * `IntersectionObserver` programa la detección de cambios ella sola: no hace falta `zone.run`.
   */
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  protected readonly prueba = inject(PruebaGratisStore);

  /** El menú de la cabecera en un celular: ahí solo quedan a la vista «Entrar» y la prueba. */
  protected readonly menuAbierto = signal(false);

  protected readonly reglas = REGLAS;
  protected readonly oficios = OFICIOS;
  protected readonly pasosEquipo = PASOS_EQUIPO;
  protected readonly pasosPrueba = PASOS_PRUEBA;
  protected readonly conversacion = CONVERSACION;
  protected readonly pasosTransfer = PASOS_TRANSFER;

  // ── Las escenas que se representan solas (transferencias y vitrina) ──
  //
  // Del servidor salen en un estado COMPLETO (la de transferencias, cobrada; la vitrina, en su
  // captura), así que sin JavaScript no falta nada. En el navegador, con movimiento, vuelven al
  // principio y se representan UNA vez cuando la mitad entra en pantalla; si salen antes de
  // terminar, vuelven a empezar al regresar. Terminan quietas, con «Ver otra vez».

  /** Se enciende en el navegador si el sistema no pide quietud: muestra los «Ver otra vez». */
  protected readonly hayMovimiento = signal(false);
  protected readonly pasoTransfer = signal(ESCENA_TRANSFER_MS.length);
  protected readonly pasoVitrina = signal(0);
  protected readonly textoVitrina = computed(() => TEXTOS_VITRINA[this.pasoVitrina()]);
  private readonly escenas: Record<
    NombreEscena,
    {
      selector: string;
      tiempos: number[];
      paso: WritableSignal<number>;
      estado: 'espera' | 'corriendo' | 'hecha';
      timers: ReturnType<typeof setTimeout>[];
    }
  > = {
    transfer: {
      selector: '.cobrar',
      tiempos: ESCENA_TRANSFER_MS,
      paso: this.pasoTransfer,
      estado: 'hecha',
      timers: [],
    },
    vitrina: {
      selector: '.celular',
      tiempos: ESCENA_VITRINA_MS,
      paso: this.pasoVitrina,
      estado: 'hecha',
      timers: [],
    },
  };

  /** El paso del recorrido que se está viendo. Avanza solo hasta que el visitante elige uno. */
  protected readonly pasoActivo = signal(0);

  // ── El recorrido avanza solo ──
  //
  // Cada AVANCE_MS pasa al siguiente paso. La cuenta la lleva una animación CSS de la barrita bajo
  // la pestaña activa (`.paso__avance`): al terminar (`animationend`) se avanza, y pausar es
  // congelarla (`animation-play-state`), así que al reanudar sigue donde iba. Se detiene para
  // siempre si el visitante elige un paso o pulsa «Pausar». Nunca con movimiento reducido, y solo
  // después de pintar (en el prerender no existe).
  protected readonly avanceMs = AVANCE_MS;
  /** Se enciende en `afterNextRender`, si el sistema no pide quietud. */
  protected readonly avanceSolo = signal(false);
  /** El visitante tomó el control (eligió un paso o pulsó «Pausar»). */
  protected readonly avanceDetenido = signal(false);
  private readonly ratonEncima = signal(false);
  private readonly focoDentro = signal(false);
  private readonly tocado = signal(false);
  /** Menos de la mitad del panel en pantalla: no tiene sentido avanzar sin que nadie lo vea. */
  private readonly recorridoFuera = signal(true);
  private soltarToque: ReturnType<typeof setTimeout> | null = null;
  protected readonly avanzando = computed(() => this.avanceSolo() && !this.avanceDetenido());
  protected readonly avancePausado = computed(
    () => this.ratonEncima() || this.focoDentro() || this.tocado() || this.recorridoFuera(),
  );
  /** El botón flotante de WhatsApp se aparta mientras tapa una pantalla del producto (celular). */
  protected readonly flotanteOculto = signal(false);
  protected readonly paso = computed(() => PASOS_EQUIPO[this.pasoActivo()]);
  protected readonly planes = PLANES;

  protected readonly comparacion = COMPARACION;

  /** Para la barra legal del pie. */
  protected readonly anio = new Date().getFullYear();

  /**
   * El WhatsApp comercial, que es el propio asistente contestando: la demo y el contacto son la
   * misma cosa. El número vive en `environment`, en un solo sitio, nunca escrito aquí a mano.
   *
   * Llega sin el texto de «quiero adquirir» a propósito: quien baja hasta el pie sin haber pulsado
   * nada todavía no está comprando, y ponerle esa frase en la boca es la forma más rápida de que
   * cierre la ventana.
   */
  protected readonly whatsappContacto = `${environment.whatsappUrl}?text=${encodeURIComponent('Hola, quiero saber más de EscalApp para mi tienda')}`;

  // ── La escena del héroe ──

  /** Cuántos pasos de la escena se han representado ya. `PASOS_ESCENA` = escena completa. */
  protected readonly pasoEscena = signal(0);
  protected readonly escenaTerminada = computed(() => this.pasoEscena() >= PASOS_ESCENA);
  /** La tarjeta del pedido entra en el panel con la última respuesta. */
  protected readonly pedidoEnPanel = computed(() => this.pasoEscena() >= PASOS_ESCENA);
  /** Los puntos de «escribiendo» salen justo antes de cada respuesta del asistente. */
  protected readonly escribiendo = signal(false);

  private temporizadores: ReturnType<typeof setTimeout>[] = [];
  /** Lo que solo pasa una vez; el repaso del scroll lo consulta en cada paso. */
  private escenaLanzada = false;
  /** El chat de la portada llegó al final: ya no se reinicia al salir de pantalla. */
  private chatCompleto = false;

  // ── Precio ──

  /**
   * La facturación electrónica se cuenta aparte, en su ventana: la pide una minoría y son ocho
   * precios. Precios y cuentas en `shared/facturacion.ts`, los mismos en las tres landings.
   */
  protected readonly tramosFe = TRAMOS_FE;

  /**
   * Mensual o anual (2026-11-22). Una sola señal para toda la sección: el interruptor de las
   * tarjetas y el de la ventana de facturación la comparten, y los enlaces de «Adquirir» la llevan
   * en `?ciclo=`. Las cuentas, en `shared/ciclo.ts`.
   */
  protected readonly ciclo = signal<Ciclo>('mensual');

  /** «al mes» / «al año», detrás de cada cifra. */
  protected readonly sufijo = computed(() => sufijoCiclo(this.ciclo()));

  /** Un precio mensual escrito en el ciclo elegido: «$27.999» o «$279.990». */
  protected precio(mensual: number): string {
    return this.pesos(precioDelCiclo(mensual, this.ciclo()));
  }

  /** La línea de debajo del precio: en mensual invita al año; en anual, lo que equivale y ahorra. */
  protected lineaCiclo(mensual: number): string {
    return this.ciclo() === 'anual'
      ? `Equivale a ${this.pesos(equivalenteMensual(mensual))} al mes. Ahorras ${this.pesos(ahorroAnual(mensual))}.`
      : `O ${this.pesos(precioAnual(mensual))} al año, con 2 meses gratis.`;
  }

  /**
   * La elección en la ventana de facturación: un tramo y un plan. Arranca en el recomendado (con
   * asistente) y el tramo más pequeño; tocar un precio la cambia y la barra de abajo la resume.
   */
  protected readonly feTramo = signal(0);
  protected readonly fePlan = signal<PlanFe>('asistente');
  protected readonly feEleccion = computed(() => {
    const e = eleccionFe(this.feTramo(), this.fePlan(), (v) => this.numero(v));
    return { ...e, precio: this.pesos(precioDelCiclo(e.total, this.ciclo())) };
  });

  protected elegirFe(tramo: number, plan: PlanFe): void {
    this.feTramo.set(tramo);
    this.fePlan.set(plan);
    // La calculadora se pone en el tope del paquete elegido (Ilimitada, al final de la barra):
    // tabla, calculadora y pie dicen siempre el mismo plan.
    this.feDocsMes.set(TRAMOS_FE[tramo].tope ?? 10100);
  }

  /** Mover la calculadora también elige: el paquete que le alcanza a esos documentos. */
  protected moverDocsFe(docs: number): void {
    this.feDocsMes.set(docs);
    this.feTramo.set(indiceTramoFe(docs, this.fePlan()));
  }

  /** Lo que el dueño responde en la calculadora. */
  // Nace en el tope del paquete inicial (`feTramo` = 0, 300 documentos con asistente), para que la
  // calculadora y el pie digan lo mismo antes de tocar nada (veredicto del juez, 2026-12-20).
  protected readonly feDocsMes = signal(300);

  /** El paquete que le alcanza y el total, con el plan elegido en la tabla (con o sin asistente). */
  protected readonly feCalculo = computed(() => calcularFe(this.feDocsMes(), this.fePlan()));

  /** Para «¿Tienes dudas?» de la ventana de facturación: aquí sí llega con la pregunta escrita. */
  protected readonly whatsappFe = `${environment.whatsappUrl}?text=${encodeURIComponent('Hola, tengo dudas sobre la facturación electrónica de EscalApp para mi tienda')}`;

  /**
   * El pie de la ventana: mientras los paquetes no estén en `gener_plan` se contratan por WhatsApp,
   * y el mensaje lleva escrito el paquete elegido.
   */
  protected readonly whatsappFeElegido = computed(() => {
    const e = this.feEleccion();
    const texto = `Hola, quiero contratar ${e.resumen} (${e.precio} ${sufijoCiclo(this.ciclo())}) para mi tienda`;
    return `${environment.whatsappUrl}?text=${encodeURIComponent(texto)}`;
  });

  /**
   * La pestaña de esta página lleva el isotipo de EscalApp Tiendas (índigo sobre negro OLED), no la
   * marca Magma de la portada: es el mismo ícono de la app `catalogo_app`. Se cambia en el
   * constructor para que el prerender lo deje horneado en el HTML de `/celulares`, y al salir de
   * la página se devuelven los de Magma (la navegación entre landings no recarga el documento).
   */
  private ponerIconosTiendas(): void {
    const iconos: [string, string][] = [
      ['link[rel="icon"][type="image/svg+xml"]', 'images/marca/tiendas/favicon-tiendas.svg?v=1'],
      ['link[rel="icon"][sizes="32x32"]', 'images/marca/tiendas/favicon-tiendas-32.png?v=1'],
      ['link[rel="apple-touch-icon"]', 'images/marca/tiendas/apple-touch-icon-tiendas-180.png?v=1'],
    ];
    const antes: [Element, string][] = [];
    for (const [selector, href] of iconos) {
      const enlace = this.documento.head?.querySelector(selector);
      if (!enlace) continue;
      antes.push([enlace, enlace.getAttribute('href') ?? '']);
      enlace.setAttribute('href', href);
    }
    this.destroyRef.onDestroy(() => {
      for (const [enlace, href] of antes) enlace.setAttribute('href', href);
    });
  }

  constructor() {
    // En el constructor y no en `afterNextRender`: la ruta es `Prerender`, así que esto corre
    // durante el build y las etiquetas quedan horneadas en el HTML. Los rastreadores de WhatsApp
    // y Facebook no ejecutan JavaScript — una etiqueta puesta solo en el navegador no la lee nadie.
    this.seo.aplicar({
      titulo: 'EscalApp Tiendas — sistema para tiendas de celulares, tecnología y repuestos',
      descripcion:
        'Inventario por IMEI o serial con costo promedio, ventas y caja, separados, servicio técnico, factura electrónica y un asistente de WhatsApp para tiendas de celulares, tecnología y repuestos en Colombia.',
      ruta: '/celulares',
    });
    this.ponerIconosTiendas();
    // Mismo bloque que `/restaurantes`, y por las mismas razones: ver el comentario de allí.
    this.seo.datosEstructurados('celulares', {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'EscalApp Tiendas',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: this.seo.urlAbsoluta('/celulares'),
      inLanguage: 'es-CO',
      image: this.seo.urlAbsoluta('/images/og-escalapp-magma.png'),
      description:
        'Sistema para tiendas de celulares, tecnología y repuestos: inventario por IMEI, ventas con factura electrónica, garantías, separados, servicio técnico y asistente de WhatsApp.',
      // Una oferta por plan y ciclo: el mensual y el anual (10 mensualidades), con su duración.
      offers: PLANES.flatMap((p) =>
        (['mensual', 'anual'] as const).map((c) => ({
          '@type': 'Offer',
          name: `${p.nombre}, pago ${c}`,
          price: String(precioDelCiclo(p.mensual, c)),
          priceCurrency: 'COP',
          availability: 'https://schema.org/InStock',
          url: this.seo.urlAbsoluta('/adquirir'),
          priceSpecification: {
            '@type': 'UnitPriceSpecification',
            price: String(precioDelCiclo(p.mensual, c)),
            priceCurrency: 'COP',
            billingDuration: c === 'anual' ? 'P1Y' : 'P1M',
          },
        })),
      ),
      publisher: { '@id': `${this.seo.urlAbsoluta('/')}#organizacion` },
    });

    this.cargarFuenteTitulos();
    this.prueba.oficios.set(OFICIOS_CELULARES);

    afterNextRender(() => {
      montarEntradas(this.destroyRef);
      this.prueba.cargarOficios(OFICIOS_CELULARES.map((o) => o.nombre));
      if (!this.sinMovimiento) {
        this.avanceSolo.set(true);
        this.armarEscenas();
      }
      this.montarObservadores();
      this.montarFlotante();
      abrirPruebaSiLaPiden(this.route, () => this.abrirPrueba());
    });

    this.destroyRef.onDestroy(() => {
      this.limpiarTemporizadores();
      if (this.soltarToque) clearTimeout(this.soltarToque);
      for (const e of Object.values(this.escenas)) e.timers.forEach(clearTimeout);
    });
  }

  /** Los recursos de la marca (logo, pulpo, logotipo), por el servicio como el resto de imágenes. */
  protected marca(archivo: string): string {
    return this.assets.getAssetPath(`marca/${archivo}`);
  }

  /** Las piezas de EscalApp Tiendas (firma, capturas, pulpo índigo): `public/images/tiendas/`. */
  protected tienda(archivo: string): string {
    return this.assets.getAssetPath(`tiendas/${archivo}`);
  }

  /**
   * Onest, la letra de los títulos de EscalApp Tiendas. La consola no la carga en `index.html`
   * (las otras landings no la usan), así que la pide esta página. Se añade en el constructor para que
   * quede también en el HTML prerenderizado; sin ella, los títulos caen en Inter sin romper nada.
   */
  private cargarFuenteTitulos(): void {
    const id = 'fuente-onest';
    if (this.documento.getElementById(id)) return;
    const enlace = this.documento.createElement('link');
    enlace.id = id;
    enlace.rel = 'stylesheet';
    // Sin bloquear el primer pintado: se pide como hoja de impresión y pasa a «all» al llegar
    // (el mismo truco que usa el build con `styles-*.css`). El atributo viaja en el prerender.
    enlace.media = 'print';
    enlace.setAttribute('onload', "this.media='all'");
    enlace.href = 'https://fonts.googleapis.com/css2?family=Onest:wght@600;700;800&display=swap';
    this.documento.head.appendChild(enlace);
  }

  /** Elige un paso del recorrido. Desde ese momento el recorrido ya no avanza solo. */
  protected elegirPaso(i: number): void {
    this.avanceDetenido.set(true);
    this.pasoActivo.set(i);
    this.mostrarPestana(i);
  }

  /**
   * La barrita de la pestaña activa terminó: siguiente paso. Solo se oye a la del paso activo, por
   * si una animación vieja termina tarde.
   */
  protected avanzarSolo(i: number): void {
    if (!this.avanzando() || i !== this.pasoActivo()) return;
    // Si el visitante pidió quietud con la página abierta, la barra dura 0,01 ms (regla global de
    // quietud) y daría vueltas sin fin: se apaga.
    if (this.sinMovimiento) {
      this.avanceSolo.set(false);
      return;
    }
    const siguiente = (i + 1) % PASOS_EQUIPO.length;
    this.pasoActivo.set(siguiente);
    // Solo en horizontal, dentro de la fila: `scrollIntoView` podría mover la página entera.
    const fila = this.buscar('.pasos');
    const pestana = this.buscar(`#paso-${PASOS_EQUIPO[siguiente].id}`);
    if (fila && pestana && fila.scrollWidth > fila.clientWidth) {
      fila.scrollTo({ left: Math.max(0, pestana.offsetLeft - 16), behavior: 'smooth' });
    }
  }

  /** «Pausar» / «Seguir»: el control explícito que pide la accesibilidad para lo que se mueve solo. */
  protected alternarAvance(): void {
    this.avanceDetenido.update((d) => !d);
  }

  /** Ratón encima: pausa. Solo el ratón; en táctil `pointerenter` llega y nunca su salida. */
  protected punteroEncima(evento: PointerEvent, dentro: boolean): void {
    if (evento.pointerType === 'mouse') this.ratonEncima.set(dentro);
  }

  /** El foco dentro del recorrido (teclado, lector de pantalla): pausa mientras siga ahí. */
  protected focoEnRecorrido(evento: FocusEvent, dentro: boolean): void {
    if (dentro) {
      this.focoDentro.set(true);
      return;
    }
    const destino = evento.relatedTarget as Node | null;
    const recorrido = evento.currentTarget as HTMLElement;
    if (!destino || !recorrido.contains(destino)) this.focoDentro.set(false);
  }

  /** Un toque en el celular pausa; sigue unos segundos después de soltar. */
  protected toqueEnRecorrido(evento: PointerEvent, soltando: boolean): void {
    if (evento.pointerType === 'mouse') return;
    if (this.soltarToque) clearTimeout(this.soltarToque);
    this.soltarToque = null;
    if (!soltando) {
      this.tocado.set(true);
      return;
    }
    this.soltarToque = setTimeout(() => this.tocado.set(false), 4000);
  }

  /** A 390 px las pestañas se deslizan: la elegida se trae a la vista. */
  private mostrarPestana(i: number): void {
    this.buscar(`#paso-${PASOS_EQUIPO[i].id}`)?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: this.sinMovimiento ? 'auto' : 'smooth',
    });
  }

  /**
   * En el celular el botón flotante de WhatsApp tapaba la tarjeta «Separado» del escenario y la
   * última línea de cada paso. Mientras esas pantallas pasan por su esquina, se aparta.
   */
  private montarFlotante(): void {
    let pendiente = false;
    const revisar = () => {
      pendiente = false;
      if (window.innerWidth >= 768) {
        this.flotanteOculto.set(false);
        return;
      }
      const alto = window.innerHeight;
      const zonaArriba = alto - 96;
      const tapa = ['.escena', '.recorrido__panel', '.cobrar', '.celular'].some((sel) => {
        const caja = this.buscar(sel)?.getBoundingClientRect();
        return !!caja && caja.top < alto && caja.bottom > zonaArriba;
      });
      this.flotanteOculto.set(tapa);
    };
    const planificar = () => {
      if (pendiente) return;
      pendiente = true;
      requestAnimationFrame(revisar);
    };
    revisar();
    window.addEventListener('scroll', planificar, { passive: true });
    window.addEventListener('resize', planificar, { passive: true });
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('scroll', planificar);
      window.removeEventListener('resize', planificar);
    });
  }

  /**
   * Flechas, Inicio y Fin dentro de la fila de pasos, como en cualquier grupo de pestañas: el foco
   * se mueve y el paso cambia con él (activación automática; no hay nada que cargar).
   */
  protected teclaPasos(evento: KeyboardEvent): void {
    const total = PASOS_EQUIPO.length;
    const actual = this.pasoActivo();
    const destino =
      evento.key === 'ArrowRight'
        ? (actual + 1) % total
        : evento.key === 'ArrowLeft'
          ? (actual - 1 + total) % total
          : evento.key === 'Home'
            ? 0
            : evento.key === 'End'
              ? total - 1
              : -1;
    if (destino < 0) return;
    evento.preventDefault();
    this.avanceDetenido.set(true);
    this.pasoActivo.set(destino);
    this.buscar(`#paso-${PASOS_EQUIPO[destino].id}`)?.focus();
    this.mostrarPestana(destino);
  }

  /** Sin oficio por defecto: la página habla de tres, así que el visitante elige el suyo. */
  protected abrirPrueba(): void {
    this.prueba.abrir();
  }

  /**
   * Abre una ventana de la sección de precios. Mientras está abierta la página de atrás no se
   * desplaza; el hueco de la barra de scroll se rellena para que nada salte de sitio.
   */
  protected abrirVentana(ventana: HTMLDialogElement): void {
    const raiz = document.documentElement;
    const barra = window.innerWidth - raiz.clientWidth;
    raiz.style.overflow = 'hidden';
    raiz.style.paddingRight = barra > 0 ? `${barra}px` : '';
    ventana.addEventListener(
      'close',
      () => {
        raiz.style.overflow = '';
        raiz.style.paddingRight = '';
      },
      { once: true },
    );
    ventana.showModal();
  }

  /** Un clic en el fondo oscuro (el propio `<dialog>`, fuera de su contenido) la cierra. */
  protected cerrarSiFondo(evento: MouseEvent, ventana: HTMLDialogElement): void {
    if (evento.target === ventana) ventana.close();
  }

  /**
   * Lleva al principio de la sección, no a su centro.
   *
   * Con `block: 'center'` los enlaces del pie dejaban «Precio» y «Qué hace» a media sección, con
   * el titular ya fuera de pantalla. El hueco que deja la cabecera pegada lo pone el
   * `scroll-margin-top` de cada destino, no este método.
   */
  protected irA(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ── Movimiento ──

  /**
   * Un solo vigía del scroll para las tres cosas que se mueven.
   *
   * **Por qué no `IntersectionObserver`.** Era lo natural y costó dos sesiones descubrir que aquí
   * no sirve: esta ruta se sirve con SSR + hidratación, y un observador montado en
   * `afterNextRender` se engancha a los nodos que pintó el servidor justo antes de que la
   * hidratación los sustituya por los suyos. A partir de ahí vigila nodos huérfanos. El síntoma es
   * desconcertante —dispara **una sola vez** al engancharse y nunca más, con los elementos en su
   * sitio, sin un solo error en consola— y aguanta cualquier intento de arreglarlo esperando
   * (`setTimeout`, `whenStable()`), porque el problema no es cuándo se monta sino a qué se agarra.
   *
   * Un oyente de `scroll` que vuelve a consultar el DOM en cada repaso no puede caer en eso. Son
   * cinco `getBoundingClientRect()` por fotograma, acotados por `requestAnimationFrame`: para una
   * página de marketing, gratis.
   */
  private montarObservadores(): void {
    if (this.sinMovimiento) {
      // Nada se mueve: todo aparece ya en su estado final, sin perder una sola palabra.
      this.pasoEscena.set(PASOS_ESCENA);
      return;
    }

    let pendiente = false;
    const revisar = () => {
      pendiente = false;
      try {
        this.repasarEscena();
        this.repasarRecorrido();
        this.repasarEscenas();
      } catch (err) {
        console.error('[celulares] fallo al repasar el scroll', err);
      }
    };
    const planificar = () => {
      if (pendiente) return;
      pendiente = true;
      requestAnimationFrame(revisar);
    };

    revisar();
    window.addEventListener('scroll', planificar, { passive: true });
    window.addEventListener('resize', planificar, { passive: true });
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('scroll', planificar);
      window.removeEventListener('resize', planificar);
    });
  }

  /** ¿Se ve el panel del recorrido? Si no, su avance espera. */
  private repasarRecorrido(): void {
    const caja = this.buscar('.recorrido__panel')?.getBoundingClientRect();
    if (!caja) return;
    const alto = window.innerHeight;
    const visible = Math.min(caja.bottom, alto) - Math.max(caja.top, 0);
    this.recorridoFuera.set(!(visible > 0 && visible / Math.min(caja.height, alto) >= 0.5));
  }

  /**
   * La escena se representa sola cuando el escenario entra en pantalla. Si sale a medio camino se
   * detiene y vuelve al principio (como transferencias y vitrina): fuera de la vista no corre nada.
   */
  private repasarEscena(): void {
    if (this.chatCompleto) return;
    const fraccion = this.fraccionVisible('.escenario');
    if (this.escenaLanzada) {
      if (fraccion < 0.1) {
        this.limpiarTemporizadores();
        this.escribiendo.set(false);
        this.pasoEscena.set(0);
        this.escenaLanzada = false;
      }
      return;
    }
    if (fraccion >= 0.35) {
      this.escenaLanzada = true;
      this.reproducirEscena();
    }
  }

  /**
   * Un elemento del propio componente.
   *
   * Los tres observadores buscan por aquí y no con `viewChild`/`viewChildren`: las consultas de
   * señales llegaban sin resolver a `afterNextRender` y los observadores se quedaban sin enganchar
   * —el relevo clavado en la primera parada y las cifras en cero—, sin dar ningún error. Una
   * consulta al DOM del propio `ElementRef` no depende de cuándo se resuelve la consulta.
   */
  private buscar(selector: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(selector);
  }

  /**
   * ¿Hay que quedarse quieto? Se consulta en cada arranque y no una vez: alguien puede cambiar la
   * preferencia del sistema con la página abierta.
   */
  private get sinMovimiento(): boolean {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  /** Con movimiento: las escenas vuelven al principio y esperan a verse. */
  private armarEscenas(): void {
    this.hayMovimiento.set(true);
    for (const e of Object.values(this.escenas)) {
      e.paso.set(0);
      e.estado = 'espera';
    }
  }

  /** Cuánto de un elemento se ve (0 a 1, sobre su alto o el de la ventana si es más alto). */
  private fraccionVisible(selector: string): number {
    const caja = this.buscar(selector)?.getBoundingClientRect();
    if (!caja || caja.height === 0) return 0;
    const alto = window.innerHeight;
    const visible = Math.min(caja.bottom, alto) - Math.max(caja.top, 0);
    return Math.max(0, visible) / Math.min(caja.height, alto);
  }

  /** Arranca las escenas que entran en pantalla; reinicia las que salen sin terminar. */
  private repasarEscenas(): void {
    if (!this.hayMovimiento()) return;
    for (const nombre of Object.keys(this.escenas) as NombreEscena[]) {
      const e = this.escenas[nombre];
      const fraccion = this.fraccionVisible(e.selector);
      if (e.estado === 'espera' && fraccion >= 0.5) {
        this.correrEscena(nombre);
      } else if (e.estado === 'corriendo' && fraccion < 0.1) {
        e.timers.forEach(clearTimeout);
        e.timers = [];
        e.paso.set(0);
        e.estado = 'espera';
      }
    }
  }

  private correrEscena(nombre: NombreEscena): void {
    const e = this.escenas[nombre];
    e.timers.forEach(clearTimeout);
    e.paso.set(0);
    e.estado = 'corriendo';
    e.timers = e.tiempos.map((ms, i) =>
      setTimeout(() => {
        e.paso.set(i + 1);
        if (i === e.tiempos.length - 1) e.estado = 'hecha';
      }, ms),
    );
  }

  /** «Ver otra vez» de una escena: desde el principio, ya. */
  protected volverAVerEscena(nombre: NombreEscena): void {
    if (this.sinMovimiento) return;
    this.correrEscena(nombre);
  }

  /** Vuelve a representarla desde el principio. Es la única forma de verla dos veces. */
  protected volverAVer(): void {
    this.limpiarTemporizadores();
    this.chatCompleto = false;
    this.escenaLanzada = true;
    this.pasoEscena.set(0);
    this.escribiendo.set(false);
    if (this.sinMovimiento) {
      this.pasoEscena.set(PASOS_ESCENA);
      return;
    }
    this.reproducirEscena();
  }

  /**
   * El guion: cada burbuja del cliente aparece sola; cada respuesta del asistente va precedida de
   * los puntos de «escribiendo», porque sin esa pausa parece que el sistema ya sabía la respuesta.
   */
  private reproducirEscena(): void {
    let t = 450;
    CONVERSACION.forEach((burbuja, i) => {
      if (burbuja.de === 'asistente') {
        this.enEl(t, () => this.escribiendo.set(true));
        t += 900;
        this.enEl(t, () => {
          this.escribiendo.set(false);
          this.pasoEscena.set(i + 1);
        });
      } else {
        this.enEl(t, () => this.pasoEscena.set(i + 1));
      }
      t += 1100;
    });
    // La tarjeta entra en el panel al final: es la consecuencia de la conversación, no un paso más.
    this.enEl(t, () => {
      this.pasoEscena.set(PASOS_ESCENA);
      this.chatCompleto = true;
    });
  }

  private enEl(ms: number, accion: () => void): void {
    this.temporizadores.push(setTimeout(accion, ms));
  }

  private limpiarTemporizadores(): void {
    this.temporizadores.forEach(clearTimeout);
    this.temporizadores = [];
  }

  /** «6000» → «6.000». */
  protected numero(valor: number): string {
    return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(valor);
  }

  /** «12700» → «$12.700». */
  protected pesos(valor: number): string {
    return `$${this.numero(valor)}`;
  }
}
