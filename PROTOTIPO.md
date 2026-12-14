# Prototipo completo — Plataforma "SILMARYS FONTANILLA · MUSE TATTOO"

Plano de toda la página y del sistema que hay detrás, escrito para poder **crear otra igual o parecida** más adelante (para otra artista, otro estudio u otro negocio de citas).

> **La copia exacta ya existe:** es este repositorio. Si quieres la misma página para otro negocio, lo más rápido y seguro es **duplicar el repositorio** y cambiar los textos, colores y fotos (ver la sección 14). Este documento explica *qué hay y cómo funciona* para que no se escape nada al rehacerla o adaptarla.

---

## Índice

1. [Resumen en una página](#1-resumen-en-una-página)
2. [Tecnología y estructura de carpetas](#2-tecnología-y-estructura-de-carpetas)
3. [Identidad visual (colores, letras, botones)](#3-identidad-visual)
4. [Página pública: secciones en orden](#4-página-pública-secciones-en-orden)
5. [Asistente de reserva (paso a paso)](#5-asistente-de-reserva)
6. [Página privada del cliente "Mi reserva"](#6-página-privada-del-cliente-mi-reserva)
7. [Widget flotante de mensajes](#7-widget-flotante-de-mensajes)
8. [Panel de administración](#8-panel-de-administración)
9. [Reglas del negocio (estados, pagos, agenda)](#9-reglas-del-negocio)
10. [Correos y avisos automáticos](#10-correos-y-avisos-automáticos)
11. [Base de datos (tablas)](#11-base-de-datos)
12. [API (todas las rutas)](#12-api-todas-las-rutas)
13. [Seguridad, SEO y rendimiento](#13-seguridad-seo-y-rendimiento)
14. [Cómo reutilizarla para otro negocio](#14-cómo-reutilizarla-para-otro-negocio)
15. [Configuración, publicación y pruebas](#15-configuración-publicación-y-pruebas)
16. [Datos pendientes de confirmar](#16-datos-pendientes-de-confirmar)

---

## 1. Resumen en una página

| Parte | Para quién | Dirección | Qué hace |
|---|---|---|---|
| **Web pública** | Clientes | `/` (y `/portafolio`, `/reservar`, etc.) | Portada, promociones, portafolio, flash, diseño personalizado, reserva online, calendario de disponibilidad, pagos, preguntas, cuidados, políticas y contacto |
| **Mi reserva** | Cada cliente (enlace privado) | `/reserva/CODIGO?t=TOKEN` | Ver el estado de su cita, aprobar el diseño, aceptar el presupuesto, confirmar la fecha, pagar o subir comprobante, chatear, cancelar |
| **Widget de mensajes** | Clientes | Botón flotante en la web | Ver y responder los mensajes de la artista sin abrir el enlace |
| **Panel** | Artista y equipo | `/admin` | Dashboard, solicitudes, calendario, diseños, clientes (CRM), mensajes, pagos, promociones por correo, notificaciones y configuración de todo el contenido |
| **Baja de correos** | Suscriptores | `/baja` | Darse de baja de las promociones por correo |

**Flujo principal:** el cliente reserva → recibe un código y un enlace privado → la artista revisa (y si hace falta envía diseño y presupuesto) → el cliente aprueba → paga el depósito (tarjeta con Stripe o transferencia con comprobante) → la artista verifica → la cita queda **confirmada** → recordatorios 48 h y 24 h antes.

**Regla de oro de la marca:** *todos los pagos deben ir a nombre de SILMARYS FONTANILLA y se verifican manualmente; subir una captura NO confirma la cita.*

---

## 2. Tecnología y estructura de carpetas

- **Servidor:** Node.js ≥ 22.13 + Express 5. Base de datos SQLite integrada en Node (`node:sqlite`, modo WAL). Sin frameworks de frontend: HTML + CSS + JavaScript puro.
- **Dependencias:** `express`, `multer` (subida de archivos), `nodemailer` (correo), `compression`. Opcional: `sharp` (optimiza fotos a WEBP y crea miniaturas).
- **Pagos:** Stripe Checkout por API REST (sin librería), con webhook firmado.
- **Comandos:** `npm start`, `npm run dev`, `npm run create-admin`, `npm run backup`, `npm test`.

```
├─ server/
│  ├─ index.js          arranque, cabeceras de seguridad, rutas de páginas, /baja, robots, sitemap
│  ├─ config.js         variables de entorno (.env)
│  ├─ defaults.js       contenido inicial (textos, menú, servicios, políticas, FAQ, SEO)
│  ├─ seed.js           primera carga: contenido, servicios, categorías, 8 fotos, 2 promos
│  ├─ db.js             tablas, migraciones, ajustes (settings), auditoría
│  ├─ content.js        datos públicos de la web (promos vigentes/próximas, etc.)
│  ├─ render.js         pinta el HTML en el servidor (SEO, Open Graph, JSON-LD)
│  ├─ availability.js   motor de agenda (horario, descansos, bloqueos, apartados)
│  ├─ bookings.js       crear/cancelar/reprogramar citas, pagos, vista del cliente
│  ├─ workflow.js       flujo diseño → presupuesto → fecha → depósito → confirmada
│  ├─ stripe.js         Checkout + verificación de firma del webhook
│  ├─ notify.js         correos y WhatsApp, plantillas, recordatorios
│  ├─ campaigns.js      lista de correos, campañas, baja con enlace firmado
│  ├─ auth.js           contraseñas (scrypt), sesiones, roles, límites de intentos
│  ├─ uploads.js        validación de archivos por firma binaria, fotos públicas/privadas
│  ├─ backup.js         copias de seguridad diarias de la base de datos
│  ├─ util.js           validaciones, fechas, dinero, errores
│  └─ routes/public.js · routes/admin.js   API
├─ public/
│  ├─ index.html        plantilla de la web (con marcadores {{...}})
│  ├─ reserva.html      página "Mi reserva"
│  ├─ 404.html
│  ├─ css/site.css      estilos de la web y de "Mi reserva"
│  ├─ js/site.js        lógica de la web (reserva, calendario, galería, widget)
│  ├─ js/manage.js      lógica de "Mi reserva"
│  ├─ admin/index.html · admin.css · admin.js   panel completo
│  └─ img/favicon.svg · apple-touch-icon.png
├─ seed-images/         fotos iniciales (portada, 8 trabajos, flyer del curso)
├─ scripts/             create-admin.js, backup.js
├─ tests/               flows.test.js, workflow.test.js (31 pruebas)
├─ data/                (se crea solo) app.db, uploads/public, uploads/private, backups
├─ .env.example · render.yaml · README.md · DESPLIEGUE-HOSTINGER.md
```

---

## 3. Identidad visual

**Estilo:** negro profundo + rosa empolvado / rose gold + crema. Elegante, oscuro, con brillos suaves rosados y efecto "vidrio".

### Colores (variables CSS)

| Variable | Valor | Uso |
|---|---|---|
| `--bg` | `#0b0909` | fondo principal |
| `--bg-2` | `#110d0d` | fondo de secciones alternas |
| `--surface` / `--surface-2` | `#171213` / `#201819` | tarjetas |
| `--line` / `--line-strong` | `rgba(227,188,182,.16)` / `.32` | bordes |
| `--rose` | `#c99391` | color de marca |
| `--rose-light` / `--rose-pale` / `--rose-deep` | `#e3bcb6` / `#f3e0db` / `#8f6b6b` | variantes |
| `--rose-grad` | `linear-gradient(135deg, #ecc8bd 0%, #d6a79d 38%, #c99391 62%, #9b706e 100%)` | botones principales, títulos dorados |
| `--text` / `--muted` / `--dim` | `#f3e9e6` / `#b5a6a6` / `#6f6363` | textos |
| `--ok` / `--busy` / `--na` | `#9fd3b0` / `#d98a86` / `#3a3132` | disponible / ocupado / no disponible |
| texto sobre botón rosa | `#2a1716` | |

Radios: `18px` (tarjetas), `12px` (campos), botones en píldora (`999px`). Sombra: `0 20px 60px rgba(0,0,0,.45)`. Altura de la barra superior: 68 px (62 px en móvil).

### Tipografía (Google Fonts)

- **Títulos:** *Playfair Display* (500/600/700, y cursiva 500 para la frase del hero).
- **Texto, menús y botones:** *Montserrat* (400/500/600/700).
- "Eyebrow" (texto pequeño sobre títulos): 0.74 rem, mayúsculas, espaciado 0.28 em, color rosa.
- `h2`: `clamp(2rem, 5vw, 3.2rem)`. Título del hero: `clamp(2.6rem, 7.4vw, 5.6rem)` con degradado rosa.

### Componentes reutilizables

- **Botones:** `.btn--rose` (degradado, sombra rosada, sube 2 px al pasar el ratón), `.btn--ghost` (transparente con borde), `.btn--sm`, `.btn--block`. Altura 52 px, mayúsculas, espaciado 0.16 em.
- **Tarjeta vidrio** `.glass`: degradado blanco muy suave + borde + desenfoque.
- **Animación de entrada** `.reveal`: aparece subiendo 22 px al hacer scroll (se desactiva con "reducir movimiento").
- **Estados** `.status-pill`: píldora con punto de color (amarillo = pendiente, verde = confirmada, rojo = cancelada).
- **Avisos** `.notice`, `.notice--warn`, `.notice--err`, `.notice--ok`.
- **Acordeón** `.acc` (preguntas y políticas), **modal**, **toast** (mensaje flotante abajo), **spinner**.
- **Logotipo:** si no se sube uno, se muestra un **monograma circular** con las iniciales ("SF"). Favicon: círculo negro con anillo y "SF" en degradado rosa.

### Puntos de corte (responsive, mobile-first)

| Ancho | Cambio |
|---|---|
| ≤ 1240 px | menú más compacto |
| ≤ 1100 px | aparece el botón hamburguesa; el menú se abre a pantalla completa con letras grandes en serif |
| ≤ 960 px | columnas pasan a una; aparece la **barra fija inferior** "Reservar cita" + WhatsApp; el widget de mensajes sube |
| ≤ 760 px | hero con texto abajo; galería en 2 columnas; formularios en 1 columna; pasos del asistente solo muestran el actual |

---

## 4. Página pública: secciones en orden

Una sola página larga con anclas. También responde en URLs limpias (`/portafolio`, `/promociones`, `/reservar`, `/calendario`, `/flash`, `/diseno-personalizado`, `/preguntas-frecuentes`, `/cuidados`, `/politicas`, `/contacto`), que hacen scroll a su sección. Todo el contenido se edita desde el panel.

**Barra superior (fija):** monograma o logo + nombre de la marca · menú (Inicio, Portafolio, Promociones con un punto brillante, Reservar cita, Calendario, Contacto; editable) · botón "Reservar". Se vuelve opaca con desenfoque al bajar 30 px y resalta la sección visible.

1. **Hero / portada** (`#inicio`): foto a pantalla completa con zoom lento (14 s) y sombreado oscuro con tinte rosa.
   - Textos: *Irving, Texas · Dallas–Fort Worth* / **SILMARYS FONTANILLA** / TATTOO ARTIST / frase en cursiva "Líneas finas, detalle real y diseños hechos para ti…".
   - Botones **EXPLORAR TRABAJOS** y **RESERVAR MI CITA**; enlace "Ver mi reserva" si el dispositivo ya tiene reservas; indicador de scroll animado.
2. **Promociones** (`#promociones`): tarjetas con imagen, etiqueta, título, precio promocional y precio anterior tachado, vigencia ("Cada martes", "Días 1, 15 de cada mes", "Válida hasta…"), descripción y un desplegable "Diseños y condiciones". El botón dice "Reservar esta promo" o "Más información" (WhatsApp/Instagram).
   - Subsección **Próximamente**, con un bloque de fecha (día grande y mes).
   - Si no hay promociones: un mensaje vacío con botones de reservar y WhatsApp.
3. **Portafolio** (`#portafolio`): filtros por estilo en píldoras (Todos, Realismo, Fine Line, Black and Grey, Lettering, Flores, Diseños personalizados, Otros estilos; solo las que tienen fotos).
   - Galería tipo mosaico (3 columnas, 2 en móvil). Al pasar el ratón: zoom y pie con estilo y título.
   - **Visor** a pantalla completa: flechas, teclado ← →, deslizar en móvil, Esc para cerrar.
   - Botón "Quiero un tatuaje así".
4. **Sobre Silmarys** (`#sobre`): foto con forma de arco y texto editable, más 3 viñetas: estilos, ubicación en DFW y reserva online con depósito verificado.
5. **Catálogo Flash** (`#flash`): tarjetas con fondo claro, etiqueta "Disponible / Exclusivo / Reservado", tamaño, precio (con precio promo) y botón "Solicitar", que abre la reserva con ese diseño. Los reservados se ven en gris.
6. **Diseño personalizado** (`#diseno-personalizado`): recuadro central con título "¿TIENES UNA IDEA DE TATUAJE PERSONALIZADA?", texto y botones Solicitar cotización / WhatsApp / TikTok.
7. **Reserva tu cita** (`#reservar`): el asistente paso a paso (sección 5).
8. **Calendario** (`#calendario`): mes con días en verde (disponible), rojo (ocupado) y gris (no disponible).
   - Al elegir un día se ven sus horarios; tocar uno libre abre la reserva con esa fecha y hora.
   - Lista lateral con las "Próximas fechas disponibles".
   - Por privacidad no se muestra quién reservó.
9. **Advertencia de pagos** (`#pagos`): recuadro con borde rosa, etiqueta "IMPORTANTE" y el título **TODOS LOS PAGOS DEBEN SER VERIFICADOS**.
   - Lleva el nombre exacto del beneficiario subrayado y los métodos de pago activos (p. ej. Zelle con sus datos).
10. **Preguntas frecuentes + Cuidados del tatuaje** (`#preguntas-frecuentes`, `#cuidados`): acordeón de 6 preguntas y recuadro fijo de cuidados.
11. **Políticas de reserva** (`#politicas`): acordeón en cuadrícula con Depósito, Cancelaciones, Reprogramación, Retrasos, Reembolsos, Promociones y Edad e identificación. Mientras estén vacías dicen "Silmarys está terminando de redactar esta sección…".
12. **Contacto** (`#contacto`): dirección del estudio, horario, enlaces (WhatsApp, TikTok, Instagram, correo, teléfono, "Cómo llegar" con Google Maps).
    - El mapa se carga solo al tocar "Ver mapa del estudio", para que la página sea más rápida; va en escala de grises.
13. **Pie de página:** marca, dirección, enlaces (Políticas, Preguntas, Cuidados, Contacto) y © año automático.

**Extras globales:**
- Barra fija inferior en móvil, que aparece después del hero.
- Botón flotante de mensajes (sección 7).
- Enlace "Saltar al contenido" para accesibilidad.
- La página recarga los datos al volver a la pestaña.

---

## 5. Asistente de reserva

Indicador de pasos numerados arriba (✓ en los completados, el actual en rosa).

**Servicios iniciales** (editables):

| Servicio | Duración | ¿Revisión previa? |
|---|---|---|
| Tatuaje promocional (elige una promo activa) | 60 min | No |
| Diseño personalizado | 120 min | **Sí** |
| Diseño del catálogo Flash (elige el diseño) | 60 min | No |
| Consulta sobre un tatuaje | 30 min | No |
| Continuación de un tatuaje | 120 min | No |

El depósito de cada servicio queda **por configurar** (vacío = por confirmar, 0 = sin depósito).

**Pasos con fecha** (servicios sin revisión): Servicio → Fecha → Hora → Tus datos → Resumen → Pago.
**Pasos sin fecha** (diseño personalizado): Servicio → Tus datos → Resumen → Enviado. La artista propone la fecha después.

1. **Servicio:** tarjetas tipo opción con nombre, descripción y depósito o "Requiere revisión previa". Promocional y Flash abren una sub-elección.
2. **Fecha:** el mismo calendario, solo con días libres.
3. **Hora:** botones con las horas de inicio que caben según la duración del servicio. Al elegir una, **se aparta 10 minutos** con una cuenta atrás visible que se vuelve roja con menos de 2 minutos. Si expira, vuelve a elegir hora.
4. **Tus datos:**
   - Obligatorios: nombre y apellido, teléfono (WhatsApp), correo.
   - Opcionales: estilo (Fine line, Minimalista, Realismo, Black and grey, Lettering, Floral, Tinta roja / color, Retrato, Otro), tamaño (Mini hasta 5 cm … Extra grande / varias sesiones, No estoy segura/o), parte del cuerpo (con sugerencias), presupuesto, idea (obligatoria en personalizado), **hasta 5 fotos** de referencia (JPG/PNG/WEBP/HEIC, 10 MB c/u) con miniaturas.
   - En el diseño personalizado también se pide fecha y horario preferidos.
   - Incluye un campo oculto anti-spam ("honeypot").
5. **Resumen:** tabla con todo, el depósito requerido, el recuadro "TODOS LOS PAGOS DEBEN SER VERIFICADOS" y la casilla obligatoria "He leído y acepto las políticas de reserva" (abre las políticas en un modal).
6. **Listo:**
   - Ícono ✓ animado, **código de reserva** (p. ej. `SF-AB12CD`) y estado.
   - Instrucciones del depósito con métodos de pago y formulario para **subir el comprobante** (imagen o PDF).
   - Enlace privado con botón Copiar, botones "Ver mi reserva" y "Hacer otra reserva".
   - La reserva se guarda en el dispositivo (localStorage `sf_bookings`).

Si alguien ocupa el horario mientras tanto, el servidor responde "Ese horario ya fue reservado por otra persona" y devuelve al paso Hora.

---

## 6. Página privada del cliente "Mi reserva"

`/reserva/CODIGO?t=TOKEN`. No se indexa en Google ni envía el enlace a otras webs.

- **Encabezado:** "Nombre, este es el estado de tu cita", el código, el estado y el estado del pago.
- **Barra de progreso:** Solicitud → Diseño → Presupuesto → Fecha → Depósito → Confirmada (solo los pasos que aplican).
- **Aviso del siguiente paso**, con textos según el estado. Ejemplos: "Tienes un diseño por revisar…", "Último paso: paga el depósito…", "¡Tu cita está confirmada! Te enviaremos un recordatorio 24 horas antes."
- **Diseño propuesto:** imagen o PDF, que se descarga con el token en la cabecera y nunca en la URL. Botones **Aprobar diseño** / **Pedir cambios**; este último abre un modal con comentario.
- **Presupuesto:** precio final, depósito (fijo o % del total), duración, pagado, saldo pendiente y nota. Botón **Aceptar presupuesto**.
- **Fecha:** fecha y hora, apartadas para el cliente, con el botón **Confirmar fecha**.
- **Pago:**
  - el recuadro de advertencia;
  - el botón **"Pagar depósito con tarjeta · $X"** (Stripe), si está configurado;
  - y/o los métodos de pago con el formulario de comprobante (archivo, método, nota).
  - Al volver de Stripe: avisos "Estamos recibiendo la confirmación…" o "El pago no se completó".
- **Detalles de tu solicitud** (desplegable): servicio, promo, flash, estilo, tamaño, zona, presupuesto, fecha preferida, número de referencias y comprobantes, contacto, idea y fecha de solicitud.
- **Mensajes con la artista:** chat (cliente a la derecha en rosa), botón "📎 Subir más referencias" y envío. Se actualiza solo cada 8 s y avisa "Nuevo mensaje de…".
- **Botones:** "Cancelar cita" (si aún se puede) y "Escribir por WhatsApp" con el código ya escrito.
- **Nota final:** "Este enlace es privado: no lo compartas."

---

## 7. Widget flotante de mensajes

- Botón circular abajo a la derecha. Se vuelve rosa con un contador rojo ("1", …, "9+") cuando hay mensajes nuevos de la artista.
- Identifica al cliente por las reservas guardadas en ese dispositivo y consulta hasta 5 reservas cada 10 s mientras la pestaña está visible.
- El panel muestra:
  - un selector de reserva, si hay varias;
  - la conversación;
  - un cuadro para responder (conserva lo escrito aunque lleguen mensajes nuevos);
  - los enlaces "Ver mi reserva completa" y "Añadir otra reserva".
- **Dispositivo nuevo:** formulario con código + correo o teléfono de la reserva, que recupera el acceso. El código no distingue mayúsculas y el teléfono se compara por los últimos 10 dígitos.
- Al abrir la conversación, los mensajes se marcan como leídos.

---

## 8. Panel de administración

`/admin`, sin indexar. Menú lateral en computadora; en móvil, barra inferior de pestañas (Inicio, Solicitudes, Agenda, Mensajes, Más) con contadores.

**Acceso:**
- correo + contraseña (mínimo 10 caracteres con letras y números);
- "Olvidé mi contraseña", que envía un enlace por correo de un solo uso;
- bloqueo tras 6 intentos en 15 min;
- sesión de 7 días.

**Roles:**
- **Propietaria** (todo).
- **Equipo**: no puede tocar configuración, contenido, horario, usuarios, respaldos, auditoría ni promociones por correo.

| Sección | Qué incluye |
|---|---|
| **Dashboard** | Tarjetas: nuevas solicitudes, en proceso, esperando depósito, confirmadas, ingresos del mes, pagos por verificar, mensajes sin leer, clientes. Gráficos de barras: ingresos de los últimos 6 meses y solicitudes vs. confirmadas por mes. Listas: citas de hoy, próximas citas, comprobantes por verificar, saldos pendientes, promociones activas, actividad reciente. Estado de Stripe y del correo. |
| **Solicitudes / Citas** | Búsqueda (nombre, teléfono, correo, código), filtros por estado, orden por fecha. **+ Nueva cita manual**: cliente, servicio, fecha y horarios libres, duración, depósito, estado inicial, "forzar fuera de horario" y aviso al cliente. |
| **Ficha de cita** (`#/cita/ID`) | Datos del cliente, idea y fotos de referencia (ampliables). Bloque **"Propuesta y aprobaciones del cliente"**: marcar en revisión, **subir diseño** (imagen/PDF hasta 15 MB, con nota y nuevas versiones), **enviar presupuesto** (precio final, depósito fijo o %, duración, nota y opción de proponer fecha), **proponer fecha** con selector de horarios libres, **pedir cambios** al cliente, aprobación rápida (fecha + depósito) o **rechazar** con motivo. Pagos: comprobantes, **Verificar pago** (exige marcar "comprobé que el dinero llegó a mi cuenta a nombre de…"), rechazar pago con motivo, registrar pagos extra (pago final, propina) e historial. Acciones: reprogramar, cancelar (con motivo), marcar realizada / no asistió, confirmar sin depósito, copiar el enlace del cliente, WhatsApp. Mensajes con el cliente, notas privadas e historial de actividad. |
| **Calendario** | Vistas de **día, semana y mes** con las citas por color de estado. Bloquear días completos, rangos (vacaciones) u horas, con motivo privado; avisa si hay citas en ese rango. |
| **Diseños** | Todos los diseños enviados, con pestañas Vigentes, Esperando al cliente, Cambios pedidos y Aprobados. |
| **Clientes (CRM)** | Lista agrupada por correo/teléfono con número de sesiones, última cita, próxima cita y saldo. Filtros: con cita próxima, con saldo, recurrentes (2+ sesiones). **Exportar CSV**. Ficha con historial de citas, pagos, diseños y **notas privadas** (alergias, preferencias, piel…). |
| **Mensajes** | Todas las conversaciones, la más reciente arriba, con el número de mensajes sin leer de cada cliente. |
| **Pagos** | Pendientes de verificar, saldos pendientes, pagos realizados (incluidos los de Stripe con su referencia) e historial de verificaciones. |
| **Promociones por correo** (propietaria) | Contadores (activos, dados de baja, campañas). Editor: asunto, título, mensaje, fecha límite y botón opcional "Reservar mi cita". **Vista previa** computadora/celular, **enviarme una prueba**, **enviar a N correos** con confirmación, barra de progreso e historial. Lista de correos (se llena sola con los clientes) con búsqueda, quitar y añadir a mano. |
| **Notificaciones** | Avisos dentro del panel y registro de correos y WhatsApp enviados a clientes, con su estado (enviado, falló, no configurado). |
| **Configuración** | Ver la tabla siguiente. |

**Subpáginas de Configuración:**

| Subpágina | Qué se edita |
|---|---|
| Promociones | Título, etiqueta, descripción, diseños participantes, condiciones e imagen. Precio anterior y promocional. Fecha de inicio y vencimiento. Repetición: ninguna, semanal (días de la semana) o mensual (días del mes). Activa y "se puede reservar online". Ordenar. |
| Portafolio | Subir varias fotos (se optimizan y se les quita el GPS/EXIF). Título, categoría, destacada y orden. Crear, renombrar o eliminar categorías. |
| Catálogo Flash | Nombre, imagen, precio, precio promo, tamaño, exclusivo (se tatúa una sola vez) y estado disponible/reservado. |
| Servicios | Nombre, descripción, duración, depósito y si requiere revisión. Se pueden desactivar, no eliminar. |
| Horario | Días laborales con hora de inicio y fin y descanso (p. ej. almuerzo). Reglas: intervalo entre horarios (60 min), apartado al reservar (10 min), anticipación mínima (24 h) y reservar hasta (90 días). |
| Textos, fotos y menú | Nombre de la marca y del estudio. Logotipo. Textos del hero (eyebrow, título, subtítulo, frase, 2 botones). Foto de portada, foto "Sobre mí" e imagen para redes. Textos "Sobre mí" y de diseño personalizado. Título de promociones. Menú (etiqueta, destino, visible, destacado). |
| Contacto y SEO | WhatsApp y su mensaje inicial, Instagram (enlace y usuario), TikTok, correo y teléfono públicos, dirección, ciudad, estado, código postal, país y texto de horario. Título SEO y descripción para Google. |
| Pagos, políticas y FAQ | Nombre exacto del beneficiario, instrucciones del depósito, métodos de pago, las 7 políticas, preguntas frecuentes y cuidados del tatuaje. |
| Usuarios, seguridad y respaldos | Cambiar contraseña (cierra las otras sesiones). Crear o eliminar usuarios con rol. Copias de seguridad (crear ahora, descargar; automáticas diarias, se guardan 14). Registro de actividad administrativa. |
| Integraciones | Estado de Correo SMTP, WhatsApp Cloud API y Stripe (modo PRUEBA o REAL). |

---

## 9. Reglas del negocio

### Estados de la cita

| Clave | Texto | Ocupa horario |
|---|---|---|
| `pending_review` | Nueva solicitud | sí |
| `in_review` | En revisión | sí |
| `design_pending` | Diseño por aprobar | sí |
| `quote_sent` | Presupuesto enviado | sí |
| `awaiting_deposit` | Pendiente de depósito | sí |
| `confirmed` | Confirmada | sí |
| `completed` | Realizada | no |
| `cancelled` / `rejected` / `no_show` | Cancelada / Rechazada / No asistió | no |

**Recálculo automático:** después de cada acción, el sistema mira qué falta, en este orden:
1. Diseño enviado → `design_pending`; cambios pedidos → `in_review`.
2. Presupuesto o fecha sin aceptar → `quote_sent`.
3. Falta la fecha → sigue en revisión.
4. Falta el depósito → `awaiting_deposit` (y envía el correo "Último paso").
5. Todo listo y pagado → `confirmed`. Un diseño flash exclusivo pasa a "reservado".

### Estados del pago

`pending` (pendiente) → `proof_received` (comprobante recibido) → `in_review` → `verified` (verificado) o `rejected` (rechazado; el cliente puede subir otro). `not_required` = sin depósito.

- Verificar exige fecha asignada, el monto y la casilla de confirmación. Crea un ingreso y confirma la cita solo si el diseño, el presupuesto y la fecha ya están aceptados.
- **Stripe:** solo con la cita en `awaiting_deposit` y el pago pendiente o rechazado. El webhook firmado confirma solo, cada evento se procesa una vez y nunca se guardan datos de tarjeta.
- Depósito en %: `precio × % / 100`. El depósito no puede superar el precio.

### Agenda

- Horarios = horario del día − descanso − bloqueos − citas activas − apartados vigentes.
- Un horario no se puede reservar con menos de 24 h de anticipación ni a más de 90 días.
- La reserva final se guarda dentro de una transacción exclusiva, así que nunca hay dos citas en el mismo horario.
- El panel puede "forzar" fuera de horario, pero nunca encima de otra cita.
- Los apartados vencidos se limpian cada 5 minutos.
- **Sin horario configurado, no hay días disponibles** y la web muestra "Silmarys está actualizando su agenda…".

### Cancelación

El cliente puede cancelar mientras la cita esté activa y no haya pasado. Cancelar libera el horario y el flash reservado, y avisa de reembolso si ya había pagado.

---

## 10. Correos y avisos automáticos

Se envían por SMTP y, opcionalmente, por WhatsApp Cloud API. Todos llevan un pie con la marca, la dirección y "Todos los pagos deben ir a nombre de…". Si un canal no está configurado, queda registrado como "no configurado" y no se simula el envío.

**Al cliente:**

| Momento | Correo |
|---|---|
| Al reservar | solicitud recibida (con fecha) o solicitud de diseño recibida |
| Durante la revisión | solicitud aprobada, diseño listo para revisar, presupuesto, fecha propuesta, necesitamos un detalle, nuevo mensaje |
| Al pagar | último paso: depósito, pago recibido, revisa tu comprobante (rechazado) |
| Al confirmar | ¡Cita confirmada! (incluye "Cómo prepararte" de las preguntas frecuentes) |
| Cambios | cambio de horario, cita cancelada, solicitud rechazada |
| Recordatorios | 48 h y 24 h antes, solo para citas confirmadas |

**A la artista** (en el panel, más correo/WhatsApp opcional):
- nueva solicitud o cotización;
- comprobante recibido;
- cancelación del cliente;
- diseño aprobado o cambios pedidos;
- presupuesto aceptado, fecha confirmada;
- depósito pagado con Stripe, cita confirmada;
- mensaje del cliente.

**Promociones por correo:**
- correo HTML con encabezado oscuro de la marca, título, mensaje, fecha límite, botón rosa y versión en texto;
- pie con la dirección del estudio y "Darme de baja" (ley CAN-SPAM);
- cabeceras `List-Unsubscribe` de un clic;
- envío uno a uno con una pausa corta, y una sola campaña a la vez;
- la baja usa un enlace firmado y es definitiva: el panel no permite volver a añadir ese correo.

---

## 11. Base de datos

SQLite en `data/app.db`. Las migraciones se aplican solas al arrancar.

| Tabla | Para qué |
|---|---|
| `settings` | contenido editable en JSON: `site`, `seo`, `nav`, `contact`, `booking`, `schedule`, `policies`, `faq`, `aftercare`, `mailing_secret` |
| `admins` · `sessions` · `password_resets` | usuarios del panel (email, hash scrypt, rol, nombre), sesiones y recuperación |
| `services` | servicios (slug, nombre, descripción, duración, depósito, requiere revisión, activo, orden) |
| `promotions` | promociones (título, etiqueta, textos, imagen, precios, fechas, repetición, activa, reservable) |
| `portfolio_categories` · `portfolio_items` | categorías y fotos (imagen, miniatura, tamaño, destacada, orden) |
| `flash_designs` | diseños flash (precio, promo, tamaño, exclusivo, estado) |
| `payment_methods` | métodos de pago (nombre, datos, activo) |
| `blocks` · `slot_holds` | bloqueos de agenda y apartados temporales |
| `appointments` | citas: código, token de acceso, servicio/promo/flash, fecha y horas, estado, estado de pago, depósito, datos del cliente, idea, presupuesto (precio final, modo y valor del depósito, nota, fechas de envío/aceptación), fecha propuesta/confirmada, duración, Stripe, motivos, recordatorios, notas internas |
| `appointment_files` | referencias y comprobantes (privados) |
| `designs` | diseños enviados (estado: enviado, aprobado, cambios pedidos, reemplazado; comentario del cliente) |
| `messages` | chat (remitente admin/cliente, tipo, texto, leído) |
| `payment_events` · `incomes` | historial de pagos e ingresos (depósito/pago, referencia Stripe) |
| `appointment_events` · `audit_log` | historial de cada cita y de las acciones del panel |
| `notifications` | avisos del panel y registro de correos/WhatsApp |
| `client_notes` | notas privadas del CRM por cliente |
| `stripe_events` | evita procesar dos veces un webhook |
| `mailing_list` · `campaigns` | suscriptores (y bajas) y campañas enviadas |

Archivos: `data/uploads/public` (fotos de la web), `data/uploads/private` (referencias, comprobantes y diseños; solo se sirven con sesión o token) y `data/backups`.

---

## 12. API (todas las rutas)

**Públicas** (`/api/public`):
- `GET /site`
- `GET /availability/month`, `GET /availability/day`
- `POST /holds`, `DELETE /holds/:token`, `POST /holds/:token/release`
- `POST /bookings`
- `POST /bookings/lookup`
- `GET /bookings/:code`
- `POST /bookings/:code/` + `proof`, `cancel`, `designs/:id/respond`, `accept-quote`, `confirm-date`, `messages`, `references`, `checkout`, `messages/read`
- `GET /bookings/:code/designs/:id/file`, `GET /bookings/:code/messages`

Las rutas de una reserva exigen la cabecera `X-Booking-Token`.

**Stripe:** `POST /api/stripe/webhook` (firma obligatoria).

**Panel** (`/api/admin`, con cookie de sesión + cabecera `X-Requested-With: fetch`):
- **Acceso:** `login`, `setup-status`, `forgot`, `reset`, `me`, `logout`, `password`
- **Panel general:** `dashboard`
- **Citas:** `appointments` (listar, crear, ver, editar) y `appointments/:id/` + `approve`, `reschedule`, `cancel`, `status`, `payment`, `income`, `review`, `reject`, `quote`, `propose-date`, `message`, `request-changes`, `design`
- **Diseños, mensajes y archivos:** `designs`, `designs/:id/file`, `messages`, `files/:id`
- **Clientes:** `clients`, `clients.csv`, `clients/:key`, `clients/:key/notes`
- **Usuarios:** `admins`
- **Agenda:** `availability/day`, `calendar`, `schedule`, `blocks`
- **Pagos:** `payments`
- **Contenido:** `c/:entity` (CRUD y reordenar de `promotions`, `portfolio`, `flash`, `services`, `payment_methods`, `categories`)
- **Ajustes:** `settings`, `settings/:key`, `settings/image/:slot`
- **Avisos y sistema:** `notifications`, `audit`, `backups`
- **Correo:** `mailing`, `campaigns`, `campaigns/preview`, `campaigns/test`

**Límites de uso:**

| Acción | Límite |
|---|---|
| Reservas | 8 por hora |
| Apartados | 30 cada 10 min |
| Comprobantes | 15 por hora |
| Mensajes | 30 por hora |
| Búsqueda de reserva | 10 por hora |
| Pagos | 10 cada 10 min |
| Login | 6 cada 15 min |

**Páginas:** `/`, secciones limpias, `/reserva/:code`, `/admin`, `/baja`, `/robots.txt`, `/sitemap.xml` y 404 propia.

---

## 13. Seguridad, SEO y rendimiento

**Seguridad:**
- **Política de contenido (CSP)** estricta y `X-Frame-Options: DENY`.
- **HTTPS forzado** (HSTS) en producción.
- **Contraseñas** con scrypt.
- **Cookie de sesión** `__Host-` SameSite=Strict, más una cabecera anti-CSRF.
- **Archivos** validados por su firma binaria (no por la extensión).
- **Fotos públicas** sin datos GPS/EXIF.
- **Datos privados** (comprobantes, referencias, diseños y datos de clientes) nunca públicos.
- **Tokens** comparados en tiempo constante.
- **Anti-spam**: honeypot.
- **Auditoría** de acciones.
- **Claves privadas** (Stripe, SMTP) solo en el servidor; las claves `sk_live_` se bloquean salvo `STRIPE_ALLOW_LIVE=1`.

**SEO:**
- HTML pintado en el servidor;
- título y descripción editables;
- canonical, Open Graph y Twitter Card;
- datos estructurados `TattooParlor` (dirección, área Dallas–Fort Worth, Instagram/TikTok);
- `sitemap.xml` y `robots.txt` (bloquean `/admin`, `/reserva/`, `/api/`).

**Rendimiento:**
- precarga de la foto de portada (versión pequeña en móvil);
- imágenes WEBP con miniaturas y `loading=lazy`;
- mapa bajo demanda;
- compresión gzip;
- CSS/JS versionados con caché de 30 días;
- sin librerías en el navegador.

---

## 14. Cómo reutilizarla para otro negocio

1. **Duplica el repositorio** (o copia la carpeta sin `data/`, `node_modules/` ni `.env`).
2. **Contenido inicial:** edita `server/defaults.js` (marca, estudio, textos del hero, menú, contacto, servicios, categorías, políticas, FAQ, SEO). También se puede cambiar todo después desde el panel.
3. **Fotos iniciales:** reemplaza `seed-images/` (portada `silmarys-hero.jpg` y trabajos) y la lista `PORTFOLIO_SEED` en `server/seed.js`. Quita o cambia las 2 promociones de ejemplo y el método "Zelle".
4. **Colores y letras:** cambia las variables `:root` al inicio de `public/css/site.css` y `public/admin/admin.css`, y las fuentes en los `<link>` de los HTML.
5. **Textos fijos con el nombre "Silmarys":** búscalos en `public/index.html`, `public/js/site.js`, `public/reserva.html`, `public/404.html`, `public/admin/index.html`, `public/admin/admin.js`, `server/notify.js`, `server/bookings.js`, `server/index.js`, `server/render.js` (JSON-LD) y `server/seed.js`. Cambia también el favicon (`public/img/favicon.svg`) y el prefijo del código de reserva `SF-` en `server/util.js` (función `bookingCode`).
6. **Configura el `.env`** a partir de `.env.example` (URL, correo SMTP, Stripe en modo prueba, primera cuenta del panel). **Nunca subas contraseñas al repositorio.**
7. Borra `data/` para empezar con la base de datos vacía y ejecuta `npm install`, luego `npm start`.
8. En el panel: horario, depósitos de cada servicio, métodos de pago, políticas, cuidados y contacto real. Hasta configurar el horario no se pueden hacer reservas online.

---

## 15. Configuración, publicación y pruebas

- **Variables (`.env.example`):** PORT, SITE_URL, NODE_ENV, TRUST_PROXY, DATA_DIR, TIMEZONE (`America/Chicago`), BACKUP_KEEP, ADMIN_NOTIFY_EMAIL / WHATSAPP, SMTP_*, WHATSAPP_*, ADMIN_EMAIL / ADMIN_PASSWORD (solo la primera vez), STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_CURRENCY, STRIPE_ALLOW_LIVE. Opcional para pruebas: MAILING_PAUSE_MS.
- **Hosting:** guía paso a paso en [DESPLIEGUE-HOSTINGER.md](DESPLIEGUE-HOSTINGER.md) (Hostinger Node.js desde GitHub o VPS con pm2 + nginx). Alternativa en [render.yaml](render.yaml) (Render con disco persistente de 1 GB, región Ohio). **La carpeta de datos debe ser persistente.**
- **Stripe:** webhook en `https://TU-SITIO/api/stripe/webhook` con los eventos `checkout.session.completed` y `checkout.session.async_payment_succeeded`.
- **Pruebas automáticas** (`npm test`, 31 pruebas):
  - acceso protegido y login;
  - agenda sin horario y con horario;
  - reserva con fotos, sin reservas dobles;
  - token del cliente;
  - comprobante que no confirma solo y verificación manual;
  - cancelación que libera el horario;
  - promociones, portafolio, bloqueos;
  - flujo completo diseño → presupuesto → fecha → Stripe → confirmada;
  - mensajes y widget, CRM y CSV;
  - roles, recuperación de contraseña;
  - promociones por correo y baja;
  - SEO y archivos privados.

---

## 16. Datos pendientes de confirmar

Estos datos **no están confirmados** y aparecen vacíos o con un aviso en la web hasta que la artista los complete en el panel:

- Número de WhatsApp, TikTok, correo y teléfono públicos, código postal y texto de horario.
- Horario de trabajo (todos los días desactivados).
- Depósito de cada servicio.
- Datos de Zelle u otros métodos de pago (Zelle está creado pero inactivo).
- Las 7 políticas de reserva y los cuidados del tatuaje.
- Fechas y estado de las 2 promociones de ejemplo ("3 tatuajes minimalistas por $130" y "Curso presencial: Tatuaje Básico"), guardadas **desactivadas**.
- Configuración real de correo (SMTP), Stripe y WhatsApp: no se declaran operativos hasta verificarlos en el servidor.
