import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AssetService } from '../../core/services/asset.service';
import { SeoService } from '../../core/services/seo.service';
import { montarEntradas } from '../shared/entradas';
import { abrirPruebaSiLaPiden } from '../shared/abrir-prueba';
import {
  Ciclo,
  MESES_GRATIS,
  ahorroAnual,
  equivalenteMensual,
  precioAnual,
  precioDelCiclo,
  sufijoCiclo,
} from '../shared/ciclo';
import { CicloSelectorComponent } from '../shared/ciclo-selector.component';
import { PRECIO_EMPRENDEDOR, PRIMER_TRAMO_BASE, TRAMOS_FE } from '../shared/facturacion';
import { TemaSelectorComponent } from '../shared/tema-selector.component';
import { DescargasAppsComponent } from '../shared/descargas-apps.component';
import { PruebaGratisStore } from '../shared/prueba-gratis.store';
import { environment } from '../../../environments/environment';

/**
 * La página madre — `/` (antes `/inicio`).
 *
 * ## Identidad Magma (2026-12-10)
 *
 * Desde la rama `feature/identidad-magma` esta página es la nueva cara de EscalApp: noche, basalto,
 * ceniza y el magma como marca (`shared/_magma.scss`, activado solo en esta página). El SISTEMA es
 * el protagonista: la portada enseña una vista del panel construida en HTML, no un adorno. Orden:
 * portada en noche con el panel · negocios que ya lo usan · «Un sistema, todo conectado» (un cobro
 * recorriendo caja, inventario, factura y WhatsApp) · los tres oficios con el mismo rango
 * (restaurantes, citas, tecnología) · planes con su ciclo · la Copa EscalApp · cierre con el mes de
 * prueba y pie. `/restaurantes` NO usa esta identidad.
 *
 * Ronda 2 (2026-12-10, comentarios del dueño): sin franjas de estratos, sin gimnasios, sin tabla de
 * la Copa y con el título de la Copa a ancho normal, como el afiche.
 *
 * Su trabajo es repartir al visitante a la página de su oficio. El detalle de cada plan, la
 * calculadora de mensajes y el relevo de pantallas viven en `/restaurantes`, `/reservas` y
 * `/celulares`; aquí repetirlos competiría con ellas.
 *
 * ## Estado
 *
 * Es la ruta `''` (la portada) desde 2026-10-27. La identidad Magma vive en la rama
 * `feature/identidad-magma`, sin desplegar: el dueño la revisa antes de publicarla.
 *
 * ## Lo que NO ofrece
 *
 * Gimnasio, tienda y parqueadero no se mencionan: sus apps no están en producción. La franja «¿Tu
 * negocio no es ninguno de estos?» se quitó el 2026-10-26 a pedido del dueño; el WhatsApp comercial
 * sigue en el botón flotante y en el pie.
 */

/**
 * Una tarjeta de la «Familia» de negocios: cada oficio en su propia identidad (la excepción a Magma,
 * que es la página misma). Arriba, oscura: firma «EscalApp | Sección», el pulpo y una nota. Abajo,
 * clara: una mini tarjeta de un caso real del oficio y el botón. Debajo del caso va lo que hacía la
 * sección de oficios: el gancho, para quién es y tres cosas concretas.
 *
 * `marca` escoge la paleta (en el SCSS): `vino` = «Vino y uchuva» (restaurante); `violeta` = la
 * identidad morada de siempre, que Citas y Tiendas usan mientras no tengan una propia.
 */
interface Oficio {
  id: 'restaurantes' | 'reservas' | 'tecnologia';
  marca: 'vino' | 'violeta';
  /** El nombre de la sección en la firma: «EscalApp | Restaurante». */
  seccion: string;
  /** El oficio, como antetítulo del gancho. */
  titulo: string;
  nota: string;
  pulpo: { src: string; ancho: number; alto: number };
  isotipo: string;
  /**
   * La mini tarjeta del caso: la pieza de interfaz propia del oficio. `cifra` es el RESULTADO
   * («Enviado a cocina»), nunca un monto: en una píldora de color, un monto se lee como el precio
   * del plan (dueño, 2026-12-16).
   */
  caso: { ejemplo: string; estado?: string; titulo: string; detalle: string; cifra: string };
  /** La frase que le habla a ese dueño. */
  gancho: string;
  quienes: string;
  hace: string[];
  ruta: string;
  boton: string;
}

/**
 * ¿Las tarjetas Familia llevan el pulpo? Se probó SIN él, para ver si se ve más serio (dueño,
 * 2026-12-15). Volver a la versión con pulpo es cambiar esto a `true`: el pulpo, su altura y la
 * mini tarjeta (que sube a la mitad oscura cuando no hay pulpo) se acomodan solos.
 */
