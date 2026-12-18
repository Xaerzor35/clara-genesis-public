// Coffres de profil : les données d'un profil secondaire sont chiffrées (AES-256-GCM) avec une clé de données
// qui ne vit qu'en mémoire, le temps où le profil est ouvert. Sans dépendance à Electron (testable).
//
// Version 2 : la clé de données est aléatoire et « enveloppée » deux fois :
//   - par une clé tirée du code PIN (scrypt),
//   - par une clé tirée d'un code de secours (à imprimer), pour ne pas tout perdre en cas d'oubli du PIN.
// Version 1 (anciens coffres) : la clé de données EST la clé tirée du PIN ; toujours lisible, et convertible
// en version 2 sans rechiffrer les données (la clé de données reste la même).
const crypto = require('crypto');

const CHECK = 'clara-vault-ok';
const derive = (secret, salt) => crypto.scryptSync(String(secret), Buffer.from(salt, 'base64'), 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
const newSalt = () => crypto.randomBytes(16).toString('base64');

function sealWith(key, value) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
  return { __vault: Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64') };
}
function openWith(key, sealed) {
  const b = Buffer.from(sealed.__vault, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}
const isSealed = (v) => !!(v && typeof v === 'object' && typeof v.__vault === 'string');

/** Code de secours lisible : 6 groupes de 4 caractères sans ambiguïté (pas de O/0, I/1). */
function recoveryCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.randomBytes(24);
  return Array.from({ length: 6 }, (_, g) => Array.from({ length: 4 }, (_, i) => A[b[g * 4 + i] % A.length]).join('')).join('-');
}
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Enveloppe la clé de données avec un secret (PIN ou code de secours). */
function wrap(dataKey, secret) {
  const salt = newSalt();
  return { salt, box: sealWith(derive(secret, salt), dataKey.toString('base64')).__vault };
}
function unwrap(w, secret) {
  try { return Buffer.from(openWith(derive(secret, w.salt), { __vault: w.box }), 'base64'); } catch { return null; }
}

/** Crée un coffre : renvoie { meta, key, recoveryCode } (le code n'est montré qu'une fois). */
function create(pin) {
  const key = crypto.randomBytes(32);
  const code = recoveryCode();
  return { meta: { v: 2, pin: wrap(key, pin), recovery: wrap(key, normCode(code)), createdAt: Date.now() }, key, recoveryCode: code };
}

/** Clé de données si le PIN est bon, sinon null (coffres v1 et v2). */
function unlock(meta, pin) {
  if (meta?.v === 2) return unwrap(meta.pin, pin);
  try {
    const key = derive(pin, meta.salt);
    return openWith(key, { __vault: meta.check }) === CHECK ? key : null;
  } catch { return null; }
}

/** Clé de données à partir du code de secours (v2 seulement), sinon null. */
const unlockWithRecovery = (meta, code) => (meta?.v === 2 && meta.recovery ? unwrap(meta.recovery, normCode(code)) : null);

/** Nouvelle fiche après changement de PIN (et nouveau code de secours si demandé). */
function rewrap(meta, key, newPin, { newRecovery = false } = {}) {
  const code = newRecovery || !meta?.recovery ? recoveryCode() : null;
  return {
    meta: { v: 2, pin: wrap(key, newPin), recovery: code ? wrap(key, normCode(code)) : meta.recovery, createdAt: meta?.createdAt || Date.now(), updatedAt: Date.now() },
    recoveryCode: code,
  };
}

module.exports = { create, unlock, unlockWithRecovery, rewrap, recoveryCode, seal: sealWith, open: openWith, isSealed };
