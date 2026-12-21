import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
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
import { TemaSelectorComponent } from '../shared/tema-selector.component';
import { PruebaGratisStore } from '../shared/prueba-gratis.store';
import { CuentaMetaComponent } from './cuenta-meta.component';
import { LetraPequenaComponent } from './letra-pequena.component';
import { Burbuja, ChatPortadaComponent } from './chat-portada.component';
import { CifraReal, CifrasRealesComponent } from './cifras-reales.component';
import { DescargasAppsComponent } from '../shared/descargas-apps.component';
import { environment } from '../../../environments/environment';

/**
 * La página del motor de restaurante — v4 (2026-12-09).
 *
 * Dirección y respuesta a cada comentario del dueño en
 * `entregables/maquetas/landing-restaurante-vino/v4/final/LEEME.md`.
 *
 * ## La idea
 *
 * UN pedido cuenta la página: Esteban escribe por WhatsApp a las 7:17 p. m. pidiendo un domicilio
 * a Las Cuadras, avisa que es alérgico al maní y el asistente le arma 1 doble y 1 clásica por
 * $54.000. Ese pedido es la tarjeta #0030 que se ve en Despacho, la comanda que se ve en Cocina,
 * el aviso de «listo» y una línea más en la caja y en los reportes. Las pantallas son REALES del
 * sistema (capturadas con el reloj del navegador fijo a las 7:31 p. m.); la conversación es una
 * demostración escrita y lo dice.
 *
 * El color trabaja en campos —lino, vino, orujo y sus mezclas con `color-mix`— y la uchuva es una
 * luz pequeña sobre lo oscuro. Escala mesurada: nada de titulares ni cifras gigantes (v2 rechazada).
 *
 * ## Lo que se mueve, y por qué
 *
 * 1. **La escena de la portada** (una vez, al entrar): el chat se escribe solo y, al terminar, el
 *    pedido cruza como tarjeta hacia Despacho y su tarjeta #0030 se marca.
 * 2. **El recorrido del pedido**: cinco pasos que avanzan solos mientras están a la vista. A mitad
 *    de cada paso la cámara se acerca UNA vez al detalle que importa, con un recuadro vino y una
 *    nota. Se pausa con el botón, al pasar el ratón o al enfocarlo, y **se detiene del todo** en
 *    cuanto el visitante elige un paso: desde ahí manda él. Con movimiento reducido no avanza ni
 *    se acerca: el recuadro y la nota se ven sobre la pantalla entera.
 * 3. **Las cifras** se cuentan una vez al entrar.
 *
 * Nada usa `IntersectionObserver`: con SSR + hidratación se engancha a nodos huérfanos (ver
 * `montarObservadores`).
 */

/** Un paso del recorrido: una captura del producto, la frase llana y el detalle que se acerca. */
interface Paso {
  id: string;
  /** La etiqueta del botón del paso. */
  etiqueta: string;
  titulo: string;
  frase: string;
  /** Tres cosas concretas que se ven en esa misma captura. */
  detalles: string[];
  /** Lo que lee quien no ve la imagen. Describe la pantalla, no la repite. */
  alt: string;
  /** El archivo de la captura (`<imagen>-1280.webp`, `-640.webp` y `-movil.webp`). */
  imagen: string;
  /** El detalle al que se acerca la cámara: su centro (en % de la captura) y cuánto. */
  zoom: { x: number; y: number; s: number };
  /** El recuadro vino sobre el detalle, en % de la captura. */
  foco: { l: number; t: number; w: number; h: number };
  /** La nota corta que acompaña al acercamiento. */
  nota: string;
  /** La nota va a la derecha cuando el detalle acercado ocupa la izquierda (no lo tapa). */
  notaDerecha?: boolean;
  /** La cámara ya abre sobre el detalle (sin partir de la pantalla entera): la portada acaba de mostrar esa pantalla. */
  abreCerca?: boolean;
}

/** Lo que pasa en el salón y lo que el cliente lleva en la mano. */
interface Punto {
  titulo: string;
  frase: string;
}

/** Un paso del cierre: lo que pasa el día que te registras y los que siguen. */
interface PasoPrueba {
  cuando: string;
  que: string;
}

/**
 * Un plan, como se ve en su tarjeta. Lo completo vive en la tabla de `COMPARACION`.
 */
interface Plan {
  id: 'base' | 'asistente';
  nombre: string;
  mensual: number;
  que: string;
  antesDeLista?: string;
  destacados: string[];
  sello: string;
}

