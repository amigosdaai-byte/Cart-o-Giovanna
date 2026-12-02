export const BASE = 'http://127.0.0.1:8799';
let ipSeq = 1;
export const freshIp = () => `10.0.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`;

export async function pub(path: string, body?: unknown, ip = freshIp()) {
  const r = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text(), headers: r.headers };
}

export async function adm(email: string | null, path: string, method = 'GET', body?: unknown, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { 'X-Requested-With': 'fetch', 'CF-Connecting-IP': '10.9.9.9', ...extra };
  if (email) headers['X-Dev-User-Email'] = email;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, body: ct.includes('json') ? await r.json() : await r.text(), headers: r.headers };
}

export const ADMIN = 'admin@teste.local';
export const ANALISE = 'analise@teste.local';
export const ORG = 'org@teste.local';
export const VIEW = 'view@teste.local';

let phoneSeq = 10000;
export function payload(over: Record<string, any> = {}) {
  const n = String(phoneSeq++).slice(-4);
  return {
    idempotencyKey: crypto.randomUUID(),
    fullName: 'Participante Fictícia ' + n,
    phone: `(11) 9${n}-${n}`,
    age: 30,
    inCell: false,
    atypicalMother: false,
    themes: [{ themeId: 'th_luto', justification: 'Motivo de teste.' }],
    consentAccepted: true,
    consentVersion: '1.0-rascunho',
    ...over,
  };
}
