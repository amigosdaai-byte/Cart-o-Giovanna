// Criptografia em nível de aplicação (AES-256-GCM) para justificativas, observações e motivos.
// A chave fica somente em secret do Worker (DATA_ENCRYPTION_KEY), nunca no banco ou no repositório.
const keyCache = new Map<string, Promise<CryptoKey>>();

function b64ToBytes(b64: string) {
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function bytesToB64(bytes: Uint8Array) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function getKey(raw: string) {
  let p = keyCache.get(raw);
  if (!p) {
    const bytes = b64ToBytes(raw);
    if (bytes.length !== 32) throw new Error('DATA_ENCRYPTION_KEY deve ter 32 bytes em base64');
    p = crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    keyCache.set(raw, p);
  }
  return p;
}

export async function encrypt(keyB64: string, plain: string): Promise<string> {
  const key = await getKey(keyB64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain)));
  return `v1:${bytesToB64(iv)}:${bytesToB64(ct)}`;
}

export async function decrypt(keyB64: string, payload: string | null): Promise<string | null> {
  if (!payload) return null;
  const [v, ivB64, ctB64] = payload.split(':');
  if (v !== 'v1') throw new Error('Formato de criptografia desconhecido');
  const key = await getKey(keyB64);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(ivB64) }, key, b64ToBytes(ctB64));
  return new TextDecoder().decode(pt);
}
