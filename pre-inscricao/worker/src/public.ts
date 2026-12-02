import type { Env } from './types';
import { getSettings, isFormOpen, PUBLIC_SETTING_KEYS } from './settings';
import { encrypt } from './crypto';
import { rateLimit } from './ratelimit';
import { HttpError, json, normalizePhone, normalizeText, nowIso, protocolCode, readJson, sha256Hex, uuid, clientIp } from './util';

export async function activeThemes(env: Env) {
  const now = nowIso();
  const { results } = await env.DB.prepare(
    `SELECT id, slug, name, question FROM themes WHERE active = 1
     AND (opens_at IS NULL OR opens_at <= ?) AND (closes_at IS NULL OR closes_at >= ?) ORDER BY sort_order, name`,
  ).bind(now, now).all<{ id: string; slug: string; name: string; question: string }>();
  return results;
}

export async function publicConfig(env: Env) {
  const s = await getSettings(env);
  const pub: Record<string, unknown> = {};
  for (const k of PUBLIC_SETTING_KEYS) pub[k] = (s as any)[k];
  return json({
    settings: pub,
    formOpen: isFormOpen(s),
    themes: await activeThemes(env),
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
  }, 200, { 'Cache-Control': 'public, max-age=30' });
}

export async function searchCells(req: Request, env: Env) {
  await rateLimit(env, 'cells:' + (await sha256Hex(clientIp(req) + env.HASH_PEPPER)).slice(0, 16), 120, 60);
  const q = normalizeText(new URL(req.url).searchParams.get('q') || '').slice(0, 60);
  if (q.length < 2) return json({ cells: [] });
  const like = '%' + q.replace(/[%_\\]/g, (m) => '\\' + m) + '%';
  // Somente nome e líder (necessários à identificação). Nenhum telefone/endereço é armazenado.
  const { results } = await env.DB.prepare(
    "SELECT id, name, leader_name AS leader FROM cells WHERE active = 1 AND search_text LIKE ? ESCAPE '\\' ORDER BY name LIMIT 20",
  ).bind(like).all();
  return json({ cells: results }, 200, { 'Cache-Control': 'public, max-age=60' });
}

interface SubmitBody {
  idempotencyKey: string;
  fullName: string;
  phone: string;
  age: number | string;
  inCell: boolean | null;
  cellId?: string | null;
  cellNotFound?: boolean;
  cellManualText?: string;
  atypicalMother?: boolean;
  themes: { themeId: string; justification: string }[];
  consentAccepted: boolean;
  consentVersion: string;
  turnstileToken?: string;
  website?: string; // honeypot
}

export function validateSubmission(b: SubmitBody, opts: { maxChars: number; minAge: number; minorsEnabled: boolean; themeIds: Set<string> }) {
  const errors: Record<string, string> = {};
  const fullName = String(b.fullName ?? '').trim().replace(/\s+/g, ' ');
  if (fullName.length < 3 || !fullName.includes(' ')) errors.fullName = 'Informe seu nome completo.';
  else if (fullName.length > 120) errors.fullName = 'Nome muito longo.';
  const phone = normalizePhone(String(b.phone ?? ''));
  if (!phone) errors.phone = 'Informe um telefone/WhatsApp válido com DDD.';
  const age = Number(b.age);
  if (!Number.isInteger(age) || age < 1 || age > 120) errors.age = 'Informe uma idade válida.';
  else if (age < opts.minAge && !opts.minorsEnabled) errors.age = 'MINOR_BLOCKED';
  if (b.inCell !== true && b.inCell !== false) errors.inCell = 'Informe se está participando de uma célula.';
  if (b.inCell === true) {
    if (b.cellNotFound) {
      const t = String(b.cellManualText ?? '').trim();
      if (t.length < 2) errors.cell = 'Informe o nome da célula ou do líder.';
      else if (t.length > 150) errors.cell = 'Texto muito longo.';
    } else if (!b.cellId || typeof b.cellId !== 'string') errors.cell = 'Selecione sua célula.';
  }
  const themes = Array.isArray(b.themes) ? b.themes : [];
  if (themes.length === 0) errors.themes = 'Selecione pelo menos um tema.';
  const seen = new Set<string>();
  for (const t of themes) {
    if (!t || !opts.themeIds.has(t.themeId) || seen.has(t.themeId)) { errors.themes = 'Tema inválido.'; continue; }
    seen.add(t.themeId);
    const j = String(t.justification ?? '').trim();
    if (!j) errors['theme_' + t.themeId] = 'Explique brevemente o motivo desta escolha.';
    else if (j.length > opts.maxChars) errors['theme_' + t.themeId] = `Máximo de ${opts.maxChars} caracteres.`;
  }
  if (b.consentAccepted !== true) errors.consent = 'É necessário ler e aceitar o termo para enviar.';
  if (typeof b.idempotencyKey !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(b.idempotencyKey)) errors.form = 'Recarregue a página e tente novamente.';
  return { errors, clean: { fullName, phone: phone!, age, themes } };
}

async function verifyTurnstile(env: Env, token: string | undefined, ip: string) {
  if (!env.TURNSTILE_SECRET) {
    if (env.ENVIRONMENT === 'development') return; // somente desenvolvimento local/testes
    throw new HttpError(500, 'Proteção anti-robô não configurada.');
  }
  if (!token) throw new HttpError(400, 'Confirme que você não é um robô.');
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
  });
  const out = (await r.json()) as { success: boolean };
  if (!out.success) throw new HttpError(400, 'Verificação anti-robô falhou. Recarregue a página e tente novamente.');
}

