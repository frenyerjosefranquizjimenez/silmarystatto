# Silmarys Fontanilla — Plataforma oficial

Portafolio, promociones, reservas online con calendario inteligente, verificación manual de depósitos y panel administrativo privado.
Estudio: MUSE TATTOO · 3317 Finley Rd, Suite 212, Irving, TX (Dallas–Fort Worth).

## Tecnología

| Parte | Elección | Por qué |
|---|---|---|
| Servidor | Node.js 22.13+ (probado en 26) + Express 5 | Simple, rápido, fácil de alojar |
| Base de datos | SQLite integrada en Node (`node:sqlite`), modo WAL | Persistente, sin servicio externo, copias de seguridad en un archivo |
| Imágenes | `sharp`: WEBP optimizado + miniatura, sin EXIF/GPS | Carga rápida en móvil |
| Frontend | HTML/CSS/JS sin framework, renderizado inicial en servidor | Primer pintado inmediato, SEO, sin paso de compilación |
| Correo | `nodemailer` (SMTP) | Funciona con cualquier proveedor |
| WhatsApp | WhatsApp Cloud API (Meta) | API oficial |

```
server/        API, reservas, disponibilidad, pagos, notificaciones, seguridad
  routes/      public.js (web y clientes) · admin.js (panel privado)
public/        index.html (web), reserva.html (enlace privado del cliente), admin/ (panel)
seed-images/   fotos iniciales (portada, portafolio, curso). referencias/ = capturas de referencia, no se publican
scripts/       create-admin.js, backup.js
tests/         pruebas de extremo a extremo de los flujos principales
data/          (se crea sola) app.db, uploads/public, uploads/private, backups — NO se sube a git
```

## Puesta en marcha (local)

```powershell
npm install
```

```powershell
npm run create-admin
```

```powershell
npm start
```

- Web: http://localhost:3000 · Panel: http://localhost:3000/admin
- La primera vez carga el contenido inicial (textos, servicios, categorías, 8 fotos del portafolio y las 2 promociones anteriores **desactivadas**). No crea citas ni clientes de prueba.
- `npm test` ejecuta 16 pruebas reales (reservar, doble reserva, comprobante, verificación, cancelación, promociones, portafolio, bloqueos, seguridad) sobre una base temporal.

## Qué debe configurar Silmarys en el panel antes de abrir reservas

Nada de esto se inventó; queda vacío o marcado hasta que ella lo confirme:

1. **Calendario y horario** → días y horas de trabajo (sin esto nadie puede elegir fecha). Revisar reglas: intervalo (60 min), bloqueo temporal (10 min), anticipación mínima (24 h), días hacia adelante (90).
2. **Servicios y depósitos** → monto del depósito y duración de cada servicio. Vacío = la reserva queda “en revisión” y ella indica el monto.
3. **Pagos, políticas y FAQ** → datos reales de Zelle (el método está creado pero oculto), instrucciones del depósito, las 7 políticas (depósito, cancelación, reprogramación, retrasos, reembolsos, promociones, edad e identificación) y los cuidados del tatuaje.
4. **Contacto y SEO** → número de WhatsApp, enlace de TikTok, correo/teléfono públicos, código postal.
5. **Promociones** → reprogramar o crear promociones (las de noviembre y el curso de diciembre quedaron desactivadas porque ya pasaron).
6. **Catálogo Flash** → subir diseños (la sección muestra un aviso mientras esté vacía).

## Cómo funciona

- **Reserva**: servicio → fecha → hora → datos y referencias → resumen + aceptar políticas → pago. Al elegir hora se crea un **bloqueo temporal**; si el cliente no termina a tiempo, se libera solo. La confirmación final se hace en una transacción exclusiva, así que dos personas no pueden quedarse con el mismo horario (ni con horarios que se solapen).
- **Diseño personalizado (flujo completo)**: el cliente envía idea, fotos, tamaño, zona, presupuesto y fecha/horario preferidos → aparece en Panel → Solicitudes como *Nueva solicitud* → la artista la marca *En revisión*, sube su **propuesta de diseño**, envía el **presupuesto** (precio final, depósito fijo o en %, duración) y **propone fecha** → el cliente, desde su enlace privado, aprueba el diseño (o pide cambios), acepta el presupuesto y confirma la fecha → *Esperando depósito* → paga con tarjeta (Stripe) o por transferencia → *Cita confirmada*, el horario queda bloqueado y ambos reciben confirmación. Estados: Nueva solicitud, En revisión, Diseño pendiente de aprobación, Presupuesto enviado, Esperando depósito, Cita confirmada, Cita completada, Cancelada, Rechazada.
- **Mensajes**: chat privado por solicitud entre la artista y el cliente (el cliente responde y sube más referencias desde su enlace).
- **Pago con tarjeta (Stripe Checkout, opcional)**: el cliente paga en la página segura de Stripe; el servidor solo confirma cuando llega el **webhook firmado** de Stripe (firma HMAC verificada, eventos duplicados ignorados). Nunca se guardan datos de tarjeta. La cita se confirma sola si diseño, presupuesto y fecha ya están aceptados.
- **Pagos por transferencia**: el cliente sube su comprobante → “Comprobante recibido”. **Un comprobante nunca confirma automáticamente.** Solo Silmarys, marcando que verificó en su cuenta que el dinero llegó a nombre de SILMARYS FONTANILLA, puede pasarlo a “Pago verificado”, lo que confirma la cita, registra el ingreso y guarda el historial.
- **Calendario público**: solo estados (Disponible / Ocupado / No disponible); nunca nombres ni datos.
- **Enlace privado del cliente** (`/reserva/CÓDIGO?t=…`): progreso, diseño, presupuesto, fecha, pago, mensajes, comprobantes y cancelación. Solo funciona con su token: nadie puede ver datos de otro cliente.
- **Panel**: Dashboard (estadísticas y gráficos de ingresos/reservas), Solicitudes, Calendario (día / semana / mes, horario con descansos, vacaciones), Diseños, Clientes (CRM con historial, pagos, saldo, notas privadas, búsqueda, filtros y exportación CSV), Mensajes, Pagos (registro de depósitos y saldos), Notificaciones y Configuración (negocio, logotipo, contacto, horario, servicios y precios, galería, políticas, usuarios). Usuarios con rol *Propietaria* (todo) o *Equipo* (sin configuración ni usuarios). Recuperación de contraseña por correo.
- **Promociones por correo** (Panel → Promociones por correo, solo propietaria): lista automática con los correos de quienes reservaron, más los que se añaden a mano; asunto, título, mensaje, fecha límite y botón de reserva; vista previa (computadora/celular), envío de prueba a tu correo y envío a toda la lista con confirmación y progreso. Cada correo lleva la dirección del estudio y un enlace de baja de un clic (CAN-SPAM); quien se da de baja no vuelve a recibir promociones. Requiere SMTP configurado.
- **Promociones**: aparecen solas cuando están vigentes y desaparecen al vencer; las futuras salen en “Próximamente”. Repetición semanal (días de la semana) o mensual (días del mes).
- **Flash exclusivo**: pasa a “Reservado” al confirmarse la cita; vuelve a “Disponible” si se cancela.

