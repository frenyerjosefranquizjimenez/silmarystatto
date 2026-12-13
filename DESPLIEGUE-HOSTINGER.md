# Guía de publicación y configuración

Esta web **no es una página estática**: tiene servidor (Node.js), base de datos (SQLite) y archivos privados
(referencias, diseños, comprobantes). Por eso necesita un hosting que ejecute **Node.js ≥ 22.13** y que
tenga **un disco que no se borre** entre despliegues. GitHub guarda el código; el hosting lo ejecuta.

> ⚠️ **GitHub Pages no sirve**: solo publica archivos estáticos y las reservas, el panel y los pagos dejarían de funcionar.

---

## 1. Qué hosting usar

| Opción | ¿Sirve? | Notas |
|---|---|---|
| **Hostinger VPS** (KVM 1 o superior) | ✅ Recomendado si ya usas Hostinger | Control total, disco persistente. Pasos en §3B. |
| **Hostinger Business / Cloud con "Node.js Web App"** | ✅ Si tu plan lo incluye | En hPanel busca *Sitios web → Añadir sitio → Node.js*. Pasos en §3A. Verifica en hPanel que la versión de Node sea ≥ 22.13 y que exista una carpeta fuera del despliegue para los datos. |
| Hostinger Premium / Single (solo PHP) | ❌ | No ejecuta Node.js. |
| **Render** (alternativa ya preparada) | ✅ | Archivo `render.yaml` incluido: *New → Blueprint*. Requiere plan de pago para el disco. |

---

## 2. Variables de entorno (credenciales)

Nunca se escriben en el código ni se suben a GitHub. Se ponen en el panel del hosting (o en un archivo `.env`
en el servidor, copiado de `.env.example`).

| Variable | Obligatoria | Para qué |
|---|---|---|
| `NODE_ENV=production` | ✅ | Activa cookies seguras y caché. |
| `SITE_URL=https://tudominio.com` | ✅ | Enlaces en correos, SEO y retorno de Stripe. **Sin barra final.** |
| `TRUST_PROXY=1` | ✅ | El hosting pone un proxy delante (HTTPS). |
| `DATA_DIR=/ruta/persistente` | ✅ | Base de datos, fotos, diseños, comprobantes y respaldos. **Fuera** de la carpeta del código. |
| `TIMEZONE=America/Chicago` | ✅ | Hora de Texas. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Solo el 1.er arranque | Crean la primera cuenta (propietaria). Bórralas después. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Recomendado | Correos a clientes, avisos y **recuperación de contraseña**. |
| `ADMIN_NOTIFY_EMAIL` | Opcional | Correo donde la artista recibe los avisos. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Opcional | Pago del depósito con tarjeta. |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Opcional | WhatsApp Cloud API (requiere plantillas aprobadas por Meta). |

---

## 3A. Hostinger con "Node.js Web App" (desde GitHub)

1. Sube el código a un repositorio **privado** de GitHub (el archivo `.env` y la carpeta `data/` ya están excluidos por `.gitignore`).
2. hPanel → *Sitios web* → *Añadir sitio web* → **Node.js Apps** → *Importar repositorio de GitHub* → autoriza y elige el repositorio y la rama `main`.
3. Configuración de compilación:
   - Versión de Node: **22.x o superior** (≥ 22.13).
   - Comando de instalación: `npm ci` · Comando de inicio: `npm start` · Archivo de entrada: `server/index.js`.
4. Variables de entorno: añade las de la tabla del §2. Para `DATA_DIR` usa una ruta **fuera** de la carpeta que se reemplaza en cada despliegue (por ejemplo `/home/TU_USUARIO/silmarys-data`). **Comprueba con el soporte de Hostinger que esa carpeta se conserva entre despliegues**; si no lo garantizan, usa la opción VPS.
5. Conecta tu dominio y activa el **SSL** gratuito.
6. Despliega. Abre `https://tudominio.com/admin` y entra con `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Después borra esas dos variables y vuelve a desplegar.

## 3B. Hostinger VPS (Ubuntu)

```bash
# 1) Node.js 22 LTS, git, nginx y pm2
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git nginx
sudo npm i -g pm2

# 2) Código y datos
sudo mkdir -p /var/silmarys-data && sudo chown $USER /var/silmarys-data
git clone https://github.com/TU_USUARIO/TU_REPO.git ~/silmarys && cd ~/silmarys
npm ci --omit=dev
cp .env.example .env && nano .env      # completa las variables (DATA_DIR=/var/silmarys-data)