const FAMILIA_CON_PULPO = false;

const OFICIOS: Oficio[] = [
  {
    id: 'restaurantes',
    marca: 'vino',
    seccion: 'Restaurante',
    titulo: 'Restaurantes',
    nota: 'Los pedidos · restaurantes, cafeterías y bares.',
    pulpo: { src: '/images/familia/pulpo-vino.webp', ancho: 280, alto: 330 },
    isotipo: '/images/familia/isotipo-vino.svg',
    caso: {
      ejemplo: 'Pedido de ejemplo',
      titulo: 'Mesa 4 · 3 personas',
      detalle: '2 × Bandeja paisa, 1 × Jugo de mora',
      cifra: 'Enviado a cocina',
    },
    gancho: 'El pedido llega solo a tu caja.',
    quienes: 'Restaurantes, comidas rápidas, cafeterías y bares',
    hace: [
      'Mesas, para llevar y domicilios en una sola pantalla',
      'La comanda llega a cocina y, si lo usas, el inventario se descuenta',
      'Con el plan que incluye WhatsApp, el asistente toma el pedido y lo deja en tu caja',
    ],
    ruta: '/restaurantes',
    boton: 'Ver EscalApp para restaurantes',
  },
  {
    id: 'reservas',
    marca: 'violeta',
    seccion: 'Citas',
    titulo: 'Negocios de citas',
    nota: 'La agenda · barberías, salones y spas.',
    pulpo: { src: '/images/marca/pulpo-sentado-480.webp', ancho: 480, alto: 341 },
    isotipo: '/images/marca/isotipo-blanco.svg',
    caso: {
      ejemplo: 'Cita de ejemplo',
      estado: 'Agendada por WhatsApp',
      titulo: 'Martes 11:15 · Diego',
      detalle: 'Corte y barba con Camila',
      cifra: 'Recordatorio un día antes',
    },
    gancho: 'Tu agenda se llena mientras atiendes.',
    quienes: 'Barberías, salones de belleza, spas y estética',
    hace: [
      'Agenda por profesional, con el recordatorio un día antes',
      'Una página propia para que tus clientes agenden solos',
      'Caja e informes de lo que hizo cada profesional',
    ],
    ruta: '/reservas',
    boton: 'Ver EscalApp para negocios de citas',
  },
  {
    id: 'tecnologia',
    marca: 'violeta',
    seccion: 'Tiendas',
    titulo: 'Negocios de tecnología',
    nota: 'El inventario · celulares, tecnología y repuestos.',
    pulpo: { src: '/images/marca/pulpo-laptop-480.webp', ancho: 480, alto: 417 },
    isotipo: '/images/marca/isotipo-blanco.svg',
    caso: {
      ejemplo: 'Venta de ejemplo',
      estado: 'Nuevo',
      titulo: 'iPhone 13 · 128 GB',
      detalle: 'IMEI ••• 214 · garantía hasta dic. 2027',
      cifra: 'Vendido con factura',
    },
    gancho: 'Cada equipo, con su IMEI y su garantía.',
    quienes: 'Tiendas de celulares, tecnología y repuestos',
    hace: [
      'Inventario por IMEI o serial, nuevos y usados',
      'Garantías, separados y servicio técnico con su orden',
      'Factura electrónica en cada venta',
    ],
    ruta: '/celulares',
    boton: 'Ver EscalApp para tecnología',
  },
];

/**
 * «El pago se confirma solo»: los tres momentos, de lo que hace el cliente a lo que ve el personal.
 * Texto fácil de cambiar: no hay nada más escrito en la plantilla.
 */
const PAGOS_PASOS: { titulo: string; texto: string }[] = [
  {
    titulo: 'El cliente paga',
    texto: 'Por Bre-B o transferencia, desde la app de su banco. Nadie te manda capturas.',
  },
  {
    titulo: 'EscalApp lee el aviso del banco',
    texto:
      'Hoy: el correo de Nequi, el SMS o la app de Bancolombia, y Nu con la app EscalApp Cobros en un celular Android que lee la notificación.',
  },
  {
    titulo: 'El personal ve «Pago confirmado»',
    texto: 'El pedido queda pagado y puede pasar a cocina, sin revisar capturas de pantalla.',
  },
];

