'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const cfg = require('./config');
const { bad } = require('./util');

let sharp = null;
try { sharp = require('sharp'); } catch { console.warn('[uploads] sharp no disponible: las imágenes se guardarán sin optimizar.'); }

const MB = 1024 * 1024;

// Detección por firma binaria (no confiamos en la extensión ni en el mime del navegador)
function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  const ftyp = buf.slice(4, 12).toString();
  if (/^ftyp(heic|heix|mif1|msf1|hevc)/.test(ftyp)) return { mime: 'image/heic', ext: 'heic' };
  if (buf.slice(0, 5).toString() === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

const memory = (maxFiles, maxMb) => multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxMb * MB, files: maxFiles, fields: 60, fieldSize: 64 * 1024 },
});

// Cliente: referencias (hasta 5) y comprobantes
const clientUpload = memory(6, 10);
// Admin: imágenes públicas
const adminUpload = memory(20, 15);

const randName = (ext) => `${Date.now().toString(36)}-${crypto.randomBytes(8).toString('hex')}.${ext}`;

// Guarda un archivo privado (referencias, comprobantes). Nunca se sirve de forma pública.
function savePrivate(file, { allowPdf = false } = {}) {
  const t = sniff(file.buffer);
  if (!t || (t.ext === 'pdf' && !allowPdf)) throw bad(`Archivo no permitido: ${file.originalname}. Usa JPG, PNG, WEBP o HEIC${allowPdf ? ' o PDF' : ''}.`);
  const name = randName(t.ext);
  fs.writeFileSync(path.join(cfg.UPLOADS_PRIVATE, name), file.buffer, { mode: 0o600 });
  return { stored_name: name, mime: t.mime, size: file.size, original_name: String(file.originalname || '').slice(0, 120) };
}

// Procesa una imagen pública: corrige orientación, elimina metadatos (EXIF/GPS), genera webp + miniatura.
async function savePublicImage(buffer, prefix = 'img', { maxWidth = 1600, thumbWidth = 640 } = {}) {
  const t = sniff(buffer);
  if (!t || !['image/jpeg', 'image/png', 'image/webp'].includes(t.mime)) throw bad('La imagen debe ser JPG, PNG o WEBP.');
  const base = `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`;
  if (sharp) {
    const img = sharp(buffer, { failOn: 'error' }).rotate();
    const meta = await img.metadata();
    const big = await img.clone().resize({ width: maxWidth, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    const small = await img.clone().resize({ width: thumbWidth, withoutEnlargement: true }).webp({ quality: 74 }).toBuffer();
    fs.writeFileSync(path.join(cfg.UPLOADS_PUBLIC, base + '.webp'), big.data);
    fs.writeFileSync(path.join(cfg.UPLOADS_PUBLIC, base + '-sm.webp'), small);
    const swap = (meta.orientation || 1) >= 5;
    return {
      image: `/uploads/public/${base}.webp`, thumb: `/uploads/public/${base}-sm.webp`,
      width: big.info.width, height: big.info.height || (swap ? meta.width : meta.height),
    };
  }
  const name = `${base}.${t.ext}`;
  fs.writeFileSync(path.join(cfg.UPLOADS_PUBLIC, name), buffer);
  return { image: `/uploads/public/${name}`, thumb: `/uploads/public/${name}`, width: null, height: null };
}

function removePublic(url) {
  if (!url || !url.startsWith('/uploads/public/')) return;
  const name = path.basename(url);
  for (const f of [name, name.replace(/\.webp$/, '-sm.webp')]) {
    const p = path.join(cfg.UPLOADS_PUBLIC, f);
    if (p.startsWith(cfg.UPLOADS_PUBLIC) && fs.existsSync(p)) { try { fs.unlinkSync(p); } catch {} }
  }
}

function privatePath(storedName) {
  const p = path.join(cfg.UPLOADS_PRIVATE, path.basename(storedName));
  return p.startsWith(cfg.UPLOADS_PRIVATE) ? p : null;
}

module.exports = { clientUpload, adminUpload, savePrivate, savePublicImage, removePublic, privatePath, sniff, hasSharp: !!sharp };
