// Cycle — encrypted storage.
// Everything the User logs is encrypted with AES-GCM before it touches the
// device's storage. The key is derived from the PIN with PBKDF2 and is only
// ever held in memory while the app is unlocked. Backups use the same scheme
// with their own, separate password.

const VAULT_KEY = 'cycle.vault';
const ITERATIONS = 600000;
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(secret, salt, iterations = ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function encryptWith(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return { iv: b64(iv), ct: b64(ct) };
}

async function decryptWith(key, iv, ct) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct));
  return JSON.parse(dec.decode(pt));
}

export class WrongSecret extends Error {}

export const Vault = {
  key: null,
  salt: null,

  exists() {
    try { return !!localStorage.getItem(VAULT_KEY); } catch { return false; }
  },

  async create(pin, data) {
    this.salt = crypto.getRandomValues(new Uint8Array(16));
    this.key = await deriveKey(pin, this.salt);
    await this.save(data);
  },

  async unlock(pin) {
    const raw = JSON.parse(localStorage.getItem(VAULT_KEY));
    const salt = unb64(raw.salt);
    const key = await deriveKey(pin, salt, raw.iter || ITERATIONS);
    let data;
    try {
      data = await decryptWith(key, raw.iv, raw.ct);
    } catch {
      throw new WrongSecret('Incorrect PIN');
    }
    this.key = key;
    this.salt = salt;
    return data;
  },

  async save(data) {
    if (!this.key) throw new Error('Locked');
    const { iv, ct } = await encryptWith(this.key, data);
    localStorage.setItem(VAULT_KEY, JSON.stringify({ v: 1, salt: b64(this.salt), iter: ITERATIONS, iv, ct }));
  },

  async changePin(newPin, data) {
    await this.create(newPin, data);
  },

  lock() {
    this.key = null;
  },

  erase() {
    this.key = null;
    localStorage.removeItem(VAULT_KEY);
  },
};

// ---------- Backups ----------

const BACKUP_FORMAT = 'cycle-backup';

export async function makeBackup(password, data) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt);
  const { iv, ct } = await encryptWith(key, data);
  return JSON.stringify({
    format: BACKUP_FORMAT,
    v: 1,
    created: new Date().toISOString().slice(0, 10),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt: b64(salt) },
    cipher: 'AES-GCM-256',
    iv,
    ct,
  });
}

export function looksLikeBackup(text) {
  try {
    const o = JSON.parse(text);
    return o && o.format === BACKUP_FORMAT && o.iv && o.ct && o.kdf;
  } catch {
    return false;
  }
}

export async function openBackup(password, text) {
  const o = JSON.parse(text);
  const key = await deriveKey(password, unb64(o.kdf.salt), o.kdf.iterations);
  try {
    return await decryptWith(key, o.iv, o.ct);
  } catch {
    throw new WrongSecret('Incorrect backup password');
  }
}
