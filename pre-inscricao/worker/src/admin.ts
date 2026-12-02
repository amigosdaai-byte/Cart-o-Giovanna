import type { AuthUser, Env } from './types';
import { requirePerm } from './auth';
import { audit } from './audit';
import { decrypt } from './crypto';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from './settings';
import { syncCells } from './sheets';
import { AGE_BANDS, buildFilters } from './registrations';
import { HttpError, json, normalizeText, nowIso, readJson, uuid, formatPhone } from './util';

export async function dashboard(env: Env, user: AuthUser) {
  requirePerm(user, 'dashboard.view');
  const base = "FROM registrations r WHERE r.anonymized_at IS NULL";
  const totals = await env.DB.prepare(
    `SELECT COUNT(*) AS total,
      SUM(status='pendente_analise') AS pendentes, SUM(status='em_analise') AS em_analise, SUM(status='aprovada') AS aprovadas,
      SUM(status='parcialmente_aprovada') AS parciais, SUM(status='lista_espera') AS espera, SUM(status='nao_selecionada') AS nao_selecionadas,
      SUM(atypical_mother) AS maes_atipicas, SUM(in_cell) AS em_celula, SUM(in_cell=0) AS sem_celula, SUM(possible_duplicate) AS duplicadas,
      SUM(needs_cell_review) AS celula_conferir, SUM(contact_status='participacao_confirmada') AS confirmadas ${base}`,
  ).first<any>();
  const { results: themes } = await env.DB.prepare(
    `SELECT t.id, t.name, t.capacity, t.active,
      COUNT(rt.id) AS solicitacoes, SUM(rt.status='aprovado') AS aprovadas, SUM(rt.status IN ('pendente','em_analise')) AS pendentes,
      SUM(rt.status='lista_espera') AS espera, SUM(rt.status='nao_selecionado') AS nao_selecionadas
     FROM themes t LEFT JOIN registration_themes rt ON rt.theme_id = t.id AND rt.registration_id IN (SELECT id FROM registrations WHERE anonymized_at IS NULL)
     GROUP BY t.id ORDER BY t.sort_order`,
  ).all<any>();
  const { results: byDay } = await env.DB.prepare(
    `SELECT date(datetime(created_at, '-3 hours')) AS dia, COUNT(*) AS n ${base} GROUP BY dia ORDER BY dia DESC LIMIT 60`,
  ).all();
  const ageCase = AGE_BANDS.map(([label, a, b]) => `WHEN p.age BETWEEN ${a} AND ${b} THEN '${label}'`).join(' ');
  const { results: byAge } = await env.DB.prepare(
    `SELECT CASE ${ageCase} END AS faixa, COUNT(*) AS n FROM registrations r JOIN participants p ON p.id = r.participant_id WHERE r.anonymized_at IS NULL GROUP BY faixa`,
  ).all();
  return json({
    totals,
    themes: themes.map((t) => ({
      ...t,
      vagas_disponiveis: t.capacity === null ? null : Math.max(0, t.capacity - (t.aprovadas || 0)),
      ocupacao: t.capacity ? Math.round(((t.aprovadas || 0) / t.capacity) * 100) : null,
    })),
    byDay: byDay.reverse(),
    byAge: AGE_BANDS.map(([l]) => ({ faixa: l, n: (byAge as any[]).find((x) => x.faixa === l)?.n ?? 0 })),
  });
}

// ===== Temas e vagas =====
export async function listThemes(env: Env, user: AuthUser) {
  requirePerm(user, 'themes.view', 'themes.manage');
  const { results } = await env.DB.prepare(
    `SELECT t.*, (SELECT COUNT(*) FROM registration_themes WHERE theme_id = t.id AND status='aprovado') AS aprovadas,
      (SELECT COUNT(*) FROM registration_themes WHERE theme_id = t.id AND status='lista_espera') AS espera,
      (SELECT COUNT(*) FROM registration_themes WHERE theme_id = t.id) AS solicitacoes FROM themes t ORDER BY sort_order, name`,
  ).all();
  return json({ themes: results });
}

