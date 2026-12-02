import type { Env } from './types';
import { getSettings } from './settings';
import { normalizeText, nowIso, uuid, sha256Hex } from './util';

// Integração SOMENTE LEITURA com a planilha Célula IN.
// Usa conta de serviço Google (escopo spreadsheets.readonly). Apenas as colunas de
// identificação (id, nome da célula, líder, situação) são mantidas; telefones, endereços
// e quaisquer outras colunas são descartados em memória e nunca armazenados nem expostos.

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

function b64url(bytes: Uint8Array | string) {
  const b = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function googleAccessToken(saJson: string): Promise<string> {
  const sa = JSON.parse(saJson) as { client_email: string; private_key: string; token_uri?: string };
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const unsigned = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' +
    b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: tokenUri, iat: now, exp: now + 3600 }));
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  const r = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + b64url(sig) }),
  });
  if (!r.ok) throw new Error(`Falha na autenticação Google (HTTP ${r.status})`);
  return ((await r.json()) as { access_token: string }).access_token;
}

export interface ColumnMap { id?: number; name: number; leader?: number; status?: number; headerRow: number }

/** Detecta as colunas relevantes pelo cabeçalho (tolerante a acentos e variações). */
export function detectColumns(rows: string[][]): ColumnMap | null {
  for (let h = 0; h < Math.min(rows.length, 10); h++) {
    const hdr = rows[h].map((c) => normalizeText(String(c ?? '')));
    if (hdr.filter(Boolean).length < 2) continue; // linha de título, não de cabeçalho
    const find = (re: RegExp, exclude?: RegExp) => hdr.findIndex((c) => re.test(c) && !(exclude && exclude.test(c)));
    let name = find(/^(nome (da )?celula|celula|nome celula|celulas?)$/);
    if (name < 0) name = find(/celula/, /lider|telefone|whats|endereco|id|codigo|status|ativ|situac|dia|hora|bairro|supervis|rede|anfitri/);
    if (name < 0) continue;
    const leader = find(/lider/, /telefone|whats|fone|celular|email|co-?lider|auxiliar/);
    const id = find(/^(id|codigo|cod|id (da )?celula|codigo (da )?celula)$/);
    const status = find(/^(status|situacao|ativa?|ativo|situacao (da )?celula|status (da )?celula)$/);
    return { headerRow: h, name, leader: leader >= 0 ? leader : undefined, id: id >= 0 ? id : undefined, status: status >= 0 ? status : undefined };
  }
  return null;
}

const INACTIVE = /^(inativ|desativ|encerrad|fechad|suspens|multiplicad[ao] e encerrad|nao|false|0$)/;

export interface CellRecord { externalId: string | null; name: string; leader: string; active: boolean; dedupeKey: string; searchText: string }

/** Converte linhas da planilha em células, aplicando filtro de ativas e eliminação de duplicidades. */
export function parseCells(rows: string[][]): { cells: CellRecord[]; map: ColumnMap } {
  const map = detectColumns(rows);
  if (!map) throw new Error('Cabeçalho da planilha não reconhecido: nenhuma coluna de nome da célula encontrada.');
  const seen = new Map<string, CellRecord>();
  for (const row of rows.slice(map.headerRow + 1)) {
    const name = String(row[map.name] ?? '').trim().replace(/\s+/g, ' ');
    if (!name) continue;
    const leader = map.leader !== undefined ? String(row[map.leader] ?? '').trim().replace(/\s+/g, ' ') : '';
    const externalId = map.id !== undefined ? String(row[map.id] ?? '').trim() || null : null;
    const statusRaw = map.status !== undefined ? normalizeText(String(row[map.status] ?? '')) : '';
    const active = !statusRaw || !INACTIVE.test(statusRaw);
    const dedupeKey = externalId ? `id:${externalId}` : `n:${normalizeText(name)}|${normalizeText(leader)}`;
    const rec: CellRecord = { externalId, name, leader, active, dedupeKey, searchText: normalizeText(`${name} ${leader}`) };
    const prev = seen.get(dedupeKey);
    if (!prev || (!prev.active && rec.active)) seen.set(dedupeKey, rec);
  }
  return { cells: [...seen.values()], map };
}

