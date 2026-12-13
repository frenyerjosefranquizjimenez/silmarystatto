'use strict';
// Contenido inicial editable desde el panel. Los valores marcados como "PENDIENTE" deben
// ser confirmados por Silmarys: no se inventan precios, depósitos, horarios ni políticas.

const PENDING = '';

module.exports = {
  site: {
    brandName: 'SILMARYS FONTANILLA',
    studioName: 'MUSE TATTOO',
    logo: '',                     // logotipo opcional (se sube desde el panel); si está vacío se usa el nombre
    heroEyebrow: 'Irving, Texas · Dallas–Fort Worth',
    heroTitle: 'SILMARYS FONTANILLA',
    heroSubtitle: 'TATTOO ARTIST',
    heroPhrase: 'Líneas finas, detalle real y diseños hechos para ti. Arte en tu piel que se ve tan bien hoy como en diez años.',
    heroImage: '',
    ctaExplore: 'EXPLORAR TRABAJOS',
    ctaBook: 'RESERVAR MI CITA',
    aboutTitle: 'Sobre Silmarys',
    aboutText: 'Tatuadora en MUSE TATTOO, Irving, Texas. Fine line, realismo, black & grey, lettering y florales: cada pieza se diseña con calma y se tatúa con precisión, cuidando cada detalle.',
    aboutImage: '',
    customTitle: '¿TIENES UNA IDEA DE TATUAJE PERSONALIZADA?',
    customText: 'Cuéntame tu idea, sube tus referencias y te envío una cotización. Para diseños que necesitan evaluación, reviso tu solicitud y te propongo la fecha ideal.',
    promoTitle: 'Promociones activas',
    footerNote: '',
  },
  nav: [
    { label: 'Inicio', href: '/#inicio', visible: true },
    { label: 'Portafolio', href: '/#portafolio', visible: true },
    { label: 'Promociones', href: '/#promociones', visible: true, highlight: true },
    { label: 'Reservar cita', href: '/#reservar', visible: true },
    { label: 'Calendario', href: '/#calendario', visible: true },
    { label: 'Contacto', href: '/#contacto', visible: true },
  ],
  contact: {
    whatsapp: PENDING,            // número con código de país, ej. 1XXXXXXXXXX
    whatsappMessage: 'Hola Silmarys, quiero información sobre un tatuaje.',
    tiktok: PENDING,              // URL completa del perfil de TikTok
    instagram: 'https://www.instagram.com/musetatto_/',
    instagramHandle: '@musetatto_',
    email: PENDING,
    phone: PENDING,
    studioName: 'MUSE TATTOO',
    address: '3317 Finley Rd, Suite 212',
    city: 'Irving',
    region: 'TX',
    postalCode: PENDING,
    country: 'US',
    hoursText: PENDING,
  },
  booking: {
    slotInterval: 60,             // minutos entre horarios mostrados
    holdMinutes: 10,              // bloqueo temporal mientras el cliente completa la reserva
    minNoticeHours: 24,           // anticipación mínima para reservar online
    maxDaysAhead: 90,             // hasta cuántos días hacia adelante se puede reservar
    beneficiaryName: 'SILMARYS FONTANILLA',
    depositInstructions: PENDING, // texto adicional sobre el depósito (lo configura Silmarys)
    currency: 'USD',
  },
  // 0 = domingo … 6 = sábado. Desactivado hasta que Silmarys configure su horario real.
  schedule: {
    0: { enabled: false, start: '', end: '' },
    1: { enabled: false, start: '', end: '' },
    2: { enabled: false, start: '', end: '' },
    3: { enabled: false, start: '', end: '' },
    4: { enabled: false, start: '', end: '' },
    5: { enabled: false, start: '', end: '' },
    6: { enabled: false, start: '', end: '' },
  },
  policies: [
    { key: 'deposito', title: 'Condiciones del depósito', body: PENDING },
    { key: 'cancelaciones', title: 'Política de cancelaciones', body: PENDING },
    { key: 'reprogramacion', title: 'Reprogramación de citas', body: PENDING },
    { key: 'retrasos', title: 'Retrasos', body: PENDING },
    { key: 'reembolsos', title: 'Reembolsos', body: PENDING },
    { key: 'promociones', title: 'Condiciones de promociones', body: PENDING },
    { key: 'edad', title: 'Edad e identificación', body: PENDING },
  ],
  faq: [
    { q: '¿Cómo reservar?', a: 'Entra en “Reservar cita”, elige el servicio, la fecha y la hora disponibles, completa tus datos y envía tu solicitud. Recibirás un código y un enlace para seguir el estado de tu reserva y subir tu comprobante de depósito.' },
    { q: '¿Cómo funcionan los depósitos?', a: 'El monto del depósito aparece en el resumen de tu reserva. Todos los pagos deben enviarse a nombre de SILMARYS FONTANILLA y se verifican manualmente: tu cita queda confirmada solo cuando Silmarys comprueba que el dinero llegó a su cuenta. Subir una captura no confirma la cita por sí solo.' },
    { q: '¿Qué sucede si necesito cambiar mi cita?', a: 'Revisa la política de reprogramación más abajo y escríbele a Silmarys por WhatsApp con tu código de reserva.' },
    { q: '¿Qué diseños están disponibles?', a: 'Puedes elegir un diseño del catálogo Flash, aprovechar una promoción activa o solicitar un diseño personalizado con tus propias referencias.' },
    { q: '¿Cómo debo prepararme para mi tatuaje?', a: 'Descansa bien la noche anterior, come algo antes de tu cita, mantente hidratado/a y evita el alcohol las 24 horas previas. Usa ropa cómoda que deje accesible la zona a tatuar.' },
    { q: '¿Qué cuidados debo tener después?', a: 'Sigue las instrucciones de la sección “Cuidados del tatuaje” y las indicaciones que te dé Silmarys al terminar tu sesión.' },
  ],
  aftercare: {
    title: 'Cuidados del tatuaje',
    body: PENDING,
  },
  seo: {
    title: 'Silmarys Fontanilla | Tattoo Artist en Irving, TX — Fine Line y Realismo',
    description: 'Tatuajes fine line, realismo, black & grey, lettering y florales por Silmarys Fontanilla en MUSE TATTOO, Irving, Texas (Dallas–Fort Worth). Consulta promociones y reserva tu cita online.',
    ogImage: '',
  },
  services: [
    { slug: 'promocional', name: 'Tatuaje promocional', description: 'Elige una de las promociones activas.', duration_minutes: 60, deposit_amount: null, requires_review: 0, sort: 1 },
    { slug: 'personalizado', name: 'Diseño personalizado', description: 'Una pieza única creada a partir de tu idea. Silmarys revisa tu solicitud y te propone fecha y cotización.', duration_minutes: 120, deposit_amount: null, requires_review: 1, sort: 2 },
    { slug: 'flash', name: 'Diseño del catálogo Flash', description: 'Diseños listos para tatuar.', duration_minutes: 60, deposit_amount: null, requires_review: 0, sort: 3 },
    { slug: 'consulta', name: 'Consulta sobre un tatuaje', description: 'Resuelve dudas sobre tamaño, zona o estilo antes de decidirte.', duration_minutes: 30, deposit_amount: null, requires_review: 0, sort: 4 },
    { slug: 'continuacion', name: 'Continuación de un tatuaje', description: 'Siguiente sesión de una pieza que ya empezaste con Silmarys.', duration_minutes: 120, deposit_amount: null, requires_review: 0, sort: 5 },
  ],
  categories: ['Realismo', 'Fine Line', 'Black and Grey', 'Lettering', 'Flores', 'Diseños personalizados', 'Otros estilos'],
};
