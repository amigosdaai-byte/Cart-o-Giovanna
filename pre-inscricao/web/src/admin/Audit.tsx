import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate } from '../api';

export default function Audit() {
  const [items, setItems] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [user, setUser] = useState('');
  useEffect(() => {
    const p = new URLSearchParams({ page: String(page) });
    if (action) p.set('action', action); if (user) p.set('user', user);
    api('/api/admin/audit?' + p).then((r) => setItems(r.items));
  }, [page, action, user]);
  return (
    <>
      <h1>Histórico de atividades</h1>
      <div className="filters">
        <div><label htmlFor="aa">Ação</label><select id="aa" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
          <option value="">Todas</option>{['registration', 'theme', 'note', 'contact', 'export', 'user', 'settings', 'cells', 'auth', 'retention'].map((a) => <option key={a} value={a}>{a}</option>)}</select></div>
        <div><label htmlFor="au">Usuário</label><input id="au" type="text" value={user} onChange={(e) => { setUser(e.target.value); setPage(1); }} /></div>
      </div>
      <div className="table-wrap"><table className="resp-table">
        <thead><tr><th>Data</th><th>Usuário</th><th>Ação</th><th>Registro</th><th>Detalhes</th></tr></thead>
        <tbody>{items.map((a) => <tr key={a.id}><td data-label="Data">{fmtDate(a.created_at)}</td><td data-label="Usuário">{a.user_email || 'público'}</td><td data-label="Ação">{a.action}</td>
          <td data-label="Registro">{a.entity === 'registration' && a.entity_id ? <Link to={`/admin/inscricoes/${a.entity_id}`}>abrir</Link> : (a.entity_id || '')}</td>
          <td data-label="Detalhes" className="hint" style={{ maxWidth: 360, wordBreak: 'break-word' }}>{a.details}</td></tr>)}</tbody>
      </table></div>
      <div className="row space" style={{ marginTop: 10 }}><button className="btn btn-ghost btn-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>← Anterior</button><button className="btn btn-ghost btn-sm" disabled={items.length < 50} onClick={() => setPage(page + 1)}>Próxima →</button></div>
    </>
  );
}