async function fetchSheetRows(env: Env, range: string): Promise<string[][]> {
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON || !env.CELULA_IN_SPREADSHEET_ID) {
    throw new Error('Integração não configurada: defina CELULA_IN_SPREADSHEET_ID e o secret GOOGLE_SERVICE_ACCOUNT_JSON.');
  }
  const token = await googleAccessToken(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(env.CELULA_IN_SPREADSHEET_ID)}`;
  let a1 = range;
  if (!a1) {
    // Sem intervalo configurado: usa a primeira aba.
    const meta = await fetch(`${base}?fields=sheets.properties.title`, { headers: { Authorization: `Bearer ${token}` } });
    if (!meta.ok) throw new Error(`Planilha inacessível (HTTP ${meta.status}). Verifique o compartilhamento com a conta de serviço.`);
    const m = (await meta.json()) as any;
    a1 = `'${m.sheets[0].properties.title.replace(/'/g, "''")}'`;
  }
  const r = await fetch(`${base}/values/${encodeURIComponent(a1)}?majorDimension=ROWS`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`Falha ao ler a planilha (HTTP ${r.status}).`);
  return (((await r.json()) as any).values || []) as string[][];
}

/**
 * Sincroniza o catálogo. Em caso de falha, o catálogo anterior permanece intacto
 * (o último sincronizado com sucesso continua sendo usado no formulário).
 */
export async function syncCells(env: Env, trigger: 'cron' | 'manual', rowsOverride?: string[][]) {
  const syncId = uuid();
  const started = nowIso();
  await env.DB.prepare('INSERT INTO synchronization_logs (id, trigger, status, started_at) VALUES (?,?,?,?)').bind(syncId, trigger, 'running', started).run();
  try {
    const settings = await getSettings(env);
    const rows = rowsOverride ?? (await fetchSheetRows(env, settings.celula_in_range));
    const { cells } = parseCells(rows);
    if (cells.length === 0) throw new Error('Nenhuma célula encontrada na planilha; catálogo anterior mantido.');
    const ts = nowIso();
    const stmts: D1PreparedStatement[] = [];
    for (const c of cells) {
      const id = 'cell_' + (await sha256Hex(c.dedupeKey)).slice(0, 20);
      stmts.push(env.DB.prepare(
        `INSERT INTO cells (id, external_id, name, leader_name, search_text, dedupe_key, active, last_sync_id, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(dedupe_key) DO UPDATE SET external_id=excluded.external_id, name=excluded.name, leader_name=excluded.leader_name,
           search_text=excluded.search_text, active=excluded.active, last_sync_id=excluded.last_sync_id, updated_at=excluded.updated_at`,
      ).bind(id, c.externalId, c.name, c.leader, c.searchText, c.dedupeKey, c.active ? 1 : 0, syncId, ts, ts));
    }
    // Células que sumiram da planilha ficam inativas (não são apagadas: inscrições antigas as referenciam).
    stmts.push(env.DB.prepare('UPDATE cells SET active = 0, updated_at = ? WHERE last_sync_id IS NOT ? AND active = 1').bind(ts, syncId));
    stmts.push(env.DB.prepare("UPDATE synchronization_logs SET status='success', cells_found=?, finished_at=? WHERE id=?")
      .bind(cells.filter((c) => c.active).length, nowIso(), syncId));
    for (let i = 0; i < stmts.length; i += 90) await env.DB.batch(stmts.slice(i, i + 90));
    return { ok: true, cellsFound: cells.filter((c) => c.active).length, syncId };
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 300) : 'erro desconhecido';
    await env.DB.prepare("UPDATE synchronization_logs SET status='error', error=?, finished_at=? WHERE id=?").bind(msg, nowIso(), syncId).run();
    return { ok: false, error: msg, syncId };
  }
}

export async function maybeScheduledSync(env: Env) {
  const s = await getSettings(env);
  const last = await env.DB.prepare("SELECT started_at FROM synchronization_logs WHERE trigger='cron' ORDER BY started_at DESC LIMIT 1").first<{ started_at: string }>();
  const due = !last || Date.now() - new Date(last.started_at).getTime() >= s.cells_sync_interval_hours * 3600_000 - 60_000;
  if (due) await syncCells(env, 'cron');
}
