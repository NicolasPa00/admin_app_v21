import type { PreguntaFrecuente } from './preguntas-frecuentes.component';

/**
 * Las preguntas frecuentes de cada landing (2026-11-13).
 *
 * ## Cómo se escriben
 *
 * - La PREGUNTA va como la teclea un dueño en Google («software para barbería con WhatsApp»,
 *   «cuánto cuesta»), no como la diríamos nosotros. Es lo que la empareja con la búsqueda.
 * - La RESPUESTA solo afirma lo que la página ya dice en otro sitio (planes, tabla comparativa,
 *   sección de mensajes). Una FAQ no es lugar para estrenar promesas: si el producto cambia, se
 *   cambia aquí Y en la página.
 * - Texto plano, sin marcado: el mismo texto va al JSON-LD (`FAQPage`).
 *
 * ⚠️ Los precios están escritos a mano, igual que en `PLANES` de cada landing y en `COMUNES` de
 * la portada. Al cambiar la tarifa hay que tocarlos aquí también.
 */

const PRUEBA: PreguntaFrecuente = {
  pregunta: '¿Puedo probar EscalApp gratis?',
  respuesta:
    'Sí. Tienes 30 días de prueba con el sistema completo. Te registras con tu cédula y tu correo, el negocio queda creado en un par de minutos y no pedimos tarjeta de crédito ni firmas contrato. Al terminar eliges el plan.',
};

const PRECIO: PreguntaFrecuente = {
  pregunta: '¿Cuánto cuesta EscalApp al mes?',
  respuesta:
    'Hay dos planes con el mismo precio para todos los oficios: Emprendedor, a $37.999 al mes, con el sistema completo, 8 usuarios y 1 caja; y Emprendedor con asistente, a $77.999 al mes, que suma el asistente de IA que contesta tu WhatsApp, 10 usuarios y 2 cajas.',
};

const MENSAJES: PreguntaFrecuente = {
  pregunta: '¿Los mensajes de WhatsApp tienen un costo adicional?',
  respuesta:
    'WhatsApp regala 1.000 mensajes al mes por número. Desde el mensaje 1.001, Meta cobra unos $2,54 por mensaje y lo carga directamente a tu tarjeta: nosotros no revendemos mensajes de Meta. Tu plan incluye además una bolsa del asistente que puedes ampliar cuando la necesites.',
};

const NUMERO: PreguntaFrecuente = {
  pregunta: '¿Tengo que cambiar mi número de WhatsApp?',
  respuesta:
    'No. Conectas el número de WhatsApp Business que ya usa tu negocio por la API oficial de WhatsApp Business (somos Proveedor de Tecnología de Meta), no con aplicaciones no oficiales que ponen en riesgo tu línea. Si no puedes conectarlo solo, lo hacemos contigo.',
};

const ASISTENTE_PERSONA: PreguntaFrecuente = {
  pregunta: '¿Qué pasa si el asistente no sabe responder algo?',
  respuesta:
    'Te pasa la conversación en vez de inventarse una respuesta. Ves y contestas todas las conversaciones desde el sistema, así que puedes tomar cualquier chat cuando quieras.',
};

const DISPOSITIVOS: PreguntaFrecuente = {
  pregunta: '¿Necesito instalar algo o comprar un equipo especial?',
  respuesta:
    'No. EscalApp funciona en el navegador del celular, la tablet o el computador que ya tienes. Cada persona de tu equipo entra con su propio usuario y sus permisos.',
};

const FACTURA: PreguntaFrecuente = {
  pregunta: '¿EscalApp emite factura electrónica ante la DIAN?',
  respuesta:
    'Sí, como complemento del plan. El certificado digital que exige la DIAN va incluido, y el precio total al mes depende de cuántos documentos emitas: en la sección de precios lo calculas antes de contratar.',
};

/** La portada: lo que vale para cualquier oficio. */
export const PREGUNTAS_INICIO: PreguntaFrecuente[] = [
  {
    pregunta: '¿Qué es EscalApp?',
    respuesta:
      'EscalApp es un software en la nube para operar restaurantes, negocios de citas (barberías, salones de belleza, spas, centros de estética, consultorios, hospedaje) y tiendas de celulares en Colombia, con un asistente de IA que contesta el WhatsApp del negocio y deja el pedido o la cita directamente en el sistema.',
  },
  {
    pregunta: '¿Para qué tipos de negocio sirve?',
    respuesta:
      'Para restaurantes, comidas rápidas, cafeterías y bares; para negocios que trabajan con citas, como barberías, salones de belleza, spas, centros de estética, estudios de tatuajes, cuidado de mascotas, consultorios y hospedaje; y para tiendas de celulares y servicio técnico.',
  },
  {
    pregunta: '¿Cómo funciona el asistente de WhatsApp?',
    respuesta:
      'Contesta a tus clientes al instante y a cualquier hora, también con el negocio cerrado. En un restaurante toma el pedido completo con tu carta y lo deja en tu caja; en un negocio de citas ofrece las horas libres de cada profesional y deja la cita en la agenda. Viene en el plan Emprendedor con asistente.',
  },
  PRUEBA,
  PRECIO,
  NUMERO,
  MENSAJES,
  DISPOSITIVOS,
];