interface FilaComparada {
  texto: string;
  base: boolean | string;
  asistente: boolean | string;
}

interface GrupoComparado {
  titulo: string;
  filas: FilaComparada[];
}

/**
 * El recorrido del pedido de Esteban (#0030). Capturas del sistema rediseñado en
 * `images/restaurante-vino/`, tomadas con el reloj fijo a las 7:31 p. m. del 8-dic para que los
 * tiempos se lean normales. Las coordenadas de `zoom` y `foco` son de la captura de 1280×800.
 */
const PASOS: Paso[] = [
  {
    id: 'despacho',
    etiqueta: 'Despacho',
    titulo: 'El pedido entra solo a Despacho',
    frase:
      'Nadie lo copia del chat. La tarjeta #0030 llega con los platos, la dirección, el barrio y la alergia que dijo Esteban, marcada como de WhatsApp.',
    detalles: [
      'Para llevar, domicilio y WhatsApp, separados',
      'El tiempo que lleva cada pedido',
      'Se cobra y se imprime sin salir de aquí',
    ],
    alt: 'Pantalla de Despacho con siete pedidos. El primero, #0030, es un domicilio de WhatsApp a la Cra 27 # 18-45, barrio Las Cuadras, de Esteban Villota, con la nota «Tocar el timbre dos veces · Alergia al maní» y un total de $54.000.',
    imagen: 'despacho',
    zoom: { x: 45.8, y: 56.25, s: 1.6 },
    foco: { l: 20.6, t: 30.6, w: 24.9, h: 50.3 },
    nota: 'La alergia viaja con el pedido. Nadie la tiene que recordar.',
    notaDerecha: true,
    abreCerca: true,
  },
  {
    id: 'cocina',
    etiqueta: 'Cocina',
    titulo: 'La comanda sale con su nota',
    frase:
      'Cada plato va a su cocina, en un tablero que se lee desde lejos. La nota del maní va en rojo, encima de los platos, y el tiempo corre a la vista.',
    detalles: [
      'Pendiente, en preparación y listo',
      'Lo que hay por preparar, sumado arriba',
      'Pantalla completa para la cocina',
    ],
    alt: 'Tablero oscuro de cocina en tres columnas. En «En preparación», el pedido #0030 a domicilio lleva 12 minutos, con la nota «Alergia al maní: nada con salsa de maní» y sus dos hamburguesas.',
    imagen: 'cocina',
    zoom: { x: 46.7, y: 45.4, s: 1.95 },
    foco: { l: 47.6, t: 30.1, w: 22.9, h: 41.4 },
    nota: '12 minutos en preparación, con la alergia encima de los platos.',
  },
  {
    id: 'aviso',
    etiqueta: 'Aviso',
    titulo: 'Esteban se entera sin que lo llames',
    frase:
      'Cuando el pedido está listo, un botón le avisa por WhatsApp, en el mismo chat donde pidió. Todas las conversaciones quedan en tu bandeja y contestas tú cuando quieras.',
    detalles: [
      'Aviso de pedido listo por WhatsApp',
      'Si tomas una conversación, el asistente se aparta',
      'Con el número oficial de tu negocio',
    ],
    alt: 'Bandeja de WhatsApp dentro del sistema, a las 7:41 p. m.: la conversación de Esteban Villota abierta, con su pedido y, al final, el aviso «tu pedido #0030 está listo y ya sale para la Cra 27 # 18-45».',
    imagen: 'whatsapp',
    zoom: { x: 76, y: 60, s: 1.45 },
    foco: { l: 59.9, t: 63.6, w: 37.8, h: 10.6 },
    nota: 'El aviso llega al mismo chat donde pidió, 22 minutos después.',
  },
  {
    id: 'caja',
    etiqueta: 'Caja',
    titulo: 'El turno cuadra',
    frase:
      'Los $54.000 entran a la caja con la forma de pago que acordó el asistente. Al cerrar, el sistema te dice cuánto debería haber en el cajón.',
    detalles: [
      'Base, ingresos y egresos del turno',
      'Desglose por cada forma de pago',
      'Cobro con la orden de pago en papel',
    ],
    alt: 'Pantalla de Caja: base de apertura de $200.000, ingresos de $516.800, egresos en cero y $716.800 que debería haber en caja, con el desglose de efectivo y transferencia.',
    imagen: 'caja',
    zoom: { x: 59.05, y: 56.9, s: 1.27 },
    foco: { l: 78.2, t: 50.2, w: 19.5, h: 18 },
    nota: 'Lo que debería haber en el cajón, sumando todas las formas de pago.',
  },
  {
    id: 'reportes',
    etiqueta: 'Reportes',
    titulo: 'Y a fin de mes, el pedido es un dato',
    frase:
      'Qué se vendió, cuándo, en mesa, para llevar o a domicilio, y cuánto dejó cada plato. Comparado con el mes anterior y listo para Excel o PDF.',
    detalles: [
      'Ventas por día, producto y persona',
      'Costo y ganancia de cada plato',
      'Comparado con el periodo anterior',
    ],
    alt: 'Pantalla de reportes: ventas totales, órdenes cobradas y ticket promedio de 30 días, la curva de ventas por día y la distribución entre mesa, para llevar y domicilio.',
    imagen: 'reportes',
    zoom: { x: 59.05, y: 60.6, s: 1.27 },
    foco: { l: 20.6, t: 64.6, w: 44.4, h: 35.4 },
    nota: 'Las ventas cobradas de cada día del mes.',
    notaDerecha: true,
  },
];

