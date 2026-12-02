export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: any) { super(message); }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'fetch' };
  const dev = localStorage.getItem('devUserEmail'); // somente para AUTH_MODE=dev (desenvolvimento local)
  if (dev && path.startsWith('/api/admin')) headers['X-Dev-User-Email'] = dev;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(path, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' });
  const ct = r.headers.get('Content-Type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new ApiError(r.status, (data && data.error) || 'Erro inesperado.', data);
  return data as T;
}

export async function download(path: string) {
  const headers: Record<string, string> = { 'X-Requested-With': 'fetch' };
  const dev = localStorage.getItem('devUserEmail');
  if (dev) headers['X-Dev-User-Email'] = dev;
  const r = await fetch(path, { headers, credentials: 'same-origin' });
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new ApiError(r.status, d.error || 'Falha na exportação.'); }
  const blob = await r.blob();
  const name = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '')?.[1] || 'relatorio';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const fmtDate = (iso?: string | null) => iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';
export const fmtPhone = (p: string) => {
  const d = p.replace(/^55/, '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : p;
};
export function maskPhone(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export const REG_STATUS: Record<string, string> = {
  pendente_analise: 'Pendente de análise', em_analise: 'Em análise', aprovada: 'Aprovada', parcialmente_aprovada: 'Parcialmente aprovada',
  lista_espera: 'Lista de espera', nao_selecionada: 'Não selecionada', cancelada: 'Cancelada',
};
export const THEME_STATUS: Record<string, string> = {
  pendente: 'Pendente', em_analise: 'Em análise', aprovado: 'Aprovado', lista_espera: 'Lista de espera', nao_selecionado: 'Não selecionado', cancelado: 'Cancelado',
};
export const CONTACT_STATUS: Record<string, string> = {
  aguardando_contato: 'Aguardando contato', contatada: 'Contatada', aguardando_resposta: 'Aguardando resposta',
  participacao_confirmada: 'Participação confirmada', desistiu: 'Desistiu',
};
