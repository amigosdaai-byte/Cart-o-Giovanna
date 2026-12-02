import type { Env } from './types';
import { authenticate, checkCsrf } from './auth';
import { audit } from './audit';
import { HttpError, errorResponse, json, readJson, clientIp, sha256Hex } from './util';
import { publicConfig, searchCells, submitRegistration } from './public';
import { rateLimit, cleanupRateLimits } from './ratelimit';
import { maybeScheduledSync } from './sheets';
import { getSettings } from './settings';
import * as A from './admin';
import * as R from './registrations';

const CSP = "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; " +
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; " +
  "connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

function withSecurityHeaders(res: Response) {
  const r = new Response(res.body, res);
  r.headers.set('Content-Security-Policy', CSP);
  r.headers.set('X-Frame-Options', 'DENY');
  r.headers.set('X-Content-Type-Options', 'nosniff');
  r.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  r.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  r.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return r;
}

async function handleApi(req: Request, env: Env, url: URL): Promise<Response> {
  const p = url.pathname;
  const m = req.method;

  // ===== Público =====
  if (p === '/api/public/config' && m === 'GET') return publicConfig(env);
  if (p === '/api/public/cells' && m === 'GET') return searchCells(req, env);
  if (p === '/api/public/registrations' && m === 'POST') return submitRegistration(req, env);
  if (p === '/api/health') return json({ ok: true });

  // ===== Administrativo (autenticação + RBAC verificados no backend) =====
  if (!p.startsWith('/api/admin/')) throw new HttpError(404, 'Não encontrado.');
  await rateLimit(env, 'admin:' + (await sha256Hex(clientIp(req) + env.HASH_PEPPER)).slice(0, 16), 300, 60);
  checkCsrf(req);
  const u = await authenticate(req, env);
  const seg = p.slice('/api/admin/'.length).split('/');

  if (p === '/api/admin/me') return json({ email: u.email, name: u.name, role: u.role, permissions: [...u.permissions], canExportSensitive: u.canExportSensitive });
  if (p === '/api/admin/dashboard') return A.dashboard(env, u);
  if (p === '/api/admin/analysts') return A.listAnalysts(env, u);
  if (p === '/api/admin/whatsapp-templates') {
    if (!u.permissions.has('contact.manage')) throw new HttpError(403, 'Permissão insuficiente.');
    return json({ templates: (await getSettings(env)).whatsapp_templates });
  }

  if (seg[0] === 'registrations') {
    if (seg.length === 1 && m === 'GET') return R.listRegistrations(req, env, u);
    const id = seg[1];
    if (seg.length === 2 && m === 'GET') return R.getRegistration(env, u, id);
    if (seg.length === 2 && m === 'DELETE') { await R.deleteRegistration(env, u, id); return json({ ok: true }); }
    if (seg[2] === 'themes' && seg[4] === 'status' && m === 'POST') {
      const b = await readJson<{ status: any; reason?: string }>(req);
      return json(await R.setThemeStatus(env, u, id, seg[3], b.status, b.reason));
    }
    if (seg[2] === 'approve-all' && m === 'POST') return json(await R.approveAll(env, u, id));
    if (seg[2] === 'notes' && m === 'POST') { await R.addNote(env, u, id, (await readJson(req)).body); return json({ ok: true }); }
    if (seg[2] === 'assign' && m === 'POST') { await R.assign(env, u, id, (await readJson(req)).userId || null); return json({ ok: true }); }
    if (seg[2] === 'contact' && m === 'POST') { const b = await readJson(req); await R.setContact(env, u, id, b.status, b.templateKey); return json({ ok: true }); }
    if (seg[2] === 'cell' && m === 'POST') { await R.resolveCell(env, u, id, (await readJson(req)).cellId || null); return json({ ok: true }); }
    if (seg[2] === 'not-duplicate' && m === 'POST') { await R.markNotDuplicate(env, u, id); return json({ ok: true }); }
    if (seg[2] === 'anonymize' && m === 'POST') {
      if (!u.permissions.has('data.erase')) throw new HttpError(403, 'Permissão insuficiente.');
      await R.anonymizeRegistration(env, id, u, String((await readJson(req)).reason || 'pedido do titular'));
      return json({ ok: true });
    }
  }
  if (seg[0] === 'themes') {
    if (seg.length === 1 && m === 'GET') return A.listThemes(env, u);
    if (seg.length === 1 && m === 'POST') return A.createTheme(req, env, u);
    if (seg[1] === 'reorder' && m === 'POST') return A.reorderThemes(req, env, u);
    if (seg.length === 2 && m === 'PUT') return A.updateTheme(req, env, u, seg[1]);
    if (seg.length === 2 && m === 'DELETE') return A.deleteTheme(env, u, seg[1]);
  }
  if (seg[0] === 'cells') {
    if (seg.length === 1 && m === 'GET') return A.listCells(req, env, u);
    if (seg[1] === 'status') return A.cellsStatus(env, u);
    if (seg[1] === 'sync' && m === 'POST') return A.manualSync(env, u);
  }
  if (seg[0] === 'users') {
    if (seg.length === 1 && m === 'GET') return A.listUsers(env, u);
    if (seg.length === 1 && m === 'POST') return A.upsertUser(req, env, u);
    if (seg.length === 2 && m === 'PUT') return A.upsertUser(req, env, u, seg[1]);
  }
  if (seg[0] === 'settings') {
    if (m === 'GET') return A.getAdminSettings(env, u);
    if (m === 'PUT') return A.putSettings(req, env, u);
  }
  if (seg[0] === 'audit' && m === 'GET') return A.listAudit(req, env, u);
  if (seg[0] === 'reports' && seg[1] && m === 'GET') return A.report(req, env, u, seg[1]);
  if (seg[0] === 'retention' && seg[1] === 'run' && m === 'POST') {
    if (!u.permissions.has('data.erase')) throw new HttpError(403, 'Permissão insuficiente.');
    const s = await getSettings(env);
    return json(await R.applyRetention(env, u, s.retention_days));
  }
  throw new HttpError(404, 'Não encontrado.');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { return withSecurityHeaders(await handleApi(req, env, url)); }
      catch (e) { return withSecurityHeaders(errorResponse(e)); }
    }
    return withSecurityHeaders(await env.ASSETS.fetch(req));
  },

  async scheduled(_c: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil((async () => {
      await maybeScheduledSync(env);
      await cleanupRateLimits(env);
      // Retenção automática: diariamente às 03h UTC
      if (new Date().getUTCHours() === 3) {
        const s = await getSettings(env);
        const r = await R.applyRetention(env, null, s.retention_days);
        if (r.anonymized) await audit(env, null, 'retention.applied', undefined, undefined, r);
      }
    })());
  },
} satisfies ExportedHandler<Env>;
