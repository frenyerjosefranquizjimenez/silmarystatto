'use strict';
// Crea (o restablece) la cuenta de administradora.
// Uso:  npm run create-admin
//       npm run create-admin -- correo@ejemplo.com      (pide la contraseña sin mostrarla)
const readline = require('readline');
const { q } = require('../server/db');
const { hashPassword, validatePasswordStrength } = require('../server/auth');

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); else rl.output.write('*'); };
    }
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
  });
}

(async () => {
  const email = (process.argv[2] || await ask('Correo de la administradora: ')).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { console.error('Correo no válido.'); process.exit(1); }
  const pw = process.env.ADMIN_PASSWORD || await ask('Contraseña (mín. 10 caracteres, letras y números): ', true);
  const err = validatePasswordStrength(pw);
  if (err) { console.error(err); process.exit(1); }
  if (!process.env.ADMIN_PASSWORD) {
    const again = await ask('Repite la contraseña: ', true);
    if (again !== pw) { console.error('Las contraseñas no coinciden.'); process.exit(1); }
  }
  const existing = q.get('SELECT id FROM admins WHERE email = ?', email);
  if (existing) {
    q.run('UPDATE admins SET password_hash = ? WHERE id = ?', hashPassword(pw), existing.id);
    q.run('DELETE FROM sessions WHERE admin_id = ?', existing.id);
    console.log(`Contraseña actualizada para ${email}.`);
  } else {
    q.run('INSERT INTO admins(email, password_hash, created_at) VALUES(?,?,?)', email, hashPassword(pw), Date.now());
    console.log(`Cuenta creada: ${email}. Entra en /admin`);
  }
})();