/** El tótem, en tres pasos: lo propio es que el cliente pida solo; el pago reusa la confirmación de arriba. */
const TOTEM_PASOS: { titulo: string; texto: string }[] = [
  { titulo: 'Arma su pedido', texto: 'En un tótem o una tableta, con tu carta y tus precios.' },
  {
    titulo: 'Paga con un QR Bre-B',
    texto: 'El código lleva el monto del pedido y usa la misma confirmación del pago de arriba.',
  },
  {
    titulo: 'Entra a Despacho, ya pagado',
    texto: 'El personal lo confirma y sale a cocina.',
  },
];

/**
 * El certificado digital. TEXTO PROVISIONAL: el precio para el cliente no está decidido (el
 * certificado es un costo de un tercero, aparte de los planes y sin descuento) y no se nombra al
 * proveedor. Todavía no existe: por eso los pasos van en futuro. Cuando se decida, se cambia aquí.
 */
const CERTIFICADO = {
  etiqueta: 'Próximamente' as string | null,
  nota: 'El certificado lo emite una entidad certificadora acreditada y tiene un costo aparte de los planes.' as
    | string
    | null,
  pasos: [
    {
      titulo: 'Podrás pedirlo desde EscalApp',
      texto: 'Una solicitud dentro de la plataforma, sin hacer el trámite por tu cuenta.',
    },
    {
      titulo: 'Un aliado certificador validará tu identidad',
      texto: 'Una entidad acreditada revisa tus documentos y te guiamos con lo que te pidan.',
    },
    {
      titulo: 'Quedará instalado y tus facturas saldrán firmadas',
      texto: 'Cada factura electrónica saldrá con tu firma, lista para la DIAN.',
    },
  ],
};

/** Un QR de adorno para el tótem (no es un código real): 25×25 módulos con los tres cuadros. */
function trazoQr(): string {
  const n = 25;
  const celdas: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  let x = 20261215;
  const azar = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff > 0.5;
  for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) celdas[f][c] = azar();
  const buscador = (f0: number, c0: number) => {
    for (let f = -1; f <= 7; f++)
      for (let c = -1; c <= 7; c++) {
        const ff = f0 + f;
        const cc = c0 + c;
        if (ff < 0 || cc < 0 || ff >= n || cc >= n) continue;
        const borde = f === 0 || f === 6 || c === 0 || c === 6;
        const centro = f >= 2 && f <= 4 && c >= 2 && c <= 4;
        celdas[ff][cc] = f >= 0 && f <= 6 && c >= 0 && c <= 6 && (borde || centro);
      }
  };
  buscador(0, 0);
  buscador(0, n - 7);
  buscador(n - 7, 0);
  let d = '';
  for (let f = 0; f < n; f++)
    for (let c = 0; c < n; c++) if (celdas[f][c]) d += `M${c} ${f}h1v1h-1z`;
  return d;
}

/** «27999» → «$27.999», para los precios escritos en los textos de abajo. */
const pesos = (v: number) => `$${new Intl.NumberFormat('es-CO').format(v)}`;

/**
 * «Un sistema, todo conectado»: UN cobro recorriendo el sistema. Cada paso dice qué pasa y el dato
 * que le llega del anterior (el mismo pedido #0113 de la portada), para que se vea la conexión.
 * Sin montos: una cifra suelta en una página de precios se lee como lo que cuesta EscalApp.
 */
interface Paso {
  modulo: string;
  dato: string;
  texto: string;
}

const RECORRIDO: Paso[] = [
  {
    modulo: 'Caja',
    dato: 'Pedido #0113 · Cobrado',
    texto: 'Cobras en efectivo, tarjeta o transferencia y cierras la caja con el arqueo hecho.',
  },
  {
    modulo: 'Inventario',
    dato: '−1 pan · −300 g de carne',
    texto: 'La venta descuenta lo que gastó. Ves qué se acaba y cuánto ganas en cada plato.',
  },
  {
    modulo: 'Factura DIAN',
    dato: 'FE 1043 · Aceptada',
    texto: 'Sale del mismo cobro, con CUFE y QR, y llega al correo del comprador con tu marca.',
  },
  {
    modulo: 'WhatsApp',
    dato: '«Tu pedido está listo»',
    texto:
      'Con el plan que incluye WhatsApp, el asistente toma pedidos y citas y le avisa al cliente.',
  },
];

/** Un plan de la portada. El precio mensual es el de la tarifa vigente (`precios-y-planes.md` §0). */
interface PlanInicio {
  id: 'base' | 'asistente' | 'facturacion';
  nombre: string;
  /** Al mes, en pesos. El año sale de `shared/ciclo.ts`. */
  mensual: number;
  /** «Desde»: el plan tiene paquetes más grandes. */
  desde?: boolean;
  que: string;
  incluye: string[];
  /** El código que entiende `/adquirir?plan=`. */
  codigo: string;
}

