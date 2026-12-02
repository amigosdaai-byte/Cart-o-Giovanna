import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, fmtDate, fmtPhone, REG_STATUS, THEME_STATUS, CONTACT_STATUS } from '../api';
import { Badge, can, useMe } from './ctx';

const AGE_BANDS = ['Menor de 18', '18–24', '25–34', '35–44', '45–59', '60+'];

export default function Registrations() {
  const me = useMe();
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [themes, setThemes] = useState<any[]>([]);
  const [analysts, setAnalysts] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [q, setQ] = useState(sp.get('q') || '');

  useEffect(() => {
    if (can(me, 'themes.view', 'themes.manage')) api('/api/admin/themes').then((r) => setThemes(r.themes)).catch(() => {});
    api('/api/admin/analysts').then((r) => setAnalysts(r.users)).catch(() => {});
  }, []);
  useEffect(() => {
    setData(null);
    api('/api/admin/registrations?' + sp.toString()).then(setData).catch((e) => setErr(e.message));
  }, [sp.toString()]);
  useEffect(() => { const t = setTimeout(() => { if ((sp.get('q') || '') !== q) set('q', q); }, 400); return () => clearTimeout(t); }, [q]);

  function set(k: string, v: string) {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v); else n.delete(k);
    n.delete('page');
    setSp(n);
  }
  const statuses = sp.getAll('status');
  const sel = (k: string, label: string, opts: [string, string][]) => (
    <div><label htmlFor={'f-' + k}>{label}</label>
      <select id={'f-' + k} value={sp.get(k) || ''} onChange={(e) => set(k, e.target.value)}>
        <option value="">Todos</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select></div>
  );
  const title = statuses.length === 1 ? REG_STATUS[statuses[0]] : statuses.length > 1 ? 'Pendentes de análise' : 'Inscrições';

  return (
    <>
      <div className="row space"><h1>{title}</h1>{data && <span className="muted">{data.total} participante(s)</span>}</div>
      <div className="filters no-print">
        <div><label htmlFor="f-q">Nome ou protocolo</label><input id="f-q" type="text" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div><label htmlFor="f-phone">Telefone</label><input id="f-phone" type="text" defaultValue={sp.get('phone') || ''} onBlur={(e) => set('phone', e.target.value)} /></div>
        <div><label htmlFor="f-status">Status</label>
          <select id="f-status" value={statuses.length === 1 ? statuses[0] : ''} onChange={(e) => { const n = new URLSearchParams(sp); n.delete('status'); if (e.target.value) n.append('status', e.target.value); setSp(n); }}>
            <option value="">{statuses.length > 1 ? 'Vários' : 'Todos'}</option>{Object.entries(REG_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></div>
        {sel('themeId', 'Tema', themes.map((t) => [t.id, t.name]))}
        {sel('themeStatus', 'Status no tema', Object.entries(THEME_STATUS))}
        {sel('ageBand', 'Faixa etária', AGE_BANDS.map((b) => [b, b]))}
        <div><label>Idade (mín–máx)</label><div className="row" style={{ flexWrap: 'nowrap' }}>
          <input type="number" aria-label="Idade mínima" defaultValue={sp.get('ageMin') || ''} onBlur={(e) => set('ageMin', e.target.value)} />
          <input type="number" aria-label="Idade máxima" defaultValue={sp.get('ageMax') || ''} onBlur={(e) => set('ageMax', e.target.value)} /></div></div>
        {sel('inCell', 'Em célula', [['1', 'Sim'], ['0', 'Não']])}
        <div><label htmlFor="f-cell">Célula</label><input id="f-cell" type="text" defaultValue={sp.get('cell') || ''} onBlur={(e) => set('cell', e.target.value)} /></div>
        {sel('atypical', 'Mãe atípica', [['1', 'Sim'], ['0', 'Não']])}
        {sel('assignedUserId', 'Responsável', [['none', 'Sem responsável'], ...analysts.map((u) => [u.id, u.name || u.email] as [string, string])])}
        {sel('duplicate', 'Duplicidade', [['1', 'Possíveis duplicadas']])}
        {sel('needsCellReview', 'Célula a conferir', [['1', 'Sim']])}
        {sel('contactStatus', 'Contato', Object.entries(CONTACT_STATUS))}
        <div><label htmlFor="f-from">De</label><input id="f-from" type="date" value={sp.get('from') || ''} onChange={(e) => set('from', e.target.value)} /></div>
        <div><label htmlFor="f-to">Até</label><input id="f-to" type="date" value={sp.get('to') || ''} onChange={(e) => set('to', e.target.value)} /></div>
        <div style={{ alignSelf: 'end' }}><button className="btn btn-ghost btn-sm" onClick={() => { setQ(''); setSp(new URLSearchParams()); }}>Limpar filtros</button></div>
      </div>
      {err && <div className="notice err">{err}</div>}
      {!data ? <p className="muted">Carregando…</p> : (
        <>
          <div className="table-wrap">
            <table className="resp-table">
              <thead><tr><th>Nome</th><th>Telefone</th><th>Idade</th><th>Célula</th><th>Mãe atípica</th><th>Temas</th><th>Inscrição</th><th>Status</th><th>Responsável</th><th></th></tr></thead>
              <tbody>
                {data.items.length === 0 && <tr><td colSpan={10} className="muted">Nenhuma inscrição encontrada.</td></tr>}
                {data.items.map((r: any) => (
                  <tr key={r.id}>
                    <td data-label="Nome"><Link to={`/admin/inscricoes/${r.id}`}><strong>{r.full_name}</strong></Link>
                      {r.possible_duplicate ? <> <span className="badge b-flag">possível duplicada</span></> : null}</td>
                    <td data-label="Telefone">{fmtPhone(r.phone)}</td>
                    <td data-label="Idade">{r.age}</td>
                    <td data-label="Célula">{r.in_cell ? (r.cell_name || '—') : <span className="muted">Não participa</span>}{r.needs_cell_review ? <> <span className="badge b-lista_espera">conferir</span></> : null}</td>
                    <td data-label="Mãe atípica">{r.atypical_mother ? 'Sim' : 'Não'}</td>
                    <td data-label="Temas"><div className="row" style={{ gap: 4 }}>{r.themes.map((t: any) => <Badge key={t.name} s={t.status} label={t.name} />)}</div></td>
                    <td data-label="Inscrição">{fmtDate(r.created_at)}</td>
                    <td data-label="Status"><Badge s={r.status} label={REG_STATUS[r.status]} /></td>
                    <td data-label="Responsável">{r.assigned_name || r.assigned_email || <span className="muted">—</span>}</td>
                    <td><Link className="btn btn-ghost btn-sm" to={`/admin/inscricoes/${r.id}`}>Analisar</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row space" style={{ marginTop: 10 }}>
            <button className="btn btn-ghost btn-sm" disabled={data.page <= 1} onClick={() => set('page', String(data.page - 1))}>← Anterior</button>
            <span className="muted">Página {data.page} de {Math.max(1, Math.ceil(data.total / data.pageSize))}</span>
            <button className="btn btn-ghost btn-sm" disabled={data.page * data.pageSize >= data.total} onClick={() => { const n = new URLSearchParams(sp); n.set('page', String(data.page + 1)); setSp(n); }}>Próxima →</button>
          </div>
        </>
      )}
    </>
  );
}
