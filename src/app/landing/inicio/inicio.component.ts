import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { AssetService } from '../../core/services/asset.service';
import { SeoService } from '../../core/services/seo.service';
import { montarEntradas } from '../shared/entradas';
import { abrirPruebaSiLaPiden } from '../shared/abrir-prueba';
import { Ciclo, precioAnual, precioDelCiclo, sufijoCiclo } from '../shared/ciclo';
import { CicloSelectorComponent } from '../shared/ciclo-selector.component';
import { TRAMOS_FE } from '../shared/facturacion';
import { TemaSelectorComponent } from '../shared/tema-selector.component';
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
 * portada en noche con el panel · negocios que ya lo usan · «Un sistema, todo conectado» · oficios
 * en basalto (las dos capturas con su chat, celulares y gimnasios) · planes con su ciclo · la Copa
 * EscalApp (comunidad y torneos, en noche) · cierre y pie. `/restaurantes` NO usa esta identidad.
 *
 * Su único trabajo es repartir al visitante: una pregunta («¿cómo trabaja tu negocio?»), dos
 * respuestas con su captura real y su botón, y lo que es igual en las dos. El detalle de cada plan,
 * la calculadora de mensajes y el relevo de pantallas viven en `/restaurantes` y `/reservas`; aquí
 * repetirlos competiría con ellas.
 *
 * ## Estado
 *
 * Es una ruta NUEVA, sin tocar `/` (la landing viva), a propósito: mismo criterio con que se
 * publicó `/restaurantes` («con la landing / intacta hasta que se valide»). Cuando se apruebe, el
 * cambio es mover esta ruta a `path: ''` y decidir qué se hace con las secciones de la landing
 * vieja; ver `admin_ws/docs/landing-reservas.md` §6.
 *
 * ## Lo que NO ofrece
 *
 * Gimnasio, tienda y parqueadero no se mencionan: sus apps no están en producción. La franja «¿Tu
 * negocio no es ninguno de estos?» se quitó el 2026-10-26 a pedido del dueño; el WhatsApp comercial
 * sigue en el botón flotante y en el pie.
 */

/** Una de las dos respuestas a «¿cómo trabaja tu negocio?». */
interface Opcion {
  id: 'restaurantes' | 'reservas';
  titulo: string;
  frase: string;
  /** Los oficios que atiende, tal como los lista la landing viva. */
  oficios: string[];
  /** La captura (nombre dentro de `images/producto/`, sin ancho ni extensión). */
  imagen: string;
  alt: string;
  ruta: string;
  boton: string;
  /**
   * La conversación de ejemplo que corre en bucle sobre la captura: escrita, no de un cliente real,
   * con el orden real del asistente de cada motor.
   */
  chat: Mensaje[];
}

interface Mensaje {
  de: 'cliente' | 'asistente';
  texto: string;
}

/** Un mensaje tal como se pinta: su posición en la conversación y cuántos han llegado después. */
interface MensajeVisible extends Mensaje {
  i: number;
  edad: number;
  sale: boolean;
}

/** Cuántos mensajes se ven a la vez: dos, para que la captura de debajo se siga viendo. */
const VENTANA_CHAT = 2;
/** Cada cuánto llega el siguiente mensaje. */
const RITMO_CHAT_MS = 1900;

