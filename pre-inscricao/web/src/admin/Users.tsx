import { useEffect, useState } from 'react';
import { api, fmtDate } from '../api';
import { useToast } from './ctx';

const ROLES: Record<string, string> = { admin: 'Administrador', analise: 'Equipe de análise', organizacao: 'Equipe de organização', visualizador: 'Visualizador' };

export default function Users() {
  const toast = useToast();
  const [users, setUsers] = useState<any[]>([]);
  const [edit, setEdit] = useState<any>(null);
  const load = () => api('/api/admin/users').then((r) => setUsers(r.users));
  useEffect(() => { load(); }, []);
  async function save() {
    try {
      if (edit.id) await api('/api/admin/users/' + edit.id, { method: 'PUT', body: edit });
      else await api('/api/admin/users', { method: 'POST', body: edit });
      setEdit(null); toast.show('Usuário salvo.'); load();
    } catch (e: any) { toast.show(e.message); }
  }
  return (
    <>
      {toast.el}
      <div className="row space"><h1>Usuários e permissões</h1><button className="btn btn-primary btn-sm" onClick={() => setEdit({ email: '', name: '', role_id: 'analise', active: true })}>+ Novo usuário</button></div>
      <p className="hint">O login é feito pelo Cloudflare Access (código enviado ao e-mail). Somente e-mails cadastrados e ativos aqui conseguem acessar o painel.</p>
      <div className="table-wrap"><table className="resp-table">
        <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Autorizações extras</th><th>Situação</th><th>Último acesso</th><th></th></tr></thead>
        <tbody>{users.map((u) => (
          <tr key={u.id}><td data-label="Nome">{u.name}</td><td data-label="E-mail">{u.email}</td><td data-label="Perfil">{ROLES[u.role_id]}</td>
            <td data-label="Extras" className="hint">{[u.can_read_justifications && 'lê justificativas', u.can_export_sensitive && 'exporta dados sensíveis'].filter(Boolean).join(', ') || '—'}</td>
            <td data-label="Situação">{u.active ? 'Ativo' : 'Inativo'}</td><td data-label="Último acesso">{fmtDate(u.last_login_at)}</td>
            <td><button className="btn btn-ghost btn-sm" onClick={() => setEdit({ ...u, active: !!u.active, can_read_justifications: !!u.can_read_justifications, can_export_sensitive: !!u.can_export_sensitive })}>Editar</button></td></tr>
        ))}</tbody>
      </table></div>
      <div className="card">
        <h2>Perfis</h2>
        <ul className="hint">
          <li><strong>Administrador:</strong> acesso integral (usuários, configurações, temas, aprovações, relatórios, auditoria, LGPD).</li>
          <li><strong>Equipe de análise:</strong> inscrições, justificativas, aprovação por tema, observações e contato.</li>
          <li><strong>Equipe de organização:</strong> somente aprovadas, temas/vagas e confirmação de participação; justificativas só com autorização específica.</li>
          <li><strong>Visualizador:</strong> somente indicadores agregados.</li>
        </ul>
      </div>
      {edit && (
        <div className="modal-bg" role="dialog" aria-modal="true"><div className="modal">
          <h2>{edit.id ? 'Editar usuário' : 'Novo usuário'}</h2>
          <div className="field"><label htmlFor="ue">E-mail</label><input id="ue" type="email" disabled={!!edit.id} value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></div>
          <div className="field"><label htmlFor="un">Nome</label><input id="un" type="text" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="ur">Perfil</label><select id="ur" value={edit.role_id} onChange={(e) => setEdit({ ...edit, role_id: e.target.value })}>{Object.entries(ROLES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <label className="check"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Ativo</label>
          {edit.role_id === 'organizacao' && <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={!!edit.can_read_justifications} onChange={(e) => setEdit({ ...edit, can_read_justifications: e.target.checked })} />Autorização específica para ler justificativas</label>}
          {['admin', 'analise'].includes(edit.role_id) && <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={!!edit.can_export_sensitive} onChange={(e) => setEdit({ ...edit, can_export_sensitive: e.target.checked })} />Pode exportar dados sensíveis (justificativas)</label>}
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancelar</button><button className="btn btn-primary" onClick={save}>Salvar</button></div>
        </div></div>
      )}
    </>
  );
}