# 3) Arrancar y dejarlo activo tras reinicios
pm2 start server/index.js --name silmarys && pm2 save && pm2 startup
```

Nginx (`/etc/nginx/sites-available/silmarys`), luego `sudo ln -s` a `sites-enabled`, `sudo nginx -t && sudo systemctl reload nginx`
y HTTPS con `sudo apt install certbot python3-certbot-nginx && sudo certbot --nginx -d tudominio.com -d www.tudominio.com`:

```nginx
server {
  server_name tudominio.com www.tudominio.com;
  client_max_body_size 100m;           # reservas: hasta 6 fotos de 10 MB; panel: lotes de fotos
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Actualizar después de cambios en GitHub: `cd ~/silmarys && git pull && npm ci --omit=dev && pm2 restart silmarys`.

---

## 4. Primera cuenta del panel

- **Automática**: define `ADMIN_EMAIL` y `ADMIN_PASSWORD` (mínimo 10 caracteres con letras y números) antes del primer arranque. Solo se crea si no existe ninguna cuenta.
- **Manual** (VPS / consola): `npm run create-admin` y responde las preguntas.
- Después, en **Panel → Configuración → Usuarios, seguridad y respaldos** puedes crear usuarios del equipo (rol *Equipo*: sin acceso a configuración ni usuarios).
- **Olvidé mi contraseña** funciona solo cuando el correo (SMTP) está configurado.

## 5. Base de datos

SQLite, en `DATA_DIR/app.db` (se crea sola; no hay que instalar nada). Respaldo automático diario en
`DATA_DIR/backups` (se guardan 14) y botón manual en el panel. Copia también `DATA_DIR/uploads` (fotos, diseños,
comprobantes) con los snapshots del hosting o periódicamente. Para restaurar: detén la app, reemplaza `app.db` por
un respaldo y vuelve a arrancar.

## 6. Correo (SMTP)

Proveedores habituales: el correo de Hostinger (`smtp.hostinger.com`, puerto 465, `SMTP_SECURE=true`),
Google Workspace, Zoho, Brevo, Resend o Amazon SES. Ejemplo:

```
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=reservas@tudominio.com
SMTP_PASS=********
SMTP_FROM="Silmarys Fontanilla <reservas@tudominio.com>"
ADMIN_NOTIFY_EMAIL=correo-de-silmarys@…
```

**Comprobación**: haz una reserva de prueba con tu correo y revisa *Panel → Notificaciones*: cada mensaje debe
quedar como **Enviado**. Si dice *Error*, el detalle explica el motivo (usuario/contraseña, puerto…).
Configura SPF/DKIM del dominio para que no lleguen a spam.

## 7. Stripe (pago del depósito con tarjeta)

1. Crea una cuenta en stripe.com. Deja activado el **modo de prueba** (*Test mode*).
2. *Developers → API keys* → copia la **Secret key** `sk_test_…` → `STRIPE_SECRET_KEY`.
3. *Developers → Webhooks → Add endpoint*:
   - URL: `https://tudominio.com/api/stripe/webhook`
   - Eventos: `checkout.session.completed` y `checkout.session.async_payment_succeeded`
   - Copia el **Signing secret** `whsec_…` → `STRIPE_WEBHOOK_SECRET`.
4. Reinicia la app. *Panel → Pagos* debe decir **Stripe activo · Prueba**.
5. **Prueba real**: crea una solicitud, envía presupuesto con depósito y fecha, acéptalo como cliente desde su
   enlace y paga con la tarjeta de prueba `4242 4242 4242 4242` (fecha futura, cualquier CVC). La cita debe pasar sola
   a **Cita confirmada** y el pago aparecer en *Panel → Pagos*. En Stripe → Webhooks, el evento debe mostrar respuesta 200.
6. Solo cuando todo funcione: cambia a claves **live** (`sk_live_…` + un webhook nuevo en modo live con su `whsec_…`)
   y añade `STRIPE_ALLOW_LIVE=1`. Sin esa variable, las claves reales se bloquean por seguridad.

Los datos de tarjeta nunca pasan por este servidor: el cliente paga en la página de Stripe. Las claves secretas
solo viven en el servidor (nunca se envían al navegador).

## 8. Varios negocios (comercialización)

Cada negocio funciona como una **instancia separada**: mismo código, su propio `DATA_DIR` (base de datos, fotos y
respaldos aislados), su propio dominio, sus propias claves de Stripe/SMTP y sus propios usuarios. La marca (nombre,
logotipo, textos, colores de contenido, contacto, políticas) se cambia desde *Panel → Configuración*, sin tocar código.
En un VPS basta con clonar el repositorio en otra carpeta, otro `.env` (otro `PORT` y `DATA_DIR`) y otro bloque de Nginx.
Así los datos de un negocio nunca se mezclan con los de otro.

## 9. Estado de las integraciones externas

| Integración | Estado |
|---|---|
| Base de datos, panel, flujo de solicitudes, calendario, CRM | ✅ Funcionando y con pruebas automáticas (`npm test`). |
| Stripe | ⚠️ **Probado solo contra un Stripe simulado local.** No declarado operativo hasta completar el §7 con tus claves. |
| Correo SMTP | ⚠️ **Probado solo contra un buzón SMTP local.** No operativo hasta configurar el §6 y ver "Enviado". |
| WhatsApp Cloud API | ⚠️ Sin configurar. Requiere cuenta de Meta Business y plantillas aprobadas. |
| Hostinger | ⚠️ Esta guía no se ha ejecutado en tu cuenta; confirma en hPanel qué opción ofrece tu plan. |