export const PREGUNTAS_RESTAURANTES: PreguntaFrecuente[] = [
  {
    pregunta: '¿Qué incluye el software para restaurantes?',
    respuesta:
      'Pedidos y punto de venta, mesas y comandas, pantalla de cocina, caja con varios medios de pago, carta digital con QR, domicilios con precio por barrio, inventario con recetas y proveedores, costo y ganancia de cada producto, tiqueteras y fiado de clientes, y reportes de ventas, impuestos y domicilios.',
  },
  {
    pregunta: '¿Cómo recibe pedidos por WhatsApp el asistente?',
    respuesta:
      'El asistente contesta al cliente con tu carta, arma el pedido completo, pregunta si es a domicilio o para recoger y lo deja en tu caja, sin que nadie lo copie a mano. Cuando el pedido está listo, le avisa al cliente por WhatsApp.',
  },
  {
    pregunta: '¿Tengo que escribir mi carta a mano?',
    respuesta:
      'No. Subes la carta en PDF o en fotos y la IA la convierte en categorías y productos con sus precios. Antes de guardarla la revisas y corriges lo que haga falta.',
  },
  {
    pregunta: '¿Sirve para comidas rápidas, cafeterías y bares?',
    respuesta:
      'Sí. El mismo sistema sirve para restaurantes a la mesa, comidas rápidas con domicilios, cafeterías y bares: usas las partes que tu negocio necesita (mesas, cocina, domicilios o mostrador).',
  },
  PRUEBA,
  PRECIO,
  NUMERO,
  MENSAJES,
  FACTURA,
  ASISTENTE_PERSONA,
];

export const PREGUNTAS_RESERVAS: PreguntaFrecuente[] = [
  {
    pregunta: '¿Qué negocios de citas pueden usar EscalApp?',
    respuesta:
      'Barberías, salones de belleza, spas, centros de estética, estudios de tatuajes y perforaciones, cuidado de mascotas, consultorios y hospedaje. Cada oficio trae lo suyo: agenda por barbero, cabinas en el spa, servicios a cotizar en tatuajes o reservas por noches sincronizadas con Airbnb y Booking.',
  },
  {
    pregunta: '¿Cómo agenda citas el asistente por WhatsApp?',
    respuesta:
      'El cliente escribe a tu WhatsApp, el asistente le ofrece las horas libres de cada profesional y deja la cita en tu agenda. Un día antes le manda el recordatorio por WhatsApp, a cualquier hora y también con el negocio cerrado.',
  },
  {
    pregunta: '¿Mis clientes pueden agendar solos sin escribirme?',
    respuesta:
      'Sí. Tu negocio tiene una página propia donde los clientes eligen servicio, profesional y hora, y agendan solos. Puedes pedir un abono para asegurar la cita.',
  },
  {
    pregunta: '¿Puedo llevar la agenda de varios profesionales?',
    respuesta:
      'Sí. La agenda va por profesional, cada uno con sus horarios y sus servicios. En un spa o un centro de estética, además, no se ofrece una hora si no hay cabina libre.',
  },
  PRUEBA,
  PRECIO,
  NUMERO,
  MENSAJES,
  FACTURA,
  ASISTENTE_PERSONA,
];

export const PREGUNTAS_CELULARES: PreguntaFrecuente[] = [
  {
    pregunta: '¿Cómo lleva el inventario de celulares por IMEI?',
    respuesta:
      'Cada equipo queda registrado con su IMEI, su condición (nuevo, usado o reacondicionado) y su precio. Los accesorios y repuestos se llevan por cantidad.',
  },
  {
    pregunta: '¿La factura electrónica sale con el IMEI y el IVA correcto?',
    respuesta:
      'Sí. La factura lleva el IMEI en la descripción y calcula el IVA solo: los celulares de hasta 22 UVT van excluidos y los accesorios y reparaciones, al 19 %. EscalApp te ayuda a cumplir, pero no es asesoría legal ni contable.',
  },
  {
    pregunta: '¿Calcula la garantía legal de cada equipo?',
    respuesta:
      'Sí. La garantía mínima, 1 año para equipos nuevos y 3 meses para usados, se calcula sola y queda impresa en el certificado de la venta.',
  },
  {
    pregunta: '¿Puedo manejar apartados y servicio técnico?',
    respuesta:
      'Sí. Registras los apartados con sus abonos y el sistema te avisa cuando vencen. En servicio técnico haces la orden de recepción con la constancia del estado del equipo y le avisas al cliente por WhatsApp cuando está listo.',
  },
  PRUEBA,
  PRECIO,
  NUMERO,
  MENSAJES,
];