## Notificaciones

Siempre hay avisos dentro del panel. Correo y WhatsApp se activan con variables de entorno (copia `.env.example` a `.env`). Sin credenciales **no se simula nada**: cada mensaje queda registrado como “Canal no configurado” en Panel → Notificaciones.

- **Correo (recomendado primero)**: cualquier SMTP (Google Workspace, Zoho, Brevo, Resend, Amazon SES). Completa `SMTP_*`. Envía: solicitud recibida, diseño/presupuesto enviado, fecha propuesta, pago recibido, cita confirmada/modificada/cancelada, mensajes, recordatorios 48 h / 24 h y recuperación de contraseña; a la artista: nueva solicitud, diseño aprobado o con cambios, presupuesto aceptado, fecha confirmada, depósito pagado y mensajes.
- **WhatsApp Cloud API**: requiere cuenta de Meta Business, un número verificado y token permanente (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`). Importante: Meta solo permite mensajes de texto libre dentro de las 24 h posteriores a que el cliente escriba; para recordatorios hay que **aprobar plantillas** en Meta y adaptar `server/notify.js` a envío por plantilla. Mientras tanto, el panel tiene el botón “Escribir por WhatsApp” en cada cita (abre WhatsApp con el mensaje y el enlace del cliente).

## Publicar en internet (producción)

➡️ Guía paso a paso (Hostinger, GitHub, credenciales, primera cuenta, Stripe y correo): **[DESPLIEGUE-HOSTINGER.md](DESPLIEGUE-HOSTINGER.md)**.

Necesita un servidor con **disco persistente** (la base de datos y las fotos viven en `DATA_DIR`):

- **Render** (Web Service + Persistent Disk montado en `/var/data`, `DATA_DIR=/var/data`), **Railway** (Volume), **Fly.io** (Volume) o un **VPS** (DigitalOcean/Hetzner con Nginx + PM2).
- Comando de inicio: `npm start`. Variables mínimas: `NODE_ENV=production`, `SITE_URL=https://tu-dominio`, `TRUST_PROXY=1`, `DATA_DIR=…`.
- HTTPS obligatorio (la cookie del panel es `Secure` en producción). Luego crea la cuenta con `npm run create-admin` en la consola del servidor.
- No sirve un hosting “estático” (Netlify/Vercel estático/GitHub Pages): las reservas necesitan el servidor.

**Respaldos**: copia automática diaria de la base en `data/backups` (se guardan las últimas 14) + botón en Panel → Seguridad. Las fotos y comprobantes están en `data/uploads`: inclúyelos en las copias del proveedor (snapshots del disco) o copia esa carpeta periódicamente.

## Seguridad implementada

Contraseña con scrypt · sesiones con cookie HttpOnly/SameSite=Strict (Secure en producción) · cabecera anti-CSRF en el panel · límite de intentos de acceso y de reservas · honeypot anti-spam · validación de todos los formularios en servidor · archivos verificados por firma binaria (no por extensión) · comprobantes y referencias en carpeta privada servida solo con sesión · fotos públicas sin metadatos GPS · CSP y cabeceras de seguridad · registro de cambios administrativos · historial de verificaciones de pago · `/admin` y `/reserva/` fuera de Google (`noindex` + robots.txt).

## Pendiente para producción

- Dominio, hosting con disco persistente y HTTPS.
- Datos reales de Silmarys listados arriba (horario, depósitos, Zelle, políticas, WhatsApp, TikTok).
- Credenciales SMTP (y opcionalmente WhatsApp Cloud API con plantillas aprobadas).
- Stripe: el código está listo y probado contra un Stripe **simulado** local (pruebas automáticas), pero **no está verificado contra la cuenta real de Stripe** hasta que se pongan las claves de prueba y se haga un pago de prueba (ver la guía). Sin claves, el botón de pago con tarjeta no aparece y se usa la transferencia con verificación manual.
- Correo: probado contra un buzón SMTP local; **no verificado con el proveedor real** hasta configurar `SMTP_*`.
- Revisión legal de las políticas (requisitos de edad en Texas, reembolsos) por parte de Silmarys.