const PLANES_INICIO: PlanInicio[] = [
  {
    id: 'base',
    nombre: 'Emprendedor',
    mensual: PRECIO_EMPRENDEDOR,
    que: 'El sistema completo para operar tu negocio desde el primer día.',
    incluye: [
      '15 usuarios y 1 caja',
      'Caja, inventario y reportes',
      'Carta digital o página para agendar',
      'El WhatsApp lo sigues contestando tú',
    ],
    codigo: 'BASICO',
  },
  {
    id: 'asistente',
    nombre: 'Emprendedor con asistente',
    mensual: TRAMOS_FE[0].asistente,
    que: 'Todo lo del Emprendedor y un asistente de IA que atiende tu WhatsApp.',
    incluye: [
      'Usuarios ilimitados y 2 cajas',
      'Contesta a cualquier hora, también con el local cerrado',
      'Toma el pedido o agenda la cita',
      '1.000 mensajes de WhatsApp al mes',
      `${TRAMOS_FE[0].tope} facturas electrónicas al mes incluidas`,
    ],
    codigo: 'AVANZADO',
  },
  {
    id: 'facturacion',
    nombre: 'Emprendedor + Facturación',
    mensual: PRIMER_TRAMO_BASE.base!,
    desde: true,
    que: 'El sistema y la factura electrónica ante la DIAN, sin pagar por documento.',
    incluye: [
      `${PRIMER_TRAMO_BASE.nombre} al mes`,
      'Factura, tiquete POS y notas',
      'Paquetes de 10.000 y sin tope',
      `Con el asistente, ${pesos(PRIMER_TRAMO_BASE.asistente)} al mes`,
    ],
    codigo: PRIMER_TRAMO_BASE.codigoBase ?? 'EMPRENDEDOR_FE_2500',
  },
];

/**
 * Al recargar «/» (F5) la página quedaba a media altura. La portada siempre abre en el hero, salvo
 * que la URL traiga un `#fragmento` o que se llegue con «atrás/adelante» (ahí manda la posición
 * guardada). Solo en el navegador y solo en la carga del documento: las navegaciones internas las
 * sigue llevando el router, como en el resto de rutas.
 *
 * Por qué no basta un `scrollTo(0, 0)` al hidratar: Chrome restaura SU desplazamiento más tarde,
 * cuando el documento ya tiene su altura (imágenes y fuentes, cerca de `load`), y pisa el nuestro.
 * Por eso: `scrollRestoration = 'manual'` desde el constructor, y arriba otra vez en `load` y en
 * `pageshow` (salvo si la página sale de la caché de atrás/adelante). Si la persona ya se movió
 * antes de `load` (rueda, toque, tecla), se respeta. Al salir de la portada se devuelve el valor
 * anterior de `scrollRestoration`, el que puso el router.
 */
function fijarArribaAlCargar(destroyRef: DestroyRef): void {
  if (typeof window === 'undefined') return;
  const anterior = history.scrollRestoration;
  history.scrollRestoration = 'manual';

  const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const conPosicionPropia = nav?.type === 'back_forward' || !!window.location.hash;
  let seMovio = false;
  const marcar = () => (seMovio = true);
  const arriba = () => {
    if (!conPosicionPropia && !seMovio) window.scrollTo(0, 0);
  };
  const alCargar = () => {
    arriba();
    // Un fotograma después: Chrome puede restaurar justo tras `load`.
    requestAnimationFrame(arriba);
  };
  const alMostrar = (e: PageTransitionEvent) => {
    if (!e.persisted) arriba();
  };
  const gestos = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;

  arriba();
  gestos.forEach((g) => window.addEventListener(g, marcar, { once: true, passive: true }));
  if (document.readyState !== 'complete') window.addEventListener('load', alCargar, { once: true });
  window.addEventListener('pageshow', alMostrar);

  destroyRef.onDestroy(() => {
    history.scrollRestoration = anterior;
    window.removeEventListener('load', alCargar);
    window.removeEventListener('pageshow', alMostrar);
    gestos.forEach((g) => window.removeEventListener(g, marcar));
  });
}

/**
 * La variante del pulpo de la portada (`images/marca/magma/pulpo-laptop-<480|960>-<variante>.webp`).
 * Cambiar de pose o de color es cambiar esta línea: la plantilla arma el `src` y el `srcset` de aquí.
 */
const PULPO_PORTADA = 'magma-acento';