// Las dos tarjetas dicen lo mismo con la misma forma (título corto con «y más», una frase, cuatro
// oficios): así quedan del mismo alto y se comparan de un vistazo.
const OPCIONES: Opcion[] = [
  {
    id: 'restaurantes',
    titulo: 'Restaurantes, cafeterías y más',
    frase:
      'Pedidos, mesas, cocina, caja e inventario. El asistente toma el pedido por WhatsApp y lo deja en tu caja.',
    oficios: ['Restaurante', 'Comidas rápidas', 'Cafetería', 'Bar'],
    imagen: 'pedidos',
    alt: 'Pantalla de despacho de EscalApp: una tarjeta por pedido, con el cliente, los productos, el total y el botón de cobrar.',
    ruta: '/restaurantes',
    boton: 'Ver EscalApp para restaurantes',
    // El #0084 «para llevar» de $24.000 es la primera tarjeta de la captura de Despacho de debajo.
    chat: [
      { de: 'cliente', texto: 'Hola, ¿ya están atendiendo?' },
      { de: 'asistente', texto: '¡Hola! Sí, ya estamos atendiendo. ¿Qué te provoca hoy?' },
      { de: 'cliente', texto: 'Una hamburguesa doble para llevar, porfa' },
      { de: 'asistente', texto: 'Hamburguesa doble para llevar, $24.000. ¿Te la confirmo?' },
      { de: 'cliente', texto: 'Sí, dale' },
      { de: 'asistente', texto: 'Listo, quedó el pedido #0084. Te aviso cuando esté.' },
    ],
  },
  {
    id: 'reservas',
    titulo: 'Barberías, salones, spas y más',
    frase:
      'Agenda, caja, informes y una página para que te agenden solos. El asistente agenda la cita por WhatsApp.',
    oficios: ['Barbería', 'Salón de belleza', 'Spa', 'Estética'],
    imagen: 'reserva-agenda',
    alt: 'Agenda de EscalApp: una columna por profesional con las citas del día, el cliente, el servicio y su estado.',
    ruta: '/reservas',
    boton: 'Ver EscalApp para negocios de citas',
    // El orden del asistente de reserva: servicio, día y hora con su profesional, nombre.
    chat: [
      { de: 'cliente', texto: 'Hola, buenas' },
      { de: 'asistente', texto: '¡Hola! ¿Qué servicio quieres agendar?' },
      { de: 'cliente', texto: 'Corte y barba, mañana en la mañana' },
      { de: 'asistente', texto: 'Tengo a las 10:30 con Camila. ¿Te sirve?' },
      { de: 'cliente', texto: 'Sí, perfecto' },
      { de: 'asistente', texto: 'Listo, quedó agendada. Te la recuerdo un día antes.' },
    ],
  },
];

/** «27999» → «$27.999», para los precios escritos en los textos de abajo. */
const pesos = (v: number) => `$${new Intl.NumberFormat('es-CO').format(v)}`;

/** Una pieza de «Un sistema, todo conectado». El icono es un dibujo propio de trazo 2. */
interface Pieza {
  titulo: string;
  texto: string;
  icono: 'caja' | 'inventario' | 'whatsapp' | 'factura';
}

const PIEZAS: Pieza[] = [
  {
    titulo: 'Caja y punto de venta',
    texto:
      'Cobras en efectivo, tarjeta o transferencia, divides cuentas y cierras la caja con el arqueo hecho.',
    icono: 'caja',
  },
  {
    titulo: 'Inventario que se descuenta solo',
    texto:
      'Cada venta resta lo que gastó. Ves qué se acaba, cuánto te cuesta cada producto y cuánto ganas.',
    icono: 'inventario',
  },
  {
    titulo: 'Asistente en tu WhatsApp',
    texto:
      'Contesta a cualquier hora, toma el pedido o la cita y lo deja en el sistema. Si hace falta una persona, te pasa el turno.',
    icono: 'whatsapp',
  },
  {
    titulo: 'Factura electrónica DIAN',
    texto:
      'Facturas desde el mismo cobro, con el CUFE y el QR. El comprador la recibe en su correo con tu marca.',
    icono: 'factura',
  },
];

/** Los oficios que no tienen captura propia en la portada: una fila cada uno. */
interface OficioFila {
  titulo: string;
  texto: string;
  /** Ruta interna; sin ella, el enlace va al WhatsApp comercial. */
  ruta?: string;
  enlace: string;
}