export async function submitRegistration(req: Request, env: Env) {
  const ip = clientIp(req);
  const ipHash = await sha256Hex(ip + env.HASH_PEPPER);
  await rateLimit(env, 'submit:' + ipHash.slice(0, 16), 8, 600);

  const s = await getSettings(env);
  if (!isFormOpen(s)) throw new HttpError(403, 'As pré-inscrições não estão abertas no momento.');

  const b = await readJson<SubmitBody>(req);
  if (b.website) throw new HttpError(400, 'Envio inválido.'); // honeypot preenchido = robô

  // Idempotência: clique repetido / reenvio devolve o mesmo protocolo
  if (typeof b.idempotencyKey === 'string') {
    const prev = await env.DB.prepare('SELECT protocol FROM registrations WHERE idempotency_key = ?').bind(b.idempotencyKey).first<{ protocol: string }>();
    if (prev) return json({ protocol: prev.protocol, duplicateSubmit: true });
  }

  const themes = await activeThemes(env);
  const { errors, clean } = validateSubmission(b, {
    maxChars: s.justification_max_chars, minAge: s.minimum_age, minorsEnabled: s.minors_enabled,
    themeIds: new Set(themes.map((t) => t.id)),
  });
  if (errors.age === 'MINOR_BLOCKED') return json({ error: s.minors_blocked_message, code: 'MINOR_BLOCKED' }, 422);
  if (Object.keys(errors).length) return json({ error: 'Verifique os campos destacados.', fields: errors }, 422);
  if (b.consentVersion !== s.consent_version) throw new HttpError(409, 'O termo de privacidade foi atualizado. Recarregue a página e leia novamente.');

  await verifyTurnstile(env, b.turnstileToken, ip);

  let cell: { id: string; name: string; leader_name: string; external_id: string | null } | null = null;
  if (b.inCell && !b.cellNotFound) {
    cell = await env.DB.prepare('SELECT id, name, leader_name, external_id FROM cells WHERE id = ? AND active = 1').bind(b.cellId).first();
    if (!cell) return json({ error: 'Verifique os campos destacados.', fields: { cell: 'Célula não encontrada. Selecione novamente ou use "Não encontrei minha célula".' } }, 422);
  }

  const ts = nowIso();
  const participantId = uuid();
  const regId = uuid();
  const protocol = protocolCode();
  const dup = await env.DB.prepare('SELECT COUNT(*) AS n FROM participants p JOIN registrations r ON r.participant_id = p.id WHERE p.phone = ? AND r.anonymized_at IS NULL')
    .bind(clean.phone).first<{ n: number }>();
  const possibleDuplicate = (dup?.n ?? 0) > 0 ? 1 : 0;

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare('INSERT INTO participants (id, full_name, phone, age, created_at) VALUES (?,?,?,?,?)').bind(participantId, clean.fullName, clean.phone, clean.age, ts),
    env.DB.prepare(
      `INSERT INTO registrations (id, protocol, participant_id, idempotency_key, in_cell, cell_id, cell_external_id, cell_name_snapshot, cell_leader_snapshot,
        cell_not_found, cell_manual_text, needs_cell_review, atypical_mother, status, possible_duplicate, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'pendente_analise', ?,?,?)`,
    ).bind(regId, protocol, participantId, b.idempotencyKey, b.inCell ? 1 : 0, cell?.id ?? null, cell?.external_id ?? null, cell?.name ?? null, cell?.leader_name ?? null,
      b.inCell && b.cellNotFound ? 1 : 0, b.inCell && b.cellNotFound ? String(b.cellManualText).trim() : null, b.inCell && b.cellNotFound ? 1 : 0,
      b.atypicalMother ? 1 : 0, possibleDuplicate, ts, ts),
  ];
  // Somente os temas enviados (selecionados no momento do envio) são gravados.
  for (const t of clean.themes) {
    stmts.push(env.DB.prepare('INSERT INTO registration_themes (id, registration_id, theme_id, justification_enc, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)')
      .bind(uuid(), regId, t.themeId, await encrypt(env.DATA_ENCRYPTION_KEY, String(t.justification).trim()), 'pendente', ts, ts));
  }
  stmts.push(env.DB.prepare('INSERT INTO consent_records (id, registration_id, term_version, accepted, accepted_at, term_text_hash) VALUES (?,?,?,1,?,?)')
    .bind(uuid(), regId, s.consent_version, ts, await sha256Hex(s.consent_text + '\n' + s.consent_checkbox_label)));
  if (possibleDuplicate) {
    stmts.push(env.DB.prepare('UPDATE registrations SET possible_duplicate = 1 WHERE participant_id IN (SELECT id FROM participants WHERE phone = ?)').bind(clean.phone));
  }
  stmts.push(env.DB.prepare('INSERT INTO audit_logs (id, action, entity, entity_id, details, ip_hash, created_at) VALUES (?,?,?,?,?,?,?)')
    .bind(uuid(), 'registration.created', 'registration', regId, JSON.stringify({ themes: clean.themes.length, possibleDuplicate }), ipHash, ts));

  try {
    await env.DB.batch(stmts);
  } catch (e) {
    // Corrida entre dois envios com a mesma chave: devolve o protocolo já criado.
    const prev = await env.DB.prepare('SELECT protocol FROM registrations WHERE idempotency_key = ?').bind(b.idempotencyKey).first<{ protocol: string }>();
    if (prev) return json({ protocol: prev.protocol, duplicateSubmit: true });
    throw e;
  }
  return json({ protocol }, 201);
}
