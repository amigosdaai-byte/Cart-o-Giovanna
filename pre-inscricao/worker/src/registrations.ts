import type { AuthUser, Env } from './types';
import { requirePerm } from './auth';
import { decrypt, encrypt } from './crypto';
import { computeOverallStatus, requiresReason, THEME_STATUSES, type ThemeStatus } from './status';
import { HttpError, json, normalizePhone, normalizeText, nowIso, uuid } from './util';
import { audit } from './audit';

export const AGE_BANDS: [string, number, number][] = [
  ['Menor de 18', 0, 17], ['18–24', 18, 24], ['25–34', 25, 34], ['35–44', 35, 44], ['45–59', 45, 59], ['60+', 60, 200],
];

/** Monta WHERE com parâmetros (sempre parametrizado: sem SQL Injection). */
export function buildFilters(sp: URLSearchParams, user: AuthUser) {
  const where: string[] = ['r.anonymized_at IS NULL'];
  const params: unknown[] = [];
  const add = (sql: string, ...p: unknown[]) => { where.push(sql); params.push(...p); };

  // Equipe de organização: somente participantes com algum tema aprovado
  if (!user.permissions.has('registrations.view')) {
    if (!user.permissions.has('registrations.view_approved')) throw new HttpError(403, 'Permissão insuficiente.');
    add("EXISTS (SELECT 1 FROM registration_themes x WHERE x.registration_id = r.id AND x.status = 'aprovado')");
  }
  const q = sp.get('q');
  if (q) add("(p.full_name LIKE ? ESCAPE '\\' OR r.protocol = ?)", '%' + q.trim().replace(/[%_\\]/g, (m) => '\\' + m) + '%', q.trim().toUpperCase());
  const phone = sp.get('phone');
  if (phone) {
    const n = normalizePhone(phone);
    const digits = phone.replace(/\D/g, '');
    if (n) add('p.phone = ?', n); else if (digits.length >= 4) add('p.phone LIKE ?', '%' + digits + '%');
  }
  const ageMin = sp.get('ageMin'); if (ageMin) add('p.age >= ?', Number(ageMin));
  const ageMax = sp.get('ageMax'); if (ageMax) add('p.age <= ?', Number(ageMax));
  const band = sp.get('ageBand');
  if (band) { const b = AGE_BANDS.find((x) => x[0] === band); if (b) add('p.age BETWEEN ? AND ?', b[1], b[2]); }
  const theme = sp.get('themeId');
  const themeStatus = sp.get('themeStatus');
  if (theme && themeStatus) add('EXISTS (SELECT 1 FROM registration_themes x WHERE x.registration_id = r.id AND x.theme_id = ? AND x.status = ?)', theme, themeStatus);
  else if (theme) add('EXISTS (SELECT 1 FROM registration_themes x WHERE x.registration_id = r.id AND x.theme_id = ?)', theme);
  else if (themeStatus) add('EXISTS (SELECT 1 FROM registration_themes x WHERE x.registration_id = r.id AND x.status = ?)', themeStatus);
  const cellId = sp.get('cellId'); if (cellId) add('r.cell_id = ?', cellId);
  const cellName = sp.get('cell');
  if (cellName) add("(r.cell_name_snapshot LIKE ? OR r.cell_manual_text LIKE ? OR r.cell_leader_snapshot LIKE ?)", ...Array(3).fill('%' + cellName.trim() + '%'));
  const inCell = sp.get('inCell'); if (inCell === '1' || inCell === '0') add('r.in_cell = ?', Number(inCell));
  const atyp = sp.get('atypical'); if (atyp === '1' || atyp === '0') add('r.atypical_mother = ?', Number(atyp));
  const status = sp.getAll('status').filter(Boolean);
  if (status.length) add(`r.status IN (${status.map(() => '?').join(',')})`, ...status);
  const from = sp.get('from'); if (from) add('r.created_at >= ?', new Date(from + 'T00:00:00-03:00').toISOString());
  const to = sp.get('to'); if (to) add('r.created_at <= ?', new Date(to + 'T23:59:59.999-03:00').toISOString());
  const assigned = sp.get('assignedUserId');
  if (assigned === 'none') add('r.assigned_user_id IS NULL'); else if (assigned) add('r.assigned_user_id = ?', assigned);
  if (sp.get('duplicate') === '1') add('r.possible_duplicate = 1');
  if (sp.get('needsCellReview') === '1') add('r.needs_cell_review = 1');
  const contact = sp.get('contactStatus'); if (contact) add('r.contact_status = ?', contact);
  return { where: where.join(' AND '), params };
}