const OTROS_OFICIOS: OficioFila[] = [
  {
    titulo: 'Tecnología y celulares',
    texto:
      'Inventario por IMEI o serial, garantías, separados, servicio técnico y factura electrónica.',
    ruta: '/celulares',
    enlace: 'Ver EscalApp para tiendas de celulares',
  },
  {
    titulo: 'Gimnasios',
    texto: 'Miembros, membresías, pagos y asistencia. Te lo mostramos con tu propio gimnasio.',
    enlace: 'Pregúntanos por WhatsApp',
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
    mensual: 27999,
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
    mensual: 67999,
    que: 'Todo lo del Emprendedor y un asistente de IA que atiende tu WhatsApp.',
    incluye: [
      'Usuarios ilimitados y 2 cajas',
      'Contesta a cualquier hora, también con el local cerrado',
      'Toma el pedido o agenda la cita',
      '1.000 mensajes de WhatsApp al mes',
    ],
    codigo: 'AVANZADO',
  },
  {
    id: 'facturacion',
    nombre: 'Emprendedor + Facturación',
    mensual: TRAMOS_FE[0].base,
    desde: true,
    que: 'El sistema y la factura electrónica ante la DIAN, sin pagar por documento.',
    incluye: [
      `${TRAMOS_FE[0].nombre} al mes`,
      'Factura, tiquete POS y notas',
      'Paquetes de 5.500 y sin tope',
      'Con el asistente, $40.000 más al mes',
    ],
    codigo: TRAMOS_FE[0].codigoBase ?? 'EMPRENDEDOR_FE_2500',
  },
];

/**
 * La tabla de la Copa EscalApp. DE EJEMPLO: la página lo dice encima de la tabla. Cuando haya una
 * edición real, la tabla sale del portal de eventos y no de aquí.
 */
const CLASIFICACION_EJEMPLO = [
  { pos: 1, equipo: 'Cuy Gaming', ciudad: 'Pasto', ganadas: 14, puntos: 2140 },
  { pos: 2, equipo: 'Los del Anillo', ciudad: 'Ipiales', ganadas: 12, puntos: 1985 },
  { pos: 3, equipo: 'Laguna Clan', ciudad: 'Pasto', ganadas: 11, puntos: 1760 },
  { pos: 4, equipo: 'Morasurco', ciudad: 'Pasto', ganadas: 9, puntos: 1520 },
];

/**
 * La vista del panel de la portada: un día de ejemplo de un restaurante. Las cifras cuadran entre
 * sí (las ventas por hora suman las ventas del día) para que no parezca un tablero de relleno.
 */
const VENTAS_POR_HORA = [
  { hora: '11', valor: 82 },
  { hora: '12', valor: 214 },
  { hora: '13', valor: 268 },
  { hora: '14', valor: 131 },
  { hora: '15', valor: 46 },
  { hora: '16', valor: 38 },
  { hora: '17', valor: 72 },
  { hora: '18', valor: 158 },
  { hora: '19', valor: 236 },
  { hora: '20', valor: 189 },
];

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
 * Negocios reales que trabajan hoy con EscalApp (producción, 2026-10-26). Cada uno enlaza a lo que
 * su cliente ve: la carta virtual (restaurante) o su página para agendar (reserva). Logos en blanco
 * y negro, como sellos sobre negro: los envió el dueño el 2026-10-26 (Zona Burger es el que subió el
 * propio negocio). Sin logo, el nombre escrito: ICONIC no tiene, y Quesudas Yomi Yomi y Mi Dulce Nariño
 * aún no lo han dado. Fuera: negocios de prueba (10, 12), los inactivos (14) y los de módulos sin
 * desplegar (2, 7, 8).
 */
