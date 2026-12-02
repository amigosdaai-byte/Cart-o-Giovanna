import { useEffect, useState } from 'react';
import { api, fmtDate } from '../api';
import { can, useMe, useToast } from './ctx';

export default function Cells() {
  const me = useMe();
  const toast = useToast();
  const [st, setSt] = useState<any>(null);
  const [cells, setCells] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [syncing, setSyncing] = useState(false);
  const load = () => { api('/api/admin/cells/status').then(setSt); };
  useEffect(load, []);
  useEffect(() => { const t = setTimeout(() => api('/api/admin/cells?q=' + encodeURIComponent(q)).then((r) => setCells(r.cells)), 300); return () => clearTimeout(t); }, [q]);
  async function sync() {
    setSyncing(true);
    try { const r = await api('/api/admin/cells/sync', { method: 'POST', body: {} }); toast.show(`Sincronizado: ${r.cellsFound} células ativas.`); }
    catch (e: any) { toast.show('Falha: ' + (e.data?.error || e.message)); }
    finally { setSyncing(false); load(); api('/api/admin/cells?q=' + encodeURIComponent(q)).then((r) => setCells(r.cells)); }
  }
  return (
    <>
      {toast.el}
      <div className="row space"><h1>Células (Célula IN)</h1>{can(me, 'cells.sync') && <button className="btn btn-primary btn-sm" disabled={syncing} onClick={sync}>{syncing ? 'Sincronizando…' : 'Sincronizar agora'}</button>}</div>
      {st && (
        <>
          {!st.configured && <div className="notice err" style={{ marginBottom: 12 }}>Integração com a planilha não configurada (ID da planilha e/ou credencial da conta de serviço ausentes). O formulário usa o último catálogo salvo.</div>}
          {st.failing && <div className="notice err" style={{ marginBottom: 12 }}>A última sincronização falhou: {st.last?.error}. O formulário continua usando o último catálogo sincronizado com sucesso.</div>}
          <div className="grid">
            <div className="kpi"><div className="v">{st.counts?.ativas ?? 0}</div><div className="l">Células ativas no catálogo</div></div>
            <div className="kpi"><div className="v" style={{ fontSize: '1rem' }}>{fmtDate(st.lastSuccess?.finished_at)}</div><div className="l">Última sincronização com sucesso</div></div>
            <div className="kpi"><div className="v">{st.lastSuccess?.cells_found ?? '—'}</div><div className="l">Células encontradas na última sincronização</div></div>
            <div className="kpi"><div className="v" style={{ fontSize: '1rem' }}>{st.failing ? '⚠ Com falha' : st.last ? '✓ Operando' : 'Nunca sincronizado'}</div><div className="l">Integração · a cada {st.intervalHours}h</div></div>
          </div>
        </>
      )}
      <div className="field"><label htmlFor="cq">Buscar célula ou líder</label><input id="cq" type="text" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="table-wrap"><table className="resp-table">
        <thead><tr><th>Célula</th><th>Líder</th><th>ID na planilha</th><th>Situação</th><th>Inscrições</th></tr></thead>
        <tbody>{cells.map((c) => <tr key={c.id}><td data-label="Célula">{c.name}</td><td data-label="Líder">{c.leader_name}</td><td data-label="ID">{c.external_id || '—'}</td>
          <td data-label="Situação">{c.active ? 'Ativa' : <span className="muted">Inativa</span>}</td><td data-label="Inscrições">{c.inscricoes}</td></tr>)}</tbody>
      </table></div>
      {st?.logs?.length > 0 && <>
        <h3>Histórico de sincronização</h3>
        <div className="table-wrap"><table className="resp-table"><thead><tr><th>Início</th><th>Origem</th><th>Status</th><th>Células</th><th>Erro</th></tr></thead>
          <tbody>{st.logs.map((l: any) => <tr key={l.id}><td data-label="Início">{fmtDate(l.started_at)}</td><td data-label="Origem">{l.trigger === 'cron' ? 'Automática' : 'Manual'}</td>
            <td data-label="Status">{l.status === 'success' ? 'Sucesso' : l.status === 'error' ? 'Falha' : 'Em andamento'}</td><td data-label="Células">{l.cells_found ?? '—'}</td><td data-label="Erro" className="hint">{l.error || ''}</td></tr>)}</tbody></table></div>
      </>}
    </>
  );
}