/**
 * Un logo de la franja de aliados o de clientes. Sin `imagen`, el nombre se escribe como logotipo;
 * sin `url`, no enlaza. Todos se pintan en gris y recuperan su color al pasar el cursor.
 */
interface Logo {
  nombre: string;
  /** Archivo dentro de `images/aliados/`. */
  imagen?: string;
  url?: string;
  /** Los logos de cliente son insignias cuadradas con fondo: se recortan en círculo. */
  insignia?: boolean;
  /** Un ícono sin letras (el de WhatsApp): se escribe el nombre al lado. */
  conNombre?: boolean;
}

/** Las plataformas con las que trabaja EscalApp. */
const ALIADOS: Logo[] = [
  { nombre: 'Meta', imagen: 'meta.svg', url: 'https://www.meta.com' },
  {
    nombre: 'WhatsApp Business',
    imagen: 'whatsapp.svg',
    url: 'https://business.whatsapp.com',
    conNombre: true,
  },
  { nombre: 'Wompi', imagen: 'wompi.svg', url: 'https://wompi.com' },
  // Escrito y no con su logo: el archivo que llegó viene aplanado sobre negro (letras negras con un
  // borde fino) y no se puede recortar sin deformarlo. Pedir el PNG transparente o el SVG.
  { nombre: 'JDD Consultores', url: 'https://orbita.jddconsultores.com/' },
];

/**
 * Negocios reales que trabajan hoy con EscalApp (lista de producción confirmada por el dueño el
 * 2026-12-10). Diez, todos con su logo como sello redondo y el nombre al lado. Cada restaurante
 * enlaza a su carta, D'Alex a su página para agendar, y Azgamer, AYM y Sweetcase a su vitrina
 * pública de celulares (`/celulares/t/<slug>`).
 *
 * Fuera de la franja a propósito: ICONIC, Mi Dulce Nariño, Dulce encanto y Hot Dog Burguer (sin
 * logo: un nombre escrito entre sellos la desequilibra), los negocios de prueba (10, 12, 33, 36) y
 * Quesudas Yomi Yomi (ya no existe en producción). Los logos los bajó de producción el
 * coordinador, con permiso del dueño, a `entregables/maquetas/identidad-magma/logos-clientes/`.
 */
const CARTA = 'https://escalapp.cloud/restaurante/carta/';
const VITRINA = 'https://escalapp.cloud/celulares/t/';
const CLIENTES: Logo[] = [
  { nombre: 'Zona Burger', imagen: 'zona-burger.webp', url: `${CARTA}6`, insignia: true },
  {
    nombre: 'Mi Pueblo Pastuso',
    imagen: 'mi-pueblo-pastuso.webp',
    url: `${CARTA}41`,
    insignia: true,
  },
  {
    nombre: 'Azgamer',
    imagen: 'azgamer.webp',
    url: `${VITRINA}azgamer-tienda-oficial`,
    insignia: true,
  },
  { nombre: 'El Callejero', imagen: 'el-callejero.webp', url: `${CARTA}13`, insignia: true },
  {
    nombre: "D'Alex Barber Studio",
    imagen: 'd-alex-barberia.webp',
    url: 'https://d-alex-barberia.escalapp.cloud',
    insignia: true,
  },
  { nombre: 'Rincón Dulce', imagen: 'rincon-dulce.webp', url: `${CARTA}37`, insignia: true },
  {
    nombre: 'AYM Soluciones Móviles',
    imagen: 'aym-soluciones-moviles.webp',
    url: `${VITRINA}aym-soluciones-moviles`,
    insignia: true,
  },
  { nombre: 'Rooftop El Faro', imagen: 'rooftop-el-faro.webp', url: `${CARTA}43`, insignia: true },
  {
    nombre: 'Sweetcase',
    imagen: 'sweetcase.webp',
    url: `${VITRINA}sweetcase`,
    insignia: true,
  },
  { nombre: 'Zona Burger VIP', imagen: 'zona-burger-vip.webp', url: `${CARTA}27`, insignia: true },
];

/** El mes de prueba en cuatro momentos (los mismos de `/restaurantes`). */
const PASOS_PRUEBA: { cuando: string; que: string }[] = [
  { cuando: 'Hoy', que: 'Te registras con tu cédula y tu correo. Sin tarjeta.' },
  { cuando: 'En dos minutos', que: 'Tu negocio queda creado, con todo abierto.' },
  { cuando: 'Durante el mes', que: 'Lo cargas y lo usas con tu equipo de verdad.' },
  { cuando: 'El día 30', que: 'Eliges plan o lo dejas. No hay contrato.' },
];