const CARTA = 'https://escalapp.cloud/restaurante/carta/';
const CLIENTES: Logo[] = [
  { nombre: 'Zona Burger', imagen: 'zona-burger.webp', url: `${CARTA}6`, insignia: true },
  { nombre: 'Zona Burger VIP', imagen: 'zona-burger-vip.webp', url: `${CARTA}27`, insignia: true },
  { nombre: 'El Callejero', imagen: 'el-callejero.webp', url: `${CARTA}13`, insignia: true },
  {
    nombre: "D'Alex Barber Studio",
    imagen: 'd-alex-barberia.webp',
    url: 'https://d-alex-barberia.escalapp.cloud',
    insignia: true,
  },
  { nombre: 'Quesudas Yomi Yomi', url: `${CARTA}28` },
  { nombre: 'ICONIC', url: `${CARTA}15` },
  { nombre: 'Mi Dulce Nariño', url: `${CARTA}29` },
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
  imports: [NgTemplateOutlet, RouterLink, TemaSelectorComponent, CicloSelectorComponent],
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

  protected readonly prueba = inject(PruebaGratisStore);

  /** El menú de la cabecera en un celular: ahí solo quedan a la vista «Entrar» y la prueba. */
  protected readonly menuAbierto = signal(false);

  protected readonly opciones = OPCIONES;
  protected readonly piezas = PIEZAS;
  protected readonly otrosOficios = OTROS_OFICIOS;
  protected readonly planes = PLANES_INICIO;
  protected readonly clasificacion = CLASIFICACION_EJEMPLO;

  /** Las barras de la vista del panel: alto en % del día más alto. */
  protected readonly ventasHora = (() => {
    const max = Math.max(...VENTAS_POR_HORA.map((v) => v.valor));
    return VENTAS_POR_HORA.map((v) => ({ ...v, alto: Math.round((v.valor / max) * 100) }));
  })();
  /** Las ventas del día, en miles: la suma de las barras. */
  protected readonly ventasDia = VENTAS_POR_HORA.reduce((t, v) => t + v.valor, 0);

  /** Mensual o anual; las tarjetas de planes cambian todas a la vez. */
  protected readonly ciclo = signal<Ciclo>('mensual');
  protected readonly sufijo = computed(() => sufijoCiclo(this.ciclo()));

  /** El portal de eventos (torneos). En producción, `eventos.escalapp.cloud`. */
  protected readonly eventosUrl = environment.eventosAppUrl;
  /** Apagados por ahora: el dueño está decidiendo si la franja de aliados va o no. */
  protected readonly aliados = ALIADOS;
  /**
   * Solo los que tienen logo: una fila de nombres escritos junto a logos se ve a medias. Cuando haya
   * más logos, esta franja pasa a ser un carrusel.
   */
  protected readonly clientes = CLIENTES.filter((c) => c.imagen);

  /**
   * El reloj del chat de las tarjetas: cada tic llega un mensaje. Nace en 1 para que el servidor (y
   * quien pide menos movimiento) vea el saludo y la primera respuesta, quietos.
   */
  private readonly pasoChat = signal(1);

  /** Para la barra legal del pie. */
  protected readonly anio = new Date().getFullYear();

  /** El WhatsApp comercial, el único canal real. El número vive en `environment`. */
  protected readonly whatsappContacto = `${environment.whatsappUrl}?text=${encodeURIComponent('Hola, quiero saber más de EscalApp para mi negocio')}`;

  constructor() {
    // En el constructor y no en `afterNextRender`: la ruta es `Prerender` y los rastreadores de
    // WhatsApp y Facebook no ejecutan JavaScript.
    this.seo.aplicar({
      titulo: 'EscalApp — el sistema para tu negocio, con un asistente en WhatsApp',
      descripcion:
        'Restaurantes, barberías, salones, spas y otros negocios de citas: el sistema para operarlos y un asistente que contesta tu WhatsApp. Prueba 30 días gratis, sin tarjeta.',
      ruta: '/',
    });
    this.aplicarDatosEstructurados();

    this.prueba.oficios.set(OFICIOS_INICIO);
    afterNextRender(() => {
      this.prueba.cargarOficios(OFICIOS_INICIO.map((o) => o.nombre));
      montarEntradas(this.destroyRef);
      this.arrancarChat();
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
   * ## Por qué aquí va `Organization` y no `SoftwareApplication`
   *
   * Esta página no enseña precios: reparte al visitante entre los dos motores, y el precio vive
   * en la página de cada uno. Declarar aquí una `Offer` sería una cifra que la página no muestra
   * —y una cifra más que se queda atrás cuando cambie la tarifa—. Lo que sí es de la portada, y
   * de ninguna otra, es **quién es EscalApp**: es el bloque del que Google saca el nombre y el
   * logotipo de la marca.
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
          image: this.seo.urlAbsoluta('/images/og-escalapp-marca.png'),
          description:
            'Software de gestión para restaurantes y negocios de citas, con un asistente de IA ' +
            'que atiende el WhatsApp del negocio.',
          areaServed: 'CO',
          sameAs: [environment.whatsappUrl],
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

  /**
   * Los mensajes que se ven ahora en el chat de una tarjeta: llegan de uno en uno, caben
   * `VENTANA_CHAT`, y los viejos se desvanecen según su `edad`. Al terminar la conversación se queda
   * dos tics a la vista, se borra entera (`sale`) y vuelve a empezar. La segunda tarjeta va un tic
   * por detrás para que las dos no hablen a la vez.
   */
  protected chatVisible(o: Opcion, desfase: number): MensajeVisible[] {
    const total = o.chat.length;
    const ciclo = total + 3;
    const p = (this.pasoChat() + ciclo - desfase) % ciclo;
    const sale = p >= total + 2;
    const llegados = sale ? total : Math.min(p + 1, total);
    const desde = Math.max(0, llegados - VENTANA_CHAT);
    return o.chat.slice(desde, llegados).map((m, k) => ({
      ...m,
      i: desde + k,
      edad: llegados - 1 - (desde + k),
      sale,
    }));
  }

  /**
   * Solo en el navegador y sin `prefers-reduced-motion`. El reloj no avanza con la pestaña oculta ni
   * con las tarjetas fuera de la pantalla: nadie lo ve y no tiene por qué gastar.
   */
  private arrancarChat(): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const reloj = window.setInterval(() => {
      if (document.hidden) return;
      const tarjetas = document.querySelector('.eleccion');
      const caja = tarjetas?.getBoundingClientRect();
      if (caja && (caja.bottom < 0 || caja.top > window.innerHeight)) return;
      this.pasoChat.update((n) => n + 1);
    }, RITMO_CHAT_MS);
    this.destroyRef.onDestroy(() => window.clearInterval(reloj));
  }

  /** Los recursos de la identidad Magma (`images/marca/magma/`): logo, isotipo y pulpo. */
  protected magma(archivo: string): string {
    return this.assets.getAssetPath(`marca/magma/${archivo}`);
  }

  protected logo(archivo: string): string {
    return this.assets.getAssetPath(`aliados/${archivo}`);
  }

  protected rutaImagen(nombre: string, ancho: 640 | 1280): string {
    return this.assets.getAssetPath(`producto/${nombre}-${ancho}.webp`);
  }

  protected rutaMovil(nombre: string): string {
    return this.assets.getAssetPath(`producto/${nombre}-movil-430.webp`);
  }

  /** Un precio mensual escrito en el ciclo elegido: «$27.999» o «$279.990». */
  protected precio(mensual: number): string {
    return pesos(precioDelCiclo(mensual, this.ciclo()));
  }

  /** La línea de debajo del precio: en mensual invita al año; en anual, lo que equivale. */
  protected notaCiclo(mensual: number): string {
    return this.ciclo() === 'anual'
      ? `Equivale a ${pesos(Math.round(precioAnual(mensual) / 12))} al mes. Ahorras ${pesos(mensual * 2)}.`
      : `O ${pesos(precioAnual(mensual))} al año, con 2 meses gratis.`;
  }

  /** «$1.434.000» para la cifra de ventas del día de la vista del panel (en miles). */
  protected miles(valor: number): string {
    return pesos(valor * 1000);
  }

  /** El WhatsApp comercial con el mensaje de un oficio sin página propia. */
  protected whatsappOficio(oficio: string): string {
    return `${environment.whatsappUrl}?text=${encodeURIComponent(`Hola, quiero ver EscalApp para mi negocio (${oficio.toLowerCase()})`)}`;
  }

  /** Sin oficio por defecto: la página habla de dos mundos, así que el visitante elige el suyo. */
  protected abrirPrueba(): void {
    this.prueba.abrir();
  }
}