/** Cuánto se queda cada paso antes de pasar solo al siguiente. */
const MS_POR_PASO = 6500;

/** El salón y lo que el cliente lleva en la mano: se dicen, no se dibujan. */
const PUNTOS: Punto[] = [
  {
    titulo: 'La carta, en el celular del cliente',
    frase:
      'Un QR en cada mesa abre tu carta en tu propia dirección. La cargas a mano o con IA, desde un PDF o fotos.',
  },
  {
    titulo: 'Factura electrónica cuando te la pidan',
    frase:
      'En cada cobro eliges si va con factura ante la DIAN. Le llega por correo al cliente, con tu marca.',
  },
  {
    titulo: 'El inventario se descuenta solo',
    frase:
      'Cada plato resta sus ingredientes al venderse, y ves el costo y lo que deja. Si no lo usas, se apaga.',
  },
];

/**
 * Las cifras publicables. Producción, un restaurante (Zona Burger), 9-nov → 8-dic-2026, 30 días.
 * Definiciones de `admin_ws/app_core/asistente/resumenNegocio.js`, con la de personas corregida
 * (teléfonos distintos del mes, no solo conversaciones nuevas). Van las cuatro al mismo tamaño,
 * incluida la que dice que el asistente no pudo. El dinero NO se publica sin permiso del dueño.
 */
const CIFRAS: CifraReal[] = [
  {
    valor: 615,
    titulo: 'personas le escribieron',
    definicion: 'Teléfonos distintos que escribieron al asistente en el mes.',
  },
  {
    valor: 768,
    titulo: 'pedidos tomados por el asistente',
    definicion: 'Armados de principio a fin y dejados en Despacho, como el de Esteban.',
  },
  {
    valor: 340,
    titulo: 'mensajes con el local cerrado',
    definicion: 'De 96 personas que escribieron fuera del horario. Todas recibieron respuesta.',
  },
  {
    valor: 146,
    titulo: 'conversaciones pasaron a una persona',
    definicion: 'El asistente se apartó y avisó al equipo en vez de inventarse una respuesta.',
  },
];

/** De todas las conversaciones del mes, las que el asistente resolvió sin nadie. */
const RESUELTO_SOLO = 76;

/**
 * La conversación del pedido #0030.
 *
 * **No es de un cliente real.** Es una demostración escrita con el flujo que el asistente hace de
 * verdad; sacar mensajes reales a una pieza pública sería un problema de privacidad. Esteban
 * Villota y su dirección son datos de la base de demostración.
 */
const CONVERSACION: Burbuja[] = [
  { de: 'cliente', texto: 'Buenas noches, ¿hacen domicilio a Las Cuadras?', hora: '7:17 p. m.' },
  {
    de: 'asistente',
    texto: '¡Hola, Esteban! Sí, llegamos a Las Cuadras. ¿Qué te provoca?',
    hora: '7:17 p. m.',
  },
  { de: 'cliente', texto: 'Una doble y una clásica. Soy alérgico al maní', hora: '7:18 p. m.' },
  {
    de: 'asistente',
    texto:
      '1 Hamburguesa doble y 1 clásica, sin nada con maní: $54.000. ¿Te toco el timbre al llegar?',
    hora: '7:18 p. m.',
  },
  { de: 'cliente', texto: 'Sí, dos veces porfa', hora: '7:19 p. m.' },
];