/**
 * Los oficios del registro de esta página: los de las dos. El `nombre` es lo que viaja al backend y
 * se valida contra la base; las etiquetas son el respaldo para cuando la API no contesta (prerender).
 */
const OFICIOS_INICIO: { nombre: string; label: string }[] = [
  { nombre: 'RESTAURANTE', label: 'Restaurante' },
  { nombre: 'COMIDAS RAPIDAS', label: 'Comidas rápidas' },
  { nombre: 'CAFETERIA', label: 'Cafetería' },
  { nombre: 'BAR', label: 'Bar' },
  { nombre: 'BARBERIA', label: 'Barbería' },
  { nombre: 'SALON DE BELLEZA', label: 'Salón de belleza' },
  { nombre: 'SPA Y ESTETICA', label: 'Spa' },
  { nombre: 'CENTRO DE ESTETICA', label: 'Centro de estética' },
  { nombre: 'TATUAJES Y PERFORACIONES', label: 'Tatuajes y perforaciones' },
  { nombre: 'PELUQUERIA CANINA', label: 'Cuidado de mascotas' },
  { nombre: 'CONSULTORIO', label: 'Consultorio' },
  { nombre: 'HOTEL', label: 'Hospedaje' },
  // Módulo de celulares (2026-11-10): faltaban, y quien llegaba por la portada no los encontraba.
  { nombre: 'TIENDA DE CELULARES', label: 'Tienda de celulares' },
  { nombre: 'SERVICIO TECNICO CELULARES', label: 'Servicio técnico de celulares' },
  { nombre: 'TECNOLOGIA Y VIDEOJUEGOS', label: 'Tecnología y videojuegos' },
  { nombre: 'REPUESTOS DE MOTO', label: 'Repuestos de moto' },
];

