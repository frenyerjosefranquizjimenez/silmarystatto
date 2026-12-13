'use strict';
// Crea una copia de seguridad de la base de datos en data/backups
const b = require('../server/backup').create();
console.log(`Respaldo creado: ${b.name} (${Math.round(b.size / 1024)} KB)`);
console.log('Recuerda copiar también la carpeta data/uploads (fotos y comprobantes).');