export async function listRegistrations(req: Request, env: Env, user: AuthUser) {
  const sp = new URL(req.url).searchParams;
  const { where, params } = buildFilters(sp, user);
  const page = Math.max(1, Number(sp.get('page') || 1));
  const pageSize = Math.min(100, Math.max(5, Number(sp.get('pageSize') || 25)));
  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM registrations r JOIN participants p ON p.id = r.participant_id WHERE ${where}`).bind(...params).first<{ n: number }>();
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.protocol, p.full_name, p.phone, p.age, r.in_cell, COALESCE(r.cell_name_snapshot, r.cell_manual_text) AS cell_name,
      r.cell_not_found, r.needs_cell_review, r.atypical_mother, r.created_at, r.status, r.possible_duplicate, r.contact_status,
      u.name AS assigned_name, u.email AS assigned_email,
      (SELECT json_group_array(json_object('name', t.name, 'status', rt.status)) FROM registration_themes rt JOIN themes t ON t.id = rt.theme_id
        WHERE rt.registration_id = r.id ${user.permissions.has('registrations.view') ? '' : "AND rt.status = 'aprovado'"}) AS themes
     FROM registrations r JOIN participants p ON p.id = r.participant_id LEFT JOIN users u ON u.id = r.assigned_user_id
     WHERE ${where} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
  ).bind(...params, pageSize, (page - 1) * pageSize).all<any>();
  return json({ total: total?.n ?? 0, page, pageSize, items: results.map((r) => ({ ...r, themes: JSON.parse(r.themes || '[]') })) });
}

async function loadReg(env: Env, id: string, user: AuthUser) {
  const r = await env.DB.prepare(
    `SELECT r.*, p.full_name, p.phone, p.age, u.name AS assigned_name, u.email AS assigned_email
     FROM registrations r JOIN participants p ON p.id = r.participant_id LEFT JOIN users u ON u.id = r.assigned_user_id WHERE r.id = ?`,
  ).bind(id).first<any>();
  if (!r) throw new HttpError(404, 'Inscrição não encontrada.');
  if (!user.permissions.has('registrations.view')) {
    // Proteção contra manipulação de ID: organização só abre inscrições com tema aprovado.
    const ok = await env.DB.prepare("SELECT 1 FROM registration_themes WHERE registration_id = ? AND status = 'aprovado'").bind(id).first();
    if (!ok || !user.permissions.has('registrations.view_approved')) throw new HttpError(404, 'Inscrição não encontrada.');
  }
  return r;
}

export async function getRegistration(env: Env, user: AuthUser, id: string) {
  const r = await loadReg(env, id, user);
  const full = user.permissions.has('registrations.view');
  const { results: themes } = await env.DB.prepare(
    `SELECT rt.id, rt.theme_id, t.name, rt.status, rt.justification_enc, rt.decided_at, u.name AS decided_by_name
     FROM registration_themes rt JOIN themes t ON t.id = rt.theme_id LEFT JOIN users u ON u.id = rt.decided_by
     WHERE rt.registration_id = ? ${full ? '' : "AND rt.status = 'aprovado'"} ORDER BY t.sort_order`,
  ).bind(id).all<any>();
  const canRead = user.canReadJustifications;
  const out: any = {
    id: r.id, protocol: r.protocol, fullName: r.full_name, phone: r.phone, age: r.age, inCell: !!r.in_cell,
    cellName: r.cell_name_snapshot, cellLeader: r.cell_leader_snapshot, cellExternalId: r.cell_external_id, cellNotFound: !!r.cell_not_found,
    cellManualText: r.cell_manual_text, needsCellReview: !!r.needs_cell_review, atypicalMother: !!r.atypical_mother,
    status: r.status, possibleDuplicate: !!r.possible_duplicate, contactStatus: r.contact_status, createdAt: r.created_at,
    assignedUserId: r.assigned_user_id, assignedName: r.assigned_name || r.assigned_email,
    canReadJustifications: canRead,
    themes: await Promise.all(themes.map(async (t) => ({
      id: t.id, themeId: t.theme_id, name: t.name, status: t.status, decidedAt: t.decided_at, decidedBy: t.decided_by_name,
      justification: canRead ? await decrypt(env.DATA_ENCRYPTION_KEY, t.justification_enc) : null,
    }))),
  };
  if (full) {
    const { results: hist } = await env.DB.prepare(
      `SELECT h.id, h.from_status, h.to_status, h.reason_enc, h.created_at, t.name AS theme_name, u.name AS user_name, u.email AS user_email
       FROM approval_history h LEFT JOIN registration_themes rt ON rt.id = h.registration_theme_id LEFT JOIN themes t ON t.id = rt.theme_id
       LEFT JOIN users u ON u.id = h.user_id WHERE h.registration_id = ? ORDER BY h.created_at DESC`,
    ).bind(id).all<any>();
    out.history = await Promise.all(hist.map(async (h) => ({
      id: h.id, from: h.from_status, to: h.to_status, theme: h.theme_name, at: h.created_at, by: h.user_name || h.user_email,
      reason: user.permissions.has('notes.read') ? await decrypt(env.DATA_ENCRYPTION_KEY, h.reason_enc) : null,
    })));
    const dups = await env.DB.prepare(
      `SELECT r2.id, r2.protocol, r2.created_at, r2.status FROM registrations r2 WHERE r2.participant_id IN (SELECT id FROM participants WHERE phone = ?) AND r2.id != ? AND r2.anonymized_at IS NULL`,
    ).bind(r.phone, id).all();
    out.duplicates = dups.results;
    const consent = await env.DB.prepare('SELECT term_version, accepted_at FROM consent_records WHERE registration_id = ?').bind(id).first();
    out.consent = consent;
  }
  if (user.permissions.has('notes.read')) {
    const { results: notes } = await env.DB.prepare(
      'SELECT n.id, n.body_enc, n.created_at, u.name, u.email FROM internal_notes n JOIN users u ON u.id = n.user_id WHERE n.registration_id = ? ORDER BY n.created_at DESC',
    ).bind(id).all<any>();
    out.notes = await Promise.all(notes.map(async (n) => ({ id: n.id, at: n.created_at, by: n.name || n.email, body: await decrypt(env.DATA_ENCRYPTION_KEY, n.body_enc) })));
  }
  const { results: contacts } = await env.DB.prepare(
    'SELECT c.contact_status, c.template_key, c.created_at, u.name, u.email FROM contact_history c LEFT JOIN users u ON u.id = c.user_id WHERE c.registration_id = ? ORDER BY c.created_at DESC',
  ).bind(id).all<any>();
  out.contacts = contacts.map((c) => ({ status: c.contact_status, template: c.template_key, at: c.created_at, by: c.name || c.email }));
  // Auditoria de acesso a dados sensíveis
  if (canRead) await audit(env, user, 'registration.view_sensitive', 'registration', id);
  return json(out);
}

async function recomputeStatus(env: Env, regId: string) {
  const { results } = await env.DB.prepare('SELECT status FROM registration_themes WHERE registration_id = ?').bind(regId).all<{ status: ThemeStatus }>();
  const st = computeOverallStatus(results.map((r) => r.status));
  await env.DB.prepare('UPDATE registrations SET status = ?, updated_at = ? WHERE id = ?').bind(st, nowIso(), regId).run();
  return st;
}

/**
 * Altera o status de um tema. A aprovação é uma única instrução UPDATE condicionada à
 * contagem de aprovadas < capacidade: atômica no D1 (escritas serializadas), o que impede
 * ultrapassar o limite mesmo com dois administradores aprovando ao mesmo tempo.
 */
export async function setThemeStatus(env: Env, user: AuthUser, regId: string, rtId: string, to: ThemeStatus, reason?: string) {
  requirePerm(user, 'registrations.decide');
  if (!THEME_STATUSES.includes(to)) throw new HttpError(400, 'Status inválido.');
  await loadReg(env, regId, user);
  const rt = await env.DB.prepare('SELECT id, theme_id, status FROM registration_themes WHERE id = ? AND registration_id = ?').bind(rtId, regId).first<{ id: string; theme_id: string; status: ThemeStatus }>();
  if (!rt) throw new HttpError(404, 'Tema não encontrado nesta inscrição.');
  if (rt.status === to) return { changed: false, status: await recomputeStatus(env, regId) };
  const why = String(reason ?? '').trim();
  if (requiresReason(rt.status, to) && why.length < 3) throw new HttpError(422, 'Informe a justificativa interna para esta decisão.');
  if (why.length > 2000) throw new HttpError(422, 'Justificativa muito longa.');
  const ts = nowIso();
  let res: D1Result;
  if (to === 'aprovado') {
    res = await env.DB.prepare(
      `UPDATE registration_themes SET status = 'aprovado', decided_by = ?, decided_at = ?, updated_at = ?
       WHERE id = ? AND status = ? AND (
         (SELECT capacity FROM themes WHERE id = ?) IS NULL OR
         (SELECT COUNT(*) FROM registration_themes WHERE theme_id = ? AND status = 'aprovado') < (SELECT capacity FROM themes WHERE id = ?))`,
    ).bind(user.id, ts, ts, rtId, rt.status, rt.theme_id, rt.theme_id, rt.theme_id).run();
    if (!res.meta.changes) {
      const cur = await env.DB.prepare('SELECT status FROM registration_themes WHERE id = ?').bind(rtId).first<{ status: string }>();
      if (cur?.status !== rt.status) throw new HttpError(409, 'Esta inscrição foi alterada por outra pessoa. Atualize a página.');
      throw new HttpError(409, 'Vagas esgotadas para este tema. Para aprovar, aumente a capacidade em "Temas e vagas" ou use a lista de espera.');
    }
  } else {
    res = await env.DB.prepare('UPDATE registration_themes SET status = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ? AND status = ?')
      .bind(to, user.id, ts, ts, rtId, rt.status).run();
    if (!res.meta.changes) throw new HttpError(409, 'Esta inscrição foi alterada por outra pessoa. Atualize a página.');
  }
  await env.DB.prepare('INSERT INTO approval_history (id, registration_id, registration_theme_id, from_status, to_status, reason_enc, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .bind(uuid(), regId, rtId, rt.status, to, why ? await encrypt(env.DATA_ENCRYPTION_KEY, why) : null, user.id, ts).run();
  const status = await recomputeStatus(env, regId);
  await audit(env, user, 'theme.status_changed', 'registration', regId, { theme: rt.theme_id, from: rt.status, to });
  return { changed: true, status };
}

export async function approveAll(env: Env, user: AuthUser, regId: string) {
  requirePerm(user, 'registrations.decide');
  const { results } = await env.DB.prepare("SELECT id, status FROM registration_themes WHERE registration_id = ? AND status IN ('pendente','em_analise','lista_espera')").bind(regId).all<{ id: string }>();
  const failures: string[] = [];
  for (const r of results) {
    try { await setThemeStatus(env, user, regId, r.id, 'aprovado', 'Aprovação de todos os temas'); }
    catch (e) { failures.push(e instanceof HttpError ? e.message : 'erro'); }
  }
  return { approved: results.length - failures.length, failures };
}

export async function addNote(env: Env, user: AuthUser, regId: string, body: string) {
  requirePerm(user, 'notes.write');
  await loadReg(env, regId, user);
  const t = String(body ?? '').trim();
  if (!t || t.length > 4000) throw new HttpError(422, 'Observação vazia ou muito longa.');
  await env.DB.prepare('INSERT INTO internal_notes (id, registration_id, user_id, body_enc, created_at) VALUES (?,?,?,?,?)')
    .bind(uuid(), regId, user.id, await encrypt(env.DATA_ENCRYPTION_KEY, t), nowIso()).run();
  await audit(env, user, 'note.created', 'registration', regId);
}

export async function assign(env: Env, user: AuthUser, regId: string, userId: string | null) {
  requirePerm(user, 'registrations.decide');
  await loadReg(env, regId, user);
  if (userId) {
    const u = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND active = 1 AND role_id IN ('admin','analise')").bind(userId).first();
    if (!u) throw new HttpError(422, 'Responsável inválido.');
  }
  await env.DB.prepare("UPDATE registrations SET assigned_user_id = ?, updated_at = ? WHERE id = ?").bind(userId, nowIso(), regId).run();
  // Ao atribuir, temas pendentes passam a "em análise"
  if (userId) {
    await env.DB.prepare("UPDATE registration_themes SET status = 'em_analise', updated_at = ? WHERE registration_id = ? AND status = 'pendente'").bind(nowIso(), regId).run();
    await recomputeStatus(env, regId);
  }
  await audit(env, user, 'registration.assigned', 'registration', regId, { assignedUserId: userId });
}

export const CONTACT_STATUSES = ['aguardando_contato', 'contatada', 'aguardando_resposta', 'participacao_confirmada', 'desistiu'];
export async function setContact(env: Env, user: AuthUser, regId: string, status: string, templateKey?: string) {
  requirePerm(user, 'contact.manage');
  if (!CONTACT_STATUSES.includes(status)) throw new HttpError(400, 'Status de contato inválido.');
  await loadReg(env, regId, user);
  const ts = nowIso();
  await env.DB.batch([
    env.DB.prepare('UPDATE registrations SET contact_status = ?, updated_at = ? WHERE id = ?').bind(status, ts, regId),
    env.DB.prepare('INSERT INTO contact_history (id, registration_id, contact_status, template_key, user_id, created_at) VALUES (?,?,?,?,?,?)')
      .bind(uuid(), regId, status, templateKey ?? null, user.id, ts),
  ]);
  await audit(env, user, 'contact.updated', 'registration', regId, { status, templateKey });
}

export async function resolveCell(env: Env, user: AuthUser, regId: string, cellId: string | null) {
  requirePerm(user, 'registrations.decide');
  await loadReg(env, regId, user);
  const ts = nowIso();
  if (cellId) {
    const c = await env.DB.prepare('SELECT id, name, leader_name, external_id FROM cells WHERE id = ?').bind(cellId).first<any>();
    if (!c) throw new HttpError(404, 'Célula não encontrada.');
    await env.DB.prepare('UPDATE registrations SET cell_id=?, cell_external_id=?, cell_name_snapshot=?, cell_leader_snapshot=?, needs_cell_review=0, updated_at=? WHERE id=?')
      .bind(c.id, c.external_id, c.name, c.leader_name, ts, regId).run();
  } else {
    await env.DB.prepare('UPDATE registrations SET needs_cell_review=0, updated_at=? WHERE id=?').bind(ts, regId).run();
  }
  await audit(env, user, 'registration.cell_reviewed', 'registration', regId, { cellId });
}

export async function markNotDuplicate(env: Env, user: AuthUser, regId: string) {
  requirePerm(user, 'registrations.decide');
  await loadReg(env, regId, user);
  await env.DB.prepare('UPDATE registrations SET possible_duplicate = 0, updated_at = ? WHERE id = ?').bind(nowIso(), regId).run();
  await audit(env, user, 'registration.duplicate_cleared', 'registration', regId);
}

/** Anonimização (atendimento a pedido de exclusão ou política de retenção). Mantém apenas dados estatísticos. */
export async function anonymizeRegistration(env: Env, regId: string, by: AuthUser | null, reason: string) {
  const r = await env.DB.prepare('SELECT participant_id FROM registrations WHERE id = ?').bind(regId).first<{ participant_id: string }>();
  if (!r) throw new HttpError(404, 'Inscrição não encontrada.');
  const ts = nowIso();
  await env.DB.batch([
    env.DB.prepare("UPDATE participants SET full_name = 'Anonimizada', phone = '0', anonymized_at = ? WHERE id = ?").bind(ts, r.participant_id),
    env.DB.prepare('UPDATE registrations SET cell_manual_text = NULL, idempotency_key = ?, anonymized_at = ?, updated_at = ? WHERE id = ?').bind('anon-' + uuid(), ts, ts, regId),
    env.DB.prepare('UPDATE registration_themes SET justification_enc = NULL WHERE registration_id = ?').bind(regId),
    env.DB.prepare('DELETE FROM internal_notes WHERE registration_id = ?').bind(regId),
    env.DB.prepare('UPDATE approval_history SET reason_enc = NULL WHERE registration_id = ?').bind(regId),
  ]);
  await audit(env, by, 'registration.anonymized', 'registration', regId, { reason: reason.slice(0, 100) });
}

export async function deleteRegistration(env: Env, user: AuthUser, regId: string) {
  requirePerm(user, 'data.erase');
  const r = await env.DB.prepare('SELECT participant_id FROM registrations WHERE id = ?').bind(regId).first<{ participant_id: string }>();
  if (!r) throw new HttpError(404, 'Inscrição não encontrada.');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM registrations WHERE id = ?').bind(regId),
    env.DB.prepare('DELETE FROM participants WHERE id = ? AND NOT EXISTS (SELECT 1 FROM registrations WHERE participant_id = ?)').bind(r.participant_id, r.participant_id),
  ]);
  await audit(env, user, 'registration.deleted', 'registration', regId);
}

export async function applyRetention(env: Env, by: AuthUser | null, days: number) {
  if (!days || days < 30) return { anonymized: 0 };
  const cutoff = new Date(Date.now() - days * 86400_000).toISOString();
  const { results } = await env.DB.prepare('SELECT id FROM registrations WHERE anonymized_at IS NULL AND created_at < ? LIMIT 200').bind(cutoff).all<{ id: string }>();
  for (const r of results) await anonymizeRegistration(env, r.id, by, `retenção ${days} dias`);
  return { anonymized: results.length };
}

export { normalizeText };