@Component({
  selector: 'app-inicio',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    TemaSelectorComponent,
    CicloSelectorComponent,
    DescargasAppsComponent,
  ],
  providers: [PruebaGratisStore],
  templateUrl: './inicio.component.html',
  styleUrl: './inicio.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InicioComponent {
  private readonly seo = inject(SeoService);
  private readonly assets = inject(AssetService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly plataforma = inject(PLATFORM_ID);

  protected readonly prueba = inject(PruebaGratisStore);

  /** La ventana de la prueba: existe solo mientras `prueba.abierto()`. */
  private readonly ventanaPrueba = viewChild<ElementRef<HTMLDialogElement>>('ventanaPrueba');

  /** El menú de la cabecera en un celular: ahí solo quedan a la vista «Entrar» y la prueba. */
  protected readonly menuAbierto = signal(false);

  protected readonly oficios = OFICIOS;
  protected readonly conPulpo = FAMILIA_CON_PULPO;
  protected readonly pagosPasos = PAGOS_PASOS;
  protected readonly totemPasos = TOTEM_PASOS;
  protected readonly certificado = CERTIFICADO;
  protected readonly trazoQr = trazoQr();
  protected readonly recorrido = RECORRIDO;
  protected readonly planes = PLANES_INICIO;
  /** El precio del plan base, escrito en la portada («Desde $27.999 al mes»). */
  protected readonly precioBase = pesos(PLANES_INICIO[0].mensual);

  /** Mensual o anual; las tarjetas de planes cambian todas a la vez. */
  protected readonly ciclo = signal<Ciclo>('mensual');
  protected readonly sufijoMensual = sufijoCiclo('mensual');
  protected readonly sufijoAnual = sufijoCiclo('anual');
  protected readonly mesesGratis = MESES_GRATIS;
  /**
   * Lo que oye un lector de pantalla al cambiar de ciclo (región `aria-live`). Vacío al cargar: no
   * debe hablar sin que nadie haya tocado nada.
   */
  protected readonly anuncioCiclo = signal('');

  protected cambiarCiclo(ciclo: Ciclo): void {
    this.ciclo.set(ciclo);
    this.anuncioCiclo.set(
      ciclo === 'anual'
        ? `Precios del pago anual, con ${MESES_GRATIS} meses gratis.`
        : 'Precios del pago mensual.',
    );
  }

  /** «Ver los eventos» y «Torneos» llevan a la portada de eventos.escalapp.cloud (decisión del
   *  dueño, 2026-12-15). */
  protected readonly eventosUrl = `${environment.eventosAppUrl}/`;
  /** Apagados por ahora: el dueño está decidiendo si la franja de aliados va o no. */
  protected readonly aliados = ALIADOS;
  /** Los diez, todos con su sello y el nombre. */
  protected readonly clientes = CLIENTES;

  /** Los cuatro momentos de la prueba, en el cierre (como en `/restaurantes`). */
  protected readonly pasosPrueba = PASOS_PRUEBA;

  /** Para la barra legal del pie. */
  protected readonly anio = new Date().getFullYear();

  /** El WhatsApp comercial, el único canal real. El número vive en `environment`. */
  protected readonly whatsappContacto = `${environment.whatsappUrl}?text=${encodeURIComponent('Hola, quiero saber más de EscalApp para mi negocio')}`;
  protected readonly whatsappApps = `${environment.whatsappUrl}?text=${encodeURIComponent('Hola, quiero instalar la app de EscalApp en el computador de la caja')}`;

  constructor() {
    // En el constructor y no en `afterNextRender`: la ruta es `Prerender` y los rastreadores de
    // WhatsApp y Facebook no ejecutan JavaScript.
    this.seo.aplicar({
      // Ronda 4 (2026-12-10): título y descripción con lo que la gente busca —sistema POS,
      // factura electrónica, WhatsApp, Colombia— y la cifra que la página enseña (el plan base).
      titulo: 'Sistema POS con factura electrónica y asistente de WhatsApp | EscalApp',
      descripcion: `Software para restaurantes y negocios en Colombia: caja POS, inventario, factura electrónica DIAN y un asistente que atiende tu WhatsApp. Desde ${pesos(PLANES_INICIO[0].mensual)} al mes. Prueba 30 días gratis.`,
      ruta: '/',
    });
    this.aplicarDatosEstructurados();

    // Cuando la ventana aparece en el DOM, se abre como modal. En el servidor nunca está abierta.
    effect(() => {
      const ventana = this.ventanaPrueba()?.nativeElement;
      if (ventana && !ventana.open && typeof ventana.showModal === 'function') ventana.showModal();
    });

    this.prueba.oficios.set(OFICIOS_INICIO);
    // ¿Es la primera navegación del documento (entrar, F5)? Se mira aquí, antes del NavigationEnd.
    const cargaDelDocumento = !this.router.navigated;
    if (cargaDelDocumento && isPlatformBrowser(this.plataforma)) {
      fijarArribaAlCargar(this.destroyRef);
    }
    afterNextRender(() => {
      this.prueba.cargarOficios(OFICIOS_INICIO.map((o) => o.nombre));
      montarEntradas(this.destroyRef);
      abrirPruebaSiLaPiden(this.route, () => this.abrirPrueba());
    });
  }

  /**
   * Los datos estructurados de la PORTADA.
   *
   * Se perdieron el 2026-10-27, cuando `/inicio` sustituyó a la landing vieja en `path: ''`: el
   * bloque JSON-LD vivía en la landing vieja, que quedó sin ruta, y nadie lo echó de menos
   * porque no se ve. En producción la portada quedó sin una sola línea de datos estructurados
   * mientras `/restaurantes` y `/reservas` sí los tenían.
   *
   * ## `Organization` + `SoftwareApplication`
   *
   * La portada es la única que dice **quién es EscalApp** (`Organization`: de ahí saca Google el
   * nombre y el logotipo). Desde la identidad Magma también ENSEÑA precios (la sección de
   * planes), así que declara el producto con sus ofertas. Las cifras salen de `PLANES_INICIO`
   * —las mismas tarjetas que se ven—, nunca de un literal que se quede atrás con la tarifa. El
   * plan de facturación va como `lowPrice` porque la página dice «Desde».
   *
   * El `logo` apunta a `logo-escalapp-512.png` —el logotipo COMPLETO, con la palabra escrita,
   * que genera `scripts/generar-iconos.mjs` desde el archivo del diseñador— y no al
   * `images/icono-escalapp.png` que declaraba la landing vieja: ese es el hexágono ANTERIOR al
   * Brand Book, y mientras siguiera declarado le estábamos diciendo a Google que el logo de la
   * marca es el viejo.
   *
   * Aquí va el lockup entero y no el icono de la pestaña **porque son sitios distintos**: Google
   * enseña este a tamaño grande, donde la palabra ayuda a asociar el nombre, mientras que el
   * favicon se mira a 16 px, donde la misma palabra es un borrón. Un archivo para cada uno.
   */
  private aplicarDatosEstructurados(): void {
    const sitio = this.seo.urlAbsoluta('/');
    this.seo.datosEstructurados('organizacion', {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': `${sitio}#organizacion`,
          name: 'EscalApp',
          url: sitio,
          logo: this.seo.urlAbsoluta('/logo-escalapp-512.png'),
          image: this.seo.urlAbsoluta('/images/og-escalapp-magma.png'),
          description:
            'Software de gestión hecho en Pasto para restaurantes, negocios de citas y tiendas de ' +
            'tecnología en Colombia, con un asistente de IA que atiende el WhatsApp del negocio.',
          areaServed: 'CO',
          sameAs: [environment.whatsappUrl],
        },
        {
          '@type': 'SoftwareApplication',
          '@id': `${sitio}#producto`,
          name: 'EscalApp',
          applicationCategory: 'BusinessApplication',
          applicationSubCategory: 'Sistema POS',
          operatingSystem: 'Web, Android',
          url: sitio,
          inLanguage: 'es-CO',
          image: this.seo.urlAbsoluta('/images/og-escalapp-magma.png'),
          description:
            'Sistema POS para restaurantes, negocios de citas y tiendas de tecnología en ' +
            'Colombia: caja, inventario, factura electrónica ante la DIAN y un asistente que ' +
            'atiende el WhatsApp del negocio. Prueba de 30 días.',
          publisher: { '@id': `${sitio}#organizacion` },
          offers: PLANES_INICIO.flatMap((p) =>
            (['mensual', 'anual'] as const).map((c) => {
              const precio = String(precioDelCiclo(p.mensual, c));
              return {
                '@type': p.desde ? 'AggregateOffer' : 'Offer',
                name: `${p.nombre}, pago ${c}`,
                ...(p.desde ? { lowPrice: precio } : { price: precio }),
                priceCurrency: 'COP',
                availability: 'https://schema.org/InStock',
                url: this.seo.urlAbsoluta('/adquirir'),
              };
            }),
          ),
        },
        {
          '@type': 'WebSite',
          '@id': `${sitio}#sitio`,
          url: sitio,
          name: 'EscalApp',
          inLanguage: 'es-CO',
          publisher: { '@id': `${sitio}#organizacion` },
        },
      ],
    });
  }

  /** Los recursos de la identidad Magma (`images/marca/magma/`): logo, isotipo y pulpo. */
  protected magma(archivo: string): string {
    return this.assets.getAssetPath(`marca/magma/${archivo}`);
  }

  protected logo(archivo: string): string {
    return this.assets.getAssetPath(`aliados/${archivo}`);
  }

  /** El pulpo de la portada al ancho pedido (480 o 960), en la variante de `PULPO_PORTADA`. */
  protected pulpoPortada(ancho: 480 | 960): string {
    return this.magma(`pulpo-laptop-${ancho}-${PULPO_PORTADA}.webp`);
  }

  /** Las cifras de las tarjetas de planes. Todo sale de `shared/ciclo.ts`, nada a mano. */
  protected mensual(valor: number): string {
    return pesos(valor);
  }

  protected anual(valor: number): string {
    return pesos(precioAnual(valor));
  }

  /** Doce mensualidades: el precio «de lista» del año, el que va tachado. */
  protected doceMeses(valor: number): string {
    return pesos(valor * 12);
  }

  protected equivale(valor: number): string {
    return pesos(equivalenteMensual(valor));
  }

  protected ahorro(valor: number): string {
    return pesos(ahorroAnual(valor));
  }

  /**
   * Los enlaces internos («Ver planes y precios», «Torneos») bajan a su sección SIN escribir el
   * `#fragmento` en la URL. Con el `#planes` en la barra, recargar volvía a bajar a los planes y la
   * portada parecía abrir desplazada. El `href` se queda para quien abre en otra pestaña o sin
   * JavaScript, y un enlace externo a `/#planes` sigue funcionando (lo lleva el router).
   */
  protected irA(evento: MouseEvent, id: string): void {
    if (
      evento.button !== 0 ||
      evento.metaKey ||
      evento.ctrlKey ||
      evento.shiftKey ||
      evento.altKey
    ) {
      return;
    }
    const destino = document.getElementById(id);
    if (!destino) return;
    evento.preventDefault();
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    destino.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' });
    // El foco va a la sección, para que el teclado y el lector de pantalla sigan desde ahí.
    if (!destino.hasAttribute('tabindex')) destino.setAttribute('tabindex', '-1');
    destino.focus({ preventScroll: true });
  }

  /** Un clic en el fondo oscuro (el propio `<dialog>`, fuera de su caja) la cierra. */
  protected cerrarSiFondo(evento: MouseEvent): void {
    const ventana = this.ventanaPrueba()?.nativeElement;
    if (ventana && evento.target === ventana) ventana.close();
  }

  /** Sin oficio por defecto: la página habla de dos mundos, así que el visitante elige el suyo. */
  protected abrirPrueba(): void {
    this.prueba.abrir();
  }
}