function validateTheme(b: any) {
  const name = String(b.name ?? '').trim();
  if (name.length < 2 || name.length > 60) throw new HttpError(422, 'Nome do tema inválido.');
  const capacity = b.capacity === null || b.capacity === '' || b.capacity === undefined ? null : Number(b.capacity);
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 0)) throw new HttpError(422, 'Capacidade inválida.');
  const iso = (v: any) => (v ? new Date(v).toISOString() : null);
  return {
    name, capacity,
    question: String(b.question ?? '').trim() || `Por que você deseja receber ministração sobre ${name}?`,
    active: b.active === false || b.active === 0 ? 0 : 1,
    opens_at: iso(b.opens_at), closes_at: iso(b.closes_at),
  };
}

export async function createTheme(req: Request, env: Env, user: AuthUser) {
  requirePerm(user, 'themes.manage');
  const t = validateTheme(await readJson(req));
  const slug = normalizeText(t.name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + uuid().slice(0, 4);
  const max = await env.DB.prepare('SELECT COALESCE(MAX(sort_order),0) AS m FROM themes').first<{ m: number }>();
  const id = 'th_' + uuid().slice(0, 12);
  const ts = nowIso();
  await env.DB.prepare('INSERT INTO themes (id, slug, name, question, active, capacity, sort_order, opens_at, closes_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, slug, t.name, t.question, t.active, t.capacity, (max?.m ?? 0) + 1, t.opens_at, t.closes_at, ts, ts).run();
  await audit(env, user, 'theme.created', 'theme', id, { name: t.name, capacity: t.capacity });
  return json({ id }, 201);
}

export async function updateTheme(req: Request, env: Env, user: AuthUser, id: string) {
  requirePerm(user, 'themes.manage');
  const t = validateTheme(await readJson(req));
  if (t.capacity !== null) {
    const a = await env.DB.prepare("SELECT COUNT(*) AS n FROM registration_themes WHERE theme_id = ? AND status = 'aprovado'").bind(id).first<{ n: number }>();
    if ((a?.n ?? 0) > t.capacity) throw new HttpError(409, `Já existem ${a?.n} aprovadas neste tema. A capacidade não pode ser menor que isso.`);
  }
  const r = await env.DB.prepare('UPDATE themes SET name=?, question=?, active=?, capacity=?, opens_at=?, closes_at=?, updated_at=? WHERE id=?')
    .bind(t.name, t.question, t.active, t.capacity, t.opens_at, t.closes_at, nowIso(), id).run();
  if (!r.meta.changes) throw new HttpError(404, 'Tema não encontrado.');
  await audit(env, user, 'theme.updated', 'theme', id, { name: t.name, capacity: t.capacity, active: t.active });
  return json({ ok: true });
}

export async function reorderThemes(req: Request, env: Env, user: AuthUser) {
  requirePerm(user, 'themes.manage');
  const { ids } = await readJson<{ ids: string[] }>(req);
  if (!Array.isArray(ids)) throw new HttpError(422, 'Lista inválida.');
  await env.DB.batch(ids.map((id, i) => env.DB.prepare('UPDATE themes SET sort_order = ?, updated_at = ? WHERE id = ?').bind(i + 1, nowIso(), id)));
  await audit(env, user, 'theme.reordered');
  return json({ ok: true });
}

export async function deleteTheme(env: Env, user: AuthUser, id: string) {
  requirePerm(user, 'themes.manage');
  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM registration_themes WHERE theme_id = ?').bind(id).first<{ n: number }>();
  if ((used?.n ?? 0) > 0) throw new HttpError(409, 'Este tema possui inscrições vinculadas e não pode ser excluído. Desative-o.');
  await env.DB.prepare('DELETE FROM themes WHERE id = ?').bind(id).run();
  await audit(env, user, 'theme.deleted', 'theme', id);
  return json({ ok: true });
}

// ===== Células =====
export async function cellsStatus(env: Env, user: AuthUser) {
  requirePerm(user, 'cells.view');
  const lastOk = await env.DB.prepare("SELECT * FROM synchronization_logs WHERE status='success' ORDER BY started_at DESC LIMIT 1").first();
  const last = await env.DB.prepare('SELECT * FROM synchronization_logs ORDER BY started_at DESC LIMIT 1').first<any>();
  const count = await env.DB.prepare('SELECT SUM(active) AS ativas, COUNT(*) AS total FROM cells').first();
  const { results: logs } = await env.DB.prepare('SELECT * FROM synchronization_logs ORDER BY started_at DESC LIMIT 20').all();
  const s = await getSettings(env);
  return json({
    lastSuccess: lastOk, last, failing: last?.status === 'error', counts: count, logs,
    configured: !!(env.CELULA_IN_SPREADSHEET_ID && env.GOOGLE_SERVICE_ACCOUNT_JSON), intervalHours: s.cells_sync_interval_hours,
  });
}

export async function listCells(req: Request, env: Env, user: AuthUser) {
  requirePerm(user, 'cells.view');
  const q = normalizeText(new URL(req.url).searchParams.get('q') || '');
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.external_id, c.name, c.leader_name, c.active, c.updated_at,
      (SELECT COUNT(*) FROM registrations r WHERE r.cell_id = c.id AND r.anonymized_at IS NULL) AS inscricoes
     FROM cells c WHERE (? = '' OR c.search_text LIKE ?) ORDER BY c.active DESC, c.name LIMIT 500`,
  ).bind(q, '%' + q + '%').all();
  return json({ cells: results });
}

export async function manualSync(env: Env, user: AuthUser) {
  requirePerm(user, 'cells.sync');
  const r = await syncCells(env, 'manual');
  await audit(env, user, 'cells.sync', 'cells', undefined, { ok: r.ok, cellsFound: (r as any).cellsFound });
  return json(r, r.ok ? 200 : 502);
}

// ===== Usuários =====
export async function listUsers(env: Env, user: AuthUser) {
  requirePerm(user, 'users.manage');
  const { results } = await env.DB.prepare('SELECT id, email, name, role_id, active, can_read_justifications, can_export_sensitive, last_login_at, created_at FROM users ORDER BY name').all();
  return json({ users: results });
}

export async function listAnalysts(env: Env, user: AuthUser) {
  requirePerm(user, 'registrations.view', 'registrations.view_approved');
  const { results } = await env.DB.prepare("SELECT id, name, email FROM users WHERE active = 1 AND role_id IN ('admin','analise') ORDER BY name").all();
  return json({ users: results });
}

const ROLES = ['admin', 'analise', 'organizacao', 'visualizador'];
export async function upsertUser(req: Request, env: Env, user: AuthUser, id?: string) {
  requirePerm(user, 'users.manage');
  const b = await readJson<any>(req);
  const email = String(b.email ?? '').trim().toLowerCase();
  if (!id && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(422, 'E-mail inválido.');
  if (!ROLES.includes(b.role_id)) throw new HttpError(422, 'Perfil inválido.');
  const name = String(b.name ?? '').trim().slice(0, 80);
  const flags = [b.active === false ? 0 : 1, b.can_read_justifications ? 1 : 0, b.can_export_sensitive ? 1 : 0];
  const ts = nowIso();
  if (id) {
    if (id === user.id && (b.role_id !== 'admin' || flags[0] === 0)) throw new HttpError(422, 'Você não pode remover seu próprio acesso de administrador.');
    const r = await env.DB.prepare('UPDATE users SET name=?, role_id=?, active=?, can_read_justifications=?, can_export_sensitive=?, updated_at=? WHERE id=?')
      .bind(name, b.role_id, ...flags, ts, id).run();
    if (!r.meta.changes) throw new HttpError(404, 'Usuário não encontrado.');
    await audit(env, user, 'user.updated', 'user', id, { role: b.role_id, active: flags[0], readJust: flags[1], exportSensitive: flags[2] });
    return json({ ok: true });
  }
  const exists = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (exists) throw new HttpError(409, 'Já existe um usuário com este e-mail.');
  const newId = uuid();
  await env.DB.prepare('INSERT INTO users (id, email, name, role_id, active, can_read_justifications, can_export_sensitive, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(newId, email, name || email.split('@')[0], b.role_id, ...flags, ts, ts).run();
  await audit(env, user, 'user.created', 'user', newId, { role: b.role_id });
  return json({ id: newId }, 201);
}

// ===== Configurações =====
export async function getAdminSettings(env: Env, user: AuthUser) {
  requirePerm(user, 'settings.manage');
  return json({ settings: await getSettings(env), env: {
    environment: env.ENVIRONMENT, turnstile: !!env.TURNSTILE_SECRET, sheetsConfigured: !!(env.CELULA_IN_SPREADSHEET_ID && env.GOOGLE_SERVICE_ACCOUNT_JSON),
    accessConfigured: !!(env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD),
  } });
}

export async function putSettings(req: Request, env: Env, user: AuthUser) {
  requirePerm(user, 'settings.manage');
  const b = await readJson<Record<string, unknown>>(req);
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(b)) {
    if (!(k in DEFAULT_SETTINGS)) continue;
    const def = (DEFAULT_SETTINGS as any)[k];
    if (def !== null && typeof def !== 'object' && v !== null && typeof v !== typeof def) throw new HttpError(422, `Valor inválido para ${k}.`);
    patch[k] = v;
  }
  if ('justification_max_chars' in patch && (Number(patch.justification_max_chars) < 50 || Number(patch.justification_max_chars) > 10000)) throw new HttpError(422, 'Limite de caracteres deve estar entre 50 e 10000.');
  if ('cells_sync_interval_hours' in patch && Number(patch.cells_sync_interval_hours) < 1) throw new HttpError(422, 'Intervalo mínimo de 1 hora.');
  if ('minors_enabled' in patch && patch.minors_enabled === true) {
    const s = await getSettings(env);
    if (!b.minors_procedure_confirmed) throw new HttpError(422, 'Para habilitar menores, confirme que a organização definiu critérios e procedimentos legais (consentimento dos responsáveis — art. 14 da LGPD).');
    void s;
  }
  // Mudança no texto do termo exige nova versão
  const cur = await getSettings(env);
  if (('consent_text' in patch && patch.consent_text !== cur.consent_text) || ('consent_checkbox_label' in patch && patch.consent_checkbox_label !== cur.consent_checkbox_label)) {
    if (!('consent_version' in patch) || patch.consent_version === cur.consent_version) throw new HttpError(422, 'Ao alterar o termo, informe uma nova versão.');
  }
  await saveSettings(env, patch, user.email);
  await audit(env, user, 'settings.updated', 'settings', undefined, { keys: Object.keys(patch) });
  return json({ ok: true });
}

export async function listAudit(req: Request, env: Env, user: AuthUser) {
  requirePerm(user, 'audit.view');
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get('page') || 1));
  const where: string[] = []; const params: unknown[] = [];
  if (sp.get('action')) { where.push('action LIKE ?'); params.push(sp.get('action') + '%'); }
  if (sp.get('user')) { where.push('user_email LIKE ?'); params.push('%' + sp.get('user') + '%'); }
  if (sp.get('entityId')) { where.push('entity_id = ?'); params.push(sp.get('entityId')); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const { results } = await env.DB.prepare(`SELECT * FROM audit_logs ${w} ORDER BY created_at DESC LIMIT 50 OFFSET ?`).bind(...params, (page - 1) * 50).all();
  return json({ items: results, page });
}

// ===== Relatórios =====
const REG_STATUS_LABEL: Record<string, string> = {
  pendente_analise: 'Pendente de análise', em_analise: 'Em análise', aprovada: 'Aprovada', parcialmente_aprovada: 'Parcialmente aprovada',
  lista_espera: 'Lista de espera', nao_selecionada: 'Não selecionada', cancelada: 'Cancelada',
};
const TH_STATUS_LABEL: Record<string, string> = {
  pendente: 'Pendente', em_analise: 'Em análise', aprovado: 'Aprovado', lista_espera: 'Lista de espera', nao_selecionado: 'Não selecionado', cancelado: 'Cancelado',
};

export async function report(req: Request, env: Env, user: AuthUser, type: string) {
  requirePerm(user, 'reports.view');
  const sp = new URL(req.url).searchParams;
  const format = sp.get('format') || 'json';
  const sensitive = sp.get('sensitive') === '1';
  let columns: string[] = []; let rows: unknown[][] = []; let title = '';

  const ageCase = AGE_BANDS.map(([l, a, b]) => `WHEN p.age BETWEEN ${a} AND ${b} THEN '${l}'`).join(' ');
  if (type === 'tema') {
    title = 'Solicitações por tema';
    const { results } = await env.DB.prepare(
      `SELECT t.name, t.capacity, COUNT(rt.id) n, SUM(rt.status='aprovado') a, SUM(rt.status IN ('pendente','em_analise')) p, SUM(rt.status='lista_espera') e, SUM(rt.status='nao_selecionado') ns
       FROM themes t LEFT JOIN registration_themes rt ON rt.theme_id = t.id GROUP BY t.id ORDER BY t.sort_order`).all<any>();
    columns = ['Tema', 'Vagas', 'Solicitações', 'Aprovadas', 'Pendentes', 'Lista de espera', 'Não selecionadas'];
    rows = results.map((r) => [r.name, r.capacity ?? 'Ilimitadas', r.n, r.a ?? 0, r.p ?? 0, r.e ?? 0, r.ns ?? 0]);
  } else if (type === 'status') {
    title = 'Inscrições por status';
    const { results } = await env.DB.prepare('SELECT status, COUNT(*) n FROM registrations WHERE anonymized_at IS NULL GROUP BY status').all<any>();
    columns = ['Status', 'Participantes']; rows = results.map((r) => [REG_STATUS_LABEL[r.status] ?? r.status, r.n]);
  } else if (type === 'celula') {
    title = 'Inscrições por célula';
    const { results } = await env.DB.prepare(
      `SELECT CASE WHEN in_cell=0 THEN 'Não participa de célula' WHEN cell_not_found=1 THEN 'Não encontrada: ' || COALESCE(cell_manual_text,'') ELSE cell_name_snapshot END AS c,
       COUNT(*) n, SUM(status IN ('aprovada','parcialmente_aprovada')) a FROM registrations WHERE anonymized_at IS NULL GROUP BY c ORDER BY n DESC`).all<any>();
    columns = ['Célula', 'Inscrições', 'Aprovadas (total/parcial)']; rows = results.map((r) => [r.c, r.n, r.a]);
  } else if (type === 'faixa_etaria') {
    title = 'Inscrições por faixa etária';
    const { results } = await env.DB.prepare(`SELECT CASE ${ageCase} END f, COUNT(*) n FROM registrations r JOIN participants p ON p.id=r.participant_id WHERE r.anonymized_at IS NULL GROUP BY f`).all<any>();
    columns = ['Faixa etária', 'Participantes']; rows = AGE_BANDS.map(([l]) => [l, results.find((x) => x.f === l)?.n ?? 0]);
  } else if (type === 'periodo') {
    title = 'Inscrições por dia';
    const { results } = await env.DB.prepare(`SELECT date(datetime(created_at,'-3 hours')) d, COUNT(*) n FROM registrations WHERE anonymized_at IS NULL GROUP BY d ORDER BY d`).all<any>();
    columns = ['Data', 'Inscrições']; rows = results.map((r) => [r.d.split('-').reverse().join('/'), r.n]);
  } else if (['inscricoes', 'confirmadas', 'lista_espera', 'maes_atipicas', 'aprovadas'].includes(type)) {
    const extra = new URLSearchParams(sp);
    if (type === 'confirmadas') { extra.set('contactStatus', 'participacao_confirmada'); title = 'Participantes confirmadas'; }
    else if (type === 'lista_espera') { extra.set('themeStatus', 'lista_espera'); title = 'Lista de espera'; }
    else if (type === 'maes_atipicas') { extra.set('atypical', '1'); title = 'Mães atípicas'; }
    else if (type === 'aprovadas') { extra.set('themeStatus', 'aprovado'); title = 'Participantes aprovadas'; }
    else title = 'Inscrições';
    const { where, params } = buildFilters(extra, user);
    if (sensitive) {
      if (!user.canExportSensitive || !user.canReadJustifications) throw new HttpError(403, 'Exportação de dados sensíveis não autorizada para seu usuário.');
    }
    const { results } = await env.DB.prepare(
      `SELECT r.id, r.protocol, p.full_name, p.phone, p.age, r.in_cell, COALESCE(r.cell_name_snapshot, r.cell_manual_text) cell, r.atypical_mother, r.status,
        r.contact_status, r.created_at FROM registrations r JOIN participants p ON p.id = r.participant_id WHERE ${where} ORDER BY p.full_name LIMIT 5000`,
    ).bind(...params).all<any>();
    const ids = results.map((r) => r.id);
    const themeRows = new Map<string, any[]>();
    for (let i = 0; i < ids.length; i += 90) {
      const chunk = ids.slice(i, i + 90);
      const { results: ts } = await env.DB.prepare(
        `SELECT rt.registration_id, t.name, rt.status, rt.justification_enc FROM registration_themes rt JOIN themes t ON t.id = rt.theme_id WHERE rt.registration_id IN (${chunk.map(() => '?').join(',')}) ORDER BY t.sort_order`,
      ).bind(...chunk).all<any>();
      for (const t of ts) (themeRows.get(t.registration_id) ?? themeRows.set(t.registration_id, []).get(t.registration_id)!).push(t);
    }
    const onlyApproved = !user.permissions.has('registrations.view');
    columns = ['Protocolo', 'Nome', 'Telefone', 'Idade', 'Em célula', 'Célula', 'Mãe atípica', 'Temas', 'Status', 'Contato', 'Data da inscrição'];
    if (sensitive) columns.push('Justificativas');
    rows = [];
    for (const r of results) {
      const ts = (themeRows.get(r.id) ?? []).filter((t) => !onlyApproved || t.status === 'aprovado');
      const row: unknown[] = [r.protocol, r.full_name, formatPhone(r.phone), r.age, r.in_cell ? 'Sim' : 'Não', r.cell ?? '', r.atypical_mother ? 'Sim' : 'Não',
        ts.map((t) => `${t.name} (${TH_STATUS_LABEL[t.status]})`).join('; '), REG_STATUS_LABEL[r.status], r.contact_status.replace(/_/g, ' '),
        new Date(r.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })];
      if (sensitive) row.push((await Promise.all(ts.map(async (t) => `${t.name}: ${await decrypt(env.DATA_ENCRYPTION_KEY, t.justification_enc) ?? ''}`))).join(' | '));
      rows.push(row);
    }
    await audit(env, user, sensitive ? 'export.sensitive' : 'export.list', 'report', type, { format, rows: rows.length });
  } else throw new HttpError(404, 'Relatório não encontrado.');

  const fname = `${type}-${new Date().toISOString().slice(0, 10)}`;
  if (format === 'csv') {
    const esc = (v: unknown) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita injeção de fórmulas
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const csv = '﻿' + [columns, ...rows].map((r) => r.map(esc).join(';')).join('\r\n');
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${fname}.csv"`, 'Cache-Control': 'no-store' } });
  }
  if (format === 'xls') {
    const x = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const cell = (v: unknown) => typeof v === 'number' ? `<Cell><Data ss:Type="Number">${v}</Data></Cell>` : `<Cell><Data ss:Type="String">${x(v)}</Data></Cell>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Styles><Style ss:ID="h"><Font ss:Bold="1"/></Style></Styles><Worksheet ss:Name="${x(title.slice(0, 30))}"><Table>
<Row>${columns.map((c) => `<Cell ss:StyleID="h"><Data ss:Type="String">${x(c)}</Data></Cell>`).join('')}</Row>
${rows.map((r) => `<Row>${r.map(cell).join('')}</Row>`).join('\n')}
</Table></Worksheet></Workbook>`;
    return new Response(xml, { headers: { 'Content-Type': 'application/vnd.ms-excel; charset=utf-8', 'Content-Disposition': `attachment; filename="${fname}.xls"`, 'Cache-Control': 'no-store' } });
  }
  return json({ title, columns, rows });
}
