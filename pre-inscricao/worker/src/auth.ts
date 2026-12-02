import type { AuthUser, Env, Role } from './types';
import { HttpError, nowIso, uuid, sha256Hex, clientIp } from './util';

// ===== Verificação do JWT do Cloudflare Access (RS256) =====
let jwksCache: { at: number; keys: JsonWebKey[]; domain: string } | null = null;

function b64urlToBytes(s: string) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

async function getJwks(domain: string): Promise<JsonWebKey[]> {
  if (jwksCache && jwksCache.domain === domain && Date.now() - jwksCache.at < 3600_000) return jwksCache.keys;
  const r = await fetch(`https://${domain}/cdn-cgi/access/certs`);
  if (!r.ok) throw new HttpError(503, 'Não foi possível validar a autenticação.');
  const body = (await r.json()) as { keys: JsonWebKey[] };
  jwksCache = { at: Date.now(), keys: body.keys, domain };
  return body.keys;
}

export async function verifyAccessJwt(token: string, env: Env): Promise<string> {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) throw new HttpError(500, 'Cloudflare Access não configurado.');
  const parts = token.split('.');
  if (parts.length !== 3) throw new HttpError(401, 'Token inválido.');
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  if (header.alg !== 'RS256') throw new HttpError(401, 'Token inválido.');
  const keys = await getJwks(env.ACCESS_TEAM_DOMAIN);
  const jwk = keys.find((k: any) => k.kid === header.kid);
  if (!jwk) throw new HttpError(401, 'Token inválido.');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new HttpError(401, 'Token inválido.');
  const now = Math.floor(Date.now() / 1000);
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) throw new HttpError(401, 'Token inválido.');
  if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) throw new HttpError(401, 'Token inválido.');
  if (typeof payload.exp !== 'number' || payload.exp < now) throw new HttpError(401, 'Sessão expirada.');
  if (!payload.email) throw new HttpError(401, 'Token sem e-mail.');
  return String(payload.email).toLowerCase();
}

async function resolveEmail(req: Request, env: Env): Promise<string> {
  if (env.AUTH_MODE === 'dev') {
    // Modo de desenvolvimento: proibido fora de development.
    if (env.ENVIRONMENT !== 'development') throw new HttpError(500, 'AUTH_MODE=dev não é permitido neste ambiente.');
    const e = req.headers.get('X-Dev-User-Email');
    if (!e) throw new HttpError(401, 'Não autenticado.');
    return e.toLowerCase();
  }
  const token = req.headers.get('Cf-Access-Jwt-Assertion') || getCookie(req, 'CF_Authorization');
  if (!token) throw new HttpError(401, 'Não autenticado.');
  return verifyAccessJwt(token, env);
}

function getCookie(req: Request, name: string) {
  const c = req.headers.get('Cookie') || '';
  const m = c.match(new RegExp('(?:^|; )' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}

/** Autentica e carrega o usuário + permissões do banco. Usuário precisa estar cadastrado e ativo. */
export async function authenticate(req: Request, env: Env): Promise<AuthUser> {
  const email = await resolveEmail(req, env);
  let row = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<any>();

  if (!row) {
    const bootstrap = (env.BOOTSTRAP_ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (bootstrap.includes(email)) {
      const ts = nowIso();
      await env.DB.prepare('INSERT INTO users (id,email,name,role_id,active,can_read_justifications,can_export_sensitive,created_at,updated_at) VALUES (?,?,?,?,1,1,1,?,?)')
        .bind(uuid(), email, email.split('@')[0], 'admin', ts, ts).run();
      row = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<any>();
    }
  }
  if (!row || !row.active) {
    await env.DB.prepare('INSERT INTO audit_logs (id,user_email,action,details,ip_hash,created_at) VALUES (?,?,?,?,?,?)')
      .bind(uuid(), email, 'auth.denied', JSON.stringify({ reason: row ? 'inactive' : 'not_registered' }), await sha256Hex(clientIp(req) + env.HASH_PEPPER), nowIso()).run();
    throw new HttpError(403, 'Acesso não autorizado. Solicite liberação a um administrador.');
  }
  if (row.locked_until && new Date(row.locked_until) > new Date()) throw new HttpError(423, 'Acesso temporariamente bloqueado.');

  const { results } = await env.DB.prepare('SELECT permission_id FROM role_permissions WHERE role_id = ?').bind(row.role_id).all<{ permission_id: string }>();
  const permissions = new Set(results.map((r) => r.permission_id));
  // Autorização específica para leitura de justificativas (ex.: equipe de organização)
  if (row.can_read_justifications && row.role_id !== 'visualizador') permissions.add('justifications.read');

  // last_login_at no máximo a cada 10 min para não gerar escrita a cada requisição
  if (!row.last_login_at || Date.now() - new Date(row.last_login_at).getTime() > 600_000) {
    await env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(nowIso(), row.id).run();
  }
  return {
    id: row.id, email: row.email, name: row.name, role: row.role_id as Role, permissions,
    canReadJustifications: permissions.has('justifications.read'),
    canExportSensitive: !!row.can_export_sensitive,
  };
}

export function requirePerm(u: AuthUser, ...perms: string[]) {
  if (!perms.some((p) => u.permissions.has(p))) throw new HttpError(403, 'Permissão insuficiente.');
}

/** Proteção CSRF para métodos que alteram estado: exige cabeçalho customizado e mesma origem. */
export function checkCsrf(req: Request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  if (req.headers.get('X-Requested-With') !== 'fetch') throw new HttpError(403, 'Requisição bloqueada (CSRF).');
  const origin = req.headers.get('Origin');
  if (origin && origin !== new URL(req.url).origin) throw new HttpError(403, 'Origem não permitida.');
}