/** Lo que pasa cuando alguien pulsa «Probar 30 días gratis». */
const PASOS_PRUEBA: PasoPrueba[] = [
  { cuando: 'Hoy', que: 'Te registras con tu cédula y tu correo. Sin tarjeta.' },
  { cuando: 'En dos minutos', que: 'Tu restaurante queda creado, con todo abierto.' },
  { cuando: 'Durante el mes', que: 'Cargas tu carta y lo usas con tu equipo de verdad.' },
  { cuando: 'El día 30', que: 'Eliges plan o lo dejas. No hay contrato.' },
];

const PLANES: Plan[] = [
  {
    id: 'base',
    nombre: 'Emprendedor',
    mensual: PRECIO_EMPRENDEDOR,
    que: 'El sistema completo para operar el restaurante desde el primer día.',
    destacados: [
      '15 usuarios y 1 caja incluidos',
      'Carta digital con QR',
      'Carga tu carta con IA desde un PDF o fotos',
      'Mesas, comandas y pantalla de cocina',
      'Domicilios con precio por barrio',
      'Inventario, costos y reportes',
    ],
    sello: 'El WhatsApp lo sigues contestando tú.',
  },
  {
    id: 'asistente',
    nombre: 'Emprendedor con asistente',
    mensual: TRAMOS_FE[0].asistente,
    que: 'Un asistente de IA que atiende tu WhatsApp por ti.',
    antesDeLista: 'Todo lo del Emprendedor, más:',
    destacados: [
      'Usuarios ilimitados y 2 cajas incluidas',
      'Contesta tu WhatsApp a cualquier hora, también con el local cerrado',
      'Toma el pedido completo y lo deja en tu caja',
      'Avisa al cliente cuando su pedido está listo',
      'Te pasa el turno si hace falta una persona',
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
    titulo: 'El asistente de IA en WhatsApp',
    filas: [
      {
        texto: 'Contesta al instante, a cualquier hora, también con el local cerrado',
        base: false,
        asistente: true,
      },
      {
        texto: 'Toma el pedido de principio a fin y lo deja en el sistema',
        base: false,
        asistente: true,
      },
      {
        texto: 'Avisa al cliente por WhatsApp cuando su pedido está listo',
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
    titulo: 'Pedidos y carta',
    filas: [
      { texto: 'Carta digital con QR', base: true, asistente: true },
      { texto: 'Carga tu carta con IA desde un PDF o fotos', base: true, asistente: true },
      { texto: 'Mesas, comandas y pantalla de cocina', base: true, asistente: true },
      { texto: 'Domicilios con precio por barrio', base: true, asistente: true },
    ],
  },
  {
    titulo: 'Caja y dinero',
    filas: [
      { texto: 'Caja con varios medios de pago', base: true, asistente: true },
      { texto: 'Inventario con recetas y proveedores', base: true, asistente: true },
      { texto: 'Costo y ganancia de cada producto', base: true, asistente: true },
      { texto: 'Tiqueteras y fiado de clientes', base: true, asistente: true },
      { texto: 'Reportes de ventas, impuestos y domicilios', base: true, asistente: true },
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

/** Los pasos de la escena del héroe. El último deja la tarjeta del pedido sobre Despacho. */
const PASOS_ESCENA = CONVERSACION.length + 1;

/** Las burbujas que ya están al hidratar: la pregunta de Esteban y el saludo del asistente. */
const BURBUJAS_DE_ENTRADA = 2;

@Component({
  selector: 'app-restaurantes',
  standalone: true,
  imports: [
    RouterLink,
    TemaSelectorComponent,
    CicloSelectorComponent,
    CuentaMetaComponent,
    LetraPequenaComponent,
    ChatPortadaComponent,
    CifrasRealesComponent,
    DescargasAppsComponent,
  ],
  providers: [PruebaGratisStore],
  templateUrl: './restaurantes.component.html',
  styleUrl: './restaurantes.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RestaurantesComponent {
  private readonly seo = inject(SeoService);
  private readonly assets = inject(AssetService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);

  /**
   * El propio elemento del componente, para buscar dentro. La app corre sin zone.js, así que una
   * señal escrita desde un oyente programa la detección de cambios ella sola.
   */
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  protected readonly prueba = inject(PruebaGratisStore);

  /** El menú de la cabecera en un celular. */
  protected readonly menuAbierto = signal(false);

  protected readonly pasos = PASOS;
  protected readonly puntos = PUNTOS;
  protected readonly cifras = CIFRAS;
  protected readonly resueltoSolo = RESUELTO_SOLO;
  protected readonly conversacion = CONVERSACION;
  protected readonly pasosPrueba = PASOS_PRUEBA;
  protected readonly planes = PLANES;
  protected readonly comparacion = COMPARACION;
  protected readonly msPorPaso = MS_POR_PASO;

  /** El oficio con el que entra el registro: la página entera habla de restaurantes. */
  private readonly OFICIO = 'RESTAURANTE';

  protected readonly anio = new Date().getFullYear();

  /** El WhatsApp comercial; el número vive en `environment`. */
  protected readonly whatsappContacto = `${environment.whatsappUrl}?text=${encodeURIComponent('Hola, quiero saber más de EscalApp para mi restaurante')}`;
  protected readonly whatsappApps = `${environment.whatsappUrl}?text=${encodeURIComponent('Hola, quiero instalar la app de EscalApp en el computador de la caja')}`;

  /** ¿El visitante pidió menos movimiento? Se lee en el navegador; en el servidor, «no sé» = quieto. */
  protected readonly quieto = signal(false);

  // ── La escena del héroe ──

  /**
   * En el SERVIDOR la escena y las cifras salen TERMINADAS: la ruta se prerenderiza, y un buscador,
   * una vista previa de enlace o alguien sin JS deben leer la conversación entera y «615 personas»,
   * no un chat vacío y «0». La animación es solo del navegador: `viva` se enciende al hidratar y,
   * mientras no lo esté, una regla `@media (scripting: enabled)` esconde lo que se va a animar para
   * que no se vea el final un instante y luego desaparezca.
   */
  protected readonly pasoEscena = signal(PASOS_ESCENA);
  protected readonly viva = signal(false);

  /** El botón de WhatsApp pasa sobre una pantalla del sistema: se aparta para no taparla. */
  protected readonly flotanteLejos = signal(false);
  protected readonly escenaTerminada = computed(() => this.pasoEscena() >= PASOS_ESCENA);
  protected readonly escribiendo = signal(false);

  private temporizadores: ReturnType<typeof setTimeout>[] = [];
  private escenaLanzada = false;
  private cifrasLanzadas = false;

  // ── El recorrido del pedido ──

  protected readonly pasoActivo = signal(0);
  /** Hacia dónde se movió la última vez: 1 adelante, -1 atrás. Decide de qué lado entra la vista. */
  protected readonly direccion = signal<1 | -1>(1);
  /** El visitante pulsó «Pausar». */
  protected readonly pausado = signal(false);
  /** El visitante eligió un paso él mismo: desde ahí el recorrido no avanza solo. */
  protected readonly detenido = signal(false);
  /** El ratón está encima o el foco está dentro: se espera sin perder el avance. */
  protected readonly enEspera = signal(false);
  /** El recorrido está en pantalla (fuera de ella no tiene sentido que avance). */
  protected readonly recorridoEnVista = signal(false);

  /** Si la barra de la miniatura activa corre. Es CSS quien cuenta el tiempo. */
  protected readonly avanzando = computed(
    () =>
      !this.quieto() &&
      !this.pausado() &&
      !this.detenido() &&
      !this.enEspera() &&
      this.recorridoEnVista(),
  );

  /** El texto del botón: lo que pasará al pulsarlo. */
  protected readonly etiquetaReproducir = computed(() =>
    this.pausado() || this.detenido() ? 'Reproducir el recorrido' : 'Pausar el recorrido',
  );

  // ── Las cifras ──

  protected readonly cifrasContadas = signal<number[]>(CIFRAS.map((c) => c.valor));

  // ── Precio ──

  protected readonly tramosFe = TRAMOS_FE;
  protected readonly ciclo = signal<Ciclo>('mensual');
  protected readonly sufijo = computed(() => sufijoCiclo(this.ciclo()));

  protected precio(mensual: number): string {
    return this.pesos(precioDelCiclo(mensual, this.ciclo()));
  }

  protected lineaCiclo(mensual: number): string {
    return this.ciclo() === 'anual'
      ? `Equivale a ${this.pesos(equivalenteMensual(mensual))} al mes. Ahorras ${this.pesos(ahorroAnual(mensual))}.`
      : `O ${this.pesos(precioAnual(mensual))} al año, con 2 meses gratis.`;
  }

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

  protected moverDocsFe(docs: number): void {
    this.feDocsMes.set(docs);
    this.feTramo.set(indiceTramoFe(docs, this.fePlan()));
  }

  // Nace en el tope del paquete inicial (`feTramo` = 0, 300 documentos con asistente), para que la
  // calculadora y el pie digan lo mismo antes de tocar nada (veredicto del juez, 2026-12-20).
  protected readonly feDocsMes = signal(300);
  protected readonly feCalculo = computed(() => calcularFe(this.feDocsMes(), this.fePlan()));

  protected readonly whatsappFe = `${environment.whatsappUrl}?text=${encodeURIComponent('Hola, tengo dudas sobre la facturación electrónica de EscalApp para mi restaurante')}`;

  protected readonly whatsappFeElegido = computed(() => {
    const e = this.feEleccion();
    const texto = `Hola, quiero contratar ${e.resumen} (${e.precio} ${sufijoCiclo(this.ciclo())}) para mi restaurante`;
    return `${environment.whatsappUrl}?text=${encodeURIComponent(texto)}`;
  });

  constructor() {
    // En el constructor: la ruta se prerenderiza y las etiquetas quedan horneadas en el HTML.
    this.seo.aplicar({
      titulo: 'EscalApp para restaurantes — el asistente que contesta tu WhatsApp',
      descripcion:
        'El asistente contesta tu WhatsApp, arma el pedido con tu carta y lo deja en tu caja. Pedidos, mesas, cocina, caja e inventario. Prueba 30 días gratis, sin tarjeta.',
      ruta: '/restaurantes',
    });
    this.seo.datosEstructurados('restaurantes', {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'EscalApp para restaurantes',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: this.seo.urlAbsoluta('/restaurantes'),
      inLanguage: 'es-CO',
      image: this.seo.urlAbsoluta('/images/og-escalapp-magma.png'),
      description:
        'Sistema de restaurante con asistente de IA en WhatsApp: pedidos, mesas, cocina, caja, inventario y reportes.',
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

    afterNextRender(() => {
      this.quieto.set(this.sinMovimiento);
      montarEntradas(this.destroyRef);
      this.prueba.cargarOficios();
      this.montarObservadores();
      abrirPruebaSiLaPiden(this.route, () => this.abrirPrueba());
    });

    this.destroyRef.onDestroy(() => this.limpiarTemporizadores());
  }

  protected marca(archivo: string): string {
    return this.assets.getAssetPath(`marca/${archivo}`);
  }

  protected fotoRaw(archivo: string): string {
    return this.assets.getAssetPath(`restaurante-vino/${archivo}`);
  }

  /** Una captura del sistema a 1280 o 640 de ancho (proporción 16:10). */
  protected rutaImagen(id: string, ancho: 640 | 1280): string {
    return this.assets.getAssetPath(`restaurante-vino/${id}-${ancho}.webp`);
  }

  /** La misma pantalla capturada EN un celular (390×844), no la de escritorio encogida. */
  protected rutaMovil(id: string): string {
    return this.assets.getAssetPath(`restaurante-vino/${id}-movil.webp`);
  }

  /**
   * Las variables de la cámara de un paso: hacia dónde se mueve y cuánto se acerca. El origen de la
   * transformación es la esquina de arriba a la izquierda, así que el punto `c` de la captura queda
   * en `c·s + t`; se pide que caiga en el centro (50 %) sin dejar ver nunca lo que hay fuera.
   */
  protected camara(p: Paso): Record<string, string> {
    const { x, y, s } = p.zoom;
    const mover = (c: number) => Math.min(0, Math.max((1 - s) * 100, 50 - c * s));
    return {
      '--cam-x': `${mover(x).toFixed(2)}%`,
      '--cam-y': `${mover(y).toFixed(2)}%`,
      '--cam-s': String(s),
      // Punto de partida de la cámara: la pantalla entera, o ya sobre el detalle.
      '--cam-x0': p.abreCerca ? `${mover(x).toFixed(2)}%` : '0%',
      '--cam-y0': p.abreCerca ? `${mover(y).toFixed(2)}%` : '0%',
      '--cam-s0': p.abreCerca ? String(s) : '1',
      '--foco-l': `${p.foco.l}%`,
      '--foco-t': `${p.foco.t}%`,
      '--foco-w': `${p.foco.w}%`,
      '--foco-h': `${p.foco.h}%`,
    };
  }

  protected abrirPrueba(): void {
    this.prueba.abrir(this.OFICIO);
  }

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

  protected cerrarSiFondo(evento: MouseEvent, ventana: HTMLDialogElement): void {
    if (evento.target === ventana) ventana.close();
  }

  protected irA(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ── El recorrido ──

  /**
   * Lleva el recorrido a un paso. `porElVisitante` = lo eligió una persona (clic, teclado, dedo):
   * entonces deja de avanzar solo. El avance automático llama con `false`.
   */
  protected irAPaso(i: number, porElVisitante = true): void {
    const total = this.pasos.length;
    const destino = ((i % total) + total) % total;
    const actual = this.pasoActivo();
    if (destino === actual) {
      if (porElVisitante) this.detenido.set(true);
      return;
    }
    // Hacia delante salvo que se retroceda de verdad (y no al dar la vuelta del final al principio).
    const adelante = porElVisitante ? destino > actual : true;
    this.direccion.set(adelante ? 1 : -1);
    this.pasoActivo.set(destino);
    if (porElVisitante) this.detenido.set(true);
  }

  /** La línea del paso activo llegó al final: siguiente paso. */
  protected alTerminarProgreso(evento: AnimationEvent): void {
    if (evento.animationName.indexOf('progreso') === -1 || !this.avanzando()) return;
    this.irAPaso(this.pasoActivo() + 1, false);
  }

  /** El botón de pausa. Si estaba detenido por una elección, «Reproducir» lo reanuda. */
  protected alternarReproduccion(): void {
    if (this.pausado() || this.detenido()) {
      this.pausado.set(false);
      this.detenido.set(false);
    } else {
      this.pausado.set(true);
    }
  }

  /** Teclado en los botones de los pasos (patrón WAI-ARIA de pestañas). */
  protected teclaPasos(evento: KeyboardEvent): void {
    const total = this.pasos.length;
    const actual = this.pasoActivo();
    let siguiente: number | null = null;
    if (evento.key === 'ArrowRight') siguiente = (actual + 1) % total;
    else if (evento.key === 'ArrowLeft') siguiente = (actual - 1 + total) % total;
    else if (evento.key === 'Home') siguiente = 0;
    else if (evento.key === 'End') siguiente = total - 1;
    if (siguiente === null) return;
    evento.preventDefault();
    this.irAPaso(siguiente);
    this.buscar(`#boton-paso-${this.pasos[siguiente].id}`)?.focus();
  }

  // Deslizar con el dedo (o arrastrar con el ratón) sobre el escenario.
  private inicioDeslizar: { x: number; y: number } | null = null;

  protected alPresionar(evento: PointerEvent): void {
    if (evento.pointerType === 'mouse' && evento.button !== 0) return;
    this.inicioDeslizar = { x: evento.clientX, y: evento.clientY };
  }

  protected alSoltar(evento: PointerEvent): void {
    const inicio = this.inicioDeslizar;
    this.inicioDeslizar = null;
    if (!inicio) return;
    const dx = evento.clientX - inicio.x;
    const dy = evento.clientY - inicio.y;
    // Un gesto horizontal claro; si fue más vertical, el visitante estaba bajando la página.
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    this.irAPaso(this.pasoActivo() + (dx < 0 ? 1 : -1));
  }

  protected alCancelar(): void {
    this.inicioDeslizar = null;
  }

  // ── Movimiento ──

  /**
   * Un solo vigía del scroll para lo que depende de estar en pantalla.
   *
   * **Por qué no `IntersectionObserver`**: con SSR + hidratación, un observador montado en
   * `afterNextRender` se engancha a los nodos del servidor justo antes de que la hidratación los
   * sustituya, y dispara una sola vez. Un oyente de `scroll` que vuelve a consultar el DOM en cada
   * repaso no cae en eso.
   */
  private montarObservadores(): void {
    // Lo que llega del servidor ya está terminado. Sin movimiento se queda así; con él, la escena
    // arranca con las dos primeras burbujas (un teléfono casi vacío parecía roto) y las cifras se
    // ponen en cero SOLO si aún no están a la vista: si ya se ven, no se borran para contarlas.
    if (!this.quieto()) {
      this.pasoEscena.set(BURBUJAS_DE_ENTRADA);
      const cifras = this.buscar('.cifras')?.getBoundingClientRect();
      if (cifras && cifras.top > window.innerHeight * 0.75) {
        this.cifrasContadas.set(CIFRAS.map(() => 0));
      } else {
        this.cifrasLanzadas = true;
      }
    }
    this.viva.set(true);

    let pendiente = false;
    const revisar = () => {
      pendiente = false;
      try {
        this.repasarEscena();
        this.repasarCifras();
        this.repasarRecorrido();
        this.repasarFlotante();
      } catch (err) {
        console.error('[restaurantes] fallo al repasar el scroll', err);
      }
    };
    const planificar = () => {
      if (pendiente) return;
      pendiente = true;
      requestAnimationFrame(revisar);
    };
    // Si la pestaña queda en segundo plano, el carrusel tampoco avanza.
    const alCambiarVisibilidad = () => {
      if (document.hidden) this.recorridoEnVista.set(false);
      else planificar();
    };

    revisar();
    window.addEventListener('scroll', planificar, { passive: true });
    window.addEventListener('resize', planificar, { passive: true });
    document.addEventListener('visibilitychange', alCambiarVisibilidad);
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('scroll', planificar);
      window.removeEventListener('resize', planificar);
      document.removeEventListener('visibilitychange', alCambiarVisibilidad);
    });
  }

  private repasarEscena(): void {
    if (this.escenaLanzada || this.quieto()) return;
    const caja = this.buscar('.escena')?.getBoundingClientRect();
    if (!caja) return;
    const alto = window.innerHeight;
    const visible = Math.min(caja.bottom, alto) - Math.max(caja.top, 0);
    if (visible > 0 && visible / Math.min(caja.height, alto) >= 0.35) {
      this.escenaLanzada = true;
      this.reproducirEscena();
    }
  }

  private repasarFlotante(): void {
    const boton = this.buscar('.flotante')?.getBoundingClientRect();
    if (!boton || !boton.width) return;
    const margen = 12;
    const tapa = Array.from(document.querySelectorAll('[data-ui], .hilo__paso, .plan')).some((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.right > boton.left - margen &&
        r.left < boton.right + margen &&
        r.bottom > boton.top - margen &&
        r.top < boton.bottom + margen
      );
    });
    if (tapa !== this.flotanteLejos()) this.flotanteLejos.set(tapa);
  }

  private repasarRecorrido(): void {
    const caja = this.buscar('.recorrido__escenario')?.getBoundingClientRect();
    if (!caja) return;
    const alto = window.innerHeight;
    const visible = Math.min(caja.bottom, alto) - Math.max(caja.top, 0);
    const enVista = !document.hidden && visible > Math.min(caja.height, alto) * 0.5;
    if (enVista !== this.recorridoEnVista()) this.recorridoEnVista.set(enVista);
  }

  private repasarCifras(): void {
    if (this.cifrasLanzadas || this.quieto()) return;
    const caja = this.buscar('.cifras')?.getBoundingClientRect();
    if (!caja) return;
    if (caja.top < window.innerHeight * 0.75 && caja.bottom > 0) {
      this.cifrasLanzadas = true;
      this.contarCifras();
    }
  }

  private buscar(selector: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(selector);
  }

  private get sinMovimiento(): boolean {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  protected volverAVer(): void {
    this.limpiarTemporizadores();
    this.escribiendo.set(false);
    if (this.quieto()) {
      this.pasoEscena.set(PASOS_ESCENA);
      return;
    }
    this.pasoEscena.set(0);
    this.reproducirEscena(0);
  }

  /** Escribe la conversación desde la burbuja `desde` (las anteriores ya están en pantalla). */
  private reproducirEscena(desde = BURBUJAS_DE_ENTRADA): void {
    let t = 450;
    CONVERSACION.forEach((burbuja, i) => {
      if (i < desde) return;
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
    this.enEl(t, () => this.pasoEscena.set(PASOS_ESCENA));
  }

  private enEl(ms: number, accion: () => void): void {
    this.temporizadores.push(setTimeout(accion, ms));
  }

  private limpiarTemporizadores(): void {
    this.temporizadores.forEach(clearTimeout);
    this.temporizadores = [];
  }

  private contarCifras(): void {
    const DURACION = 1100;
    const inicio = performance.now();
    const paso = (ahora: number) => {
      const avance = Math.min((ahora - inicio) / DURACION, 1);
      const curva = 1 - Math.pow(1 - avance, 3);
      this.cifrasContadas.set(CIFRAS.map((c) => Math.round(c.valor * curva)));
      if (avance < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }

  protected numero(valor: number): string {
    return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(valor);
  }

  protected pesos(valor: number): string {
    return `$${this.numero(valor)}`;
  }
}
