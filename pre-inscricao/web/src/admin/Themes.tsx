import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { can, useMe, useToast } from './ctx';

const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(v + ':00-03:00').toISOString() : null);

export default function Themes() {
  const me = useMe();
  const manage = can(me, 'themes.manage');
  const toast = useToast();
  const [themes, setThemes] = useState<any[]>([]);
  const [edit, setEdit] = useState<any>(null);
  const load = () => api('/api/admin/themes').then((r) => setThemes(r.themes));
  useEffect(() => { load(); }, []);

  async function save() {
    try {
      const body = { ...edit, capacity: edit.unlimited ? null : Number(edit.capacity), opens_at: fromLocal(edit.opens_local), closes_at: fromLocal(edit.closes_local) };
      if (edit.id) await api('/api/admin/themes/' + edit.id, { method: 'PUT', body });
      else await api('/api/admin/themes', { method: 'POST', body });
      setEdit(null); toast.show('Tema salvo.'); load();
    } catch (e: any) { toast.show(e.message); }
  }
  async function move(i: number, d: number) {
    const ids = themes.map((t) => t.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    await api('/api/admin/themes/reorder', { method: 'POST', body: { ids } }); load();
  }
  async function del(t: any) {
    if (!confirm(`Excluir o tema ${t.name}?`)) return;
    try { await api('/api/admin/themes/' + t.id, { method: 'DELETE' }); load(); } catch (e: any) { toast.show(e.message); }
  }

  return (
    <>
      {toast.el}
      <div className="row space"><h1>Temas e vagas</h1>
        {manage && <button className="btn btn-primary btn-sm" onClick={() => setEdit({ name: '', question: '', active: 1, unlimited: true, capacity: '', opens_local: '', closes_local: '' })}>+ Novo tema</button>}</div>
      <p className="hint">A abertura/encerramento geral do formulário fica em <Link to="/admin/configuracoes">Configurações</Link>. Aqui você define vagas e período de cada tema.</p>
      <div className="table-wrap">
        <table className="resp-table">
          <thead><tr><th>Ordem</th><th>Tema</th><th>Situação</th><th>Vagas</th><th>Aprovadas</th><th>Lista de espera</th><th>Solicitações</th><th>Período</th><th></th></tr></thead>
          <tbody>
            {themes.map((t, i) => (
              <tr key={t.id}>
                <td data-label="Ordem">{manage ? <span className="row" style={{ gap: 2 }}>
                  <button className="btn btn-ghost btn-sm" aria-label="Subir" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button className="btn btn-ghost btn-sm" aria-label="Descer" disabled={i === themes.length - 1} onClick={() => move(i, 1)}>↓</button></span> : i + 1}</td>
                <td data-label="Tema"><strong>{t.name}</strong></td>
                <td data-label="Situação">{t.active ? <span className="badge b-aprovado">Ativo</span> : <span className="badge b-cancelado">Inativo</span>}</td>
                <td data-label="Vagas">{t.capacity ?? 'Ilimitadas'}</td>
                <td data-label="Aprovadas"><Link to={`/admin/inscricoes?themeId=${t.id}&themeStatus=aprovado`}>{t.aprovadas}</Link></td>
                <td data-label="Lista de espera"><Link to={`/admin/inscricoes?themeId=${t.id}&themeStatus=lista_espera`}>{t.espera}</Link></td>
                <td data-label="Solicitações">{t.solicitacoes}</td>
                <td data-label="Período" className="hint">{t.opens_at || t.closes_at ? `${t.opens_at ? new Date(t.opens_at).toLocaleDateString('pt-BR') : '…'} – ${t.closes_at ? new Date(t.closes_at).toLocaleDateString('pt-BR') : '…'}` : 'Sem restrição'}</td>
                <td>{manage && <span className="row" style={{ gap: 4 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ ...t, unlimited: t.capacity === null, opens_local: toLocal(t.opens_at), closes_local: toLocal(t.closes_at) })}>Editar</button>
                  {t.solicitacoes === 0 && <button className="btn btn-danger btn-sm" onClick={() => del(t)}>Excluir</button>}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && (
        <div className="modal-bg" role="dialog" aria-modal="true">
          <div className="modal">
            <h2>{edit.id ? 'Editar tema' : 'Novo tema'}</h2>
            <div className="field"><label htmlFor="tn">Nome</label><input id="tn" type="text" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
            <div className="field"><label htmlFor="tq">Pergunta da justificativa</label><input id="tq" type="text" placeholder={`Por que você deseja receber ministração sobre ${edit.name || '…'}?`} value={edit.question} onChange={(e) => setEdit({ ...edit, question: e.target.value })} /></div>
            <label className="check"><input type="checkbox" checked={!!edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked ? 1 : 0 })} />Tema ativo (aparece no formulário)</label>
            <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={edit.unlimited} onChange={(e) => setEdit({ ...edit, unlimited: e.target.checked })} />Vagas ilimitadas</label>
            {!edit.unlimited && <div className="field"><label htmlFor="tc">Quantidade de vagas</label><input id="tc" type="number" min={0} value={edit.capacity ?? ''} onChange={(e) => setEdit({ ...edit, capacity: e.target.value })} /></div>}
            <div className="two">
              <div className="field"><label htmlFor="to">Inscrições a partir de</label><input id="to" type="datetime-local" value={edit.opens_local} onChange={(e) => setEdit({ ...edit, opens_local: e.target.value })} /></div>
              <div className="field"><label htmlFor="tf">Inscrições até</label><input id="tf" type="datetime-local" value={edit.closes_local} onChange={(e) => setEdit({ ...edit, closes_local: e.target.value })} /></div>
            </div>
            <p className="hint">Horário de Brasília.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancelar</button><button className="btn btn-primary" onClick={save}>Salvar</button></div>
          </div>
        </div>
      )}
    </>
  );
}
