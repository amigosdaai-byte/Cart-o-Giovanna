import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, fmtDate, fmtPhone, REG_STATUS, THEME_STATUS, CONTACT_STATUS } from '../api';
import { Badge, can, useMe, useToast } from './ctx';

type Action = { rtId: string; theme: string; from: string; to: string } | null;
const NEEDS_REASON = (from: string, to: string) => to === 'nao_selecionado' || to === 'cancelado' || (['aprovado', 'lista_espera', 'nao_selecionado', 'cancelado'].includes(from) && from !== to);

export default function RegistrationDetail() {
  const { id } = useParams();
  const me = useMe();
  const nav = useNavigate();
  const toast = useToast();
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState('');
  const [action, setAction] = useState<Action>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [analysts, setAnalysts] = useState<any[]>([]);
  const [templates, setTemplates] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const decide = can(me, 'registrations.decide');

  const load = () => api('/api/admin/registrations/' + id).then(setR).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
    if (decide) api('/api/admin/analysts').then((x) => setAnalysts(x.users)).catch(() => {});
    if (can(me, 'contact.manage')) api('/api/admin/whatsapp-templates').then((x) => setTemplates(x.templates)).catch(() => {});
  }, [id]);

  async function run(fn: () => Promise<any>, ok: string) {
    setBusy(true);
    try { await fn(); toast.show(ok); await load(); }
    catch (e: any) { toast.show(e.message); }
    finally { setBusy(false); }
  }
  function change(rtId: string, theme: string, from: string, to: string) {
    if (NEEDS_REASON(from, to)) { setReason(''); setAction({ rtId, theme, from, to }); }
    else run(() => api(`/api/admin/registrations/${id}/themes/${rtId}/status`, { method: 'POST', body: { status: to } }), 'Status atualizado.');
  }

  function whatsapp(key: string) {
    const approved = r.themes.filter((t: any) => t.status === 'aprovado').map((t: any) => t.name);
    const waiting = r.themes.filter((t: any) => t.status === 'lista_espera').map((t: any) => t.name);
    const list = key === 'lista_espera' ? waiting : approved;
    const tema = list.length > 1 ? list.slice(0, -1).join(', ') + ' e ' + list[list.length - 1] : list[0] || '';
    // Somente nome e tema: nenhuma justificativa pessoal entra na mensagem.
    const text = (templates[key] || '').replace(/\{nome\}/g, r.fullName.split(' ')[0]).replace(/\{tema\}/g, tema);
    window.open(`https://wa.me/${r.phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    if (r.contactStatus === 'aguardando_contato') {
      api(`/api/admin/registrations/${id}/contact`, { method: 'POST', body: { status: 'contatada', templateKey: key } }).then(load).catch(() => {});
    }
  }

  if (err) return <div className="notice err">{err} <Link to="/admin/inscricoes">Voltar</Link></div>;
  if (!r) return <p className="muted">Carregando…</p>;
  const suggested = r.status === 'aprovada' ? 'aprovada' : r.status === 'parcialmente_aprovada' ? 'parcialmente_aprovada' : r.status === 'lista_espera' ? 'lista_espera' : r.status === 'nao_selecionada' ? 'nao_selecionada' : 'informacoes';

  return (
    <>
      {toast.el}
      <button className="btn btn-ghost btn-sm no-print" onClick={() => nav(-1)}>← Voltar</button>
      <div className="row space" style={{ marginTop: 8 }}>
        <h1 style={{ margin: 0 }}>{r.fullName}</h1>
        <Badge s={r.status} label={REG_STATUS[r.status]} />
      </div>
      <p className="muted">Protocolo {r.protocol} · Pré-inscrição em {fmtDate(r.createdAt)}</p>
      {r.possibleDuplicate && (
        <div className="notice" style={{ marginBottom: 12 }}>
          <strong>Possível inscrição duplicada</strong> (mesmo telefone).
          {r.duplicates?.map((d: any) => <div key={d.id}><Link to={`/admin/inscricoes/${d.id}`}>{d.protocol}</Link> — {fmtDate(d.created_at)} — {REG_STATUS[d.status]}</div>)}
          {decide && <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} disabled={busy} onClick={() => run(() => api(`/api/admin/registrations/${id}/not-duplicate`, { method: 'POST', body: {} }), 'Marcada como não duplicada.')}>Não é duplicada</button>}
        </div>
      )}

      <div className="two">
        <section className="card">
          <h2>Dados pessoais</h2>
          <dl className="kv">
            <dt>Telefone</dt><dd>{fmtPhone(r.phone)}</dd>
            <dt>Idade</dt><dd>{r.age} anos</dd>
            <dt>Em célula</dt><dd>{r.inCell ? 'Sim' : 'Não'}</dd>
            {r.inCell && <><dt>Célula</dt><dd>{r.cellNotFound ? <>Não encontrada — informado: “{r.cellManualText}”</> : <>{r.cellName}{r.cellLeader && <span className="muted"> · Líder: {r.cellLeader}</span>}</>}
              {r.needsCellReview && <> <span className="badge b-lista_espera">conferir</span></>}</dd></>}
            <dt>Mãe atípica</dt><dd>{r.atypicalMother ? 'Sim' : 'Não'}</dd>
            <dt>Responsável</dt><dd>{decide ? (
              <select value={r.assignedUserId || ''} disabled={busy} onChange={(e) => run(() => api(`/api/admin/registrations/${id}/assign`, { method: 'POST', body: { userId: e.target.value || null } }), 'Responsável atribuído.')} style={{ minHeight: 38, padding: 6 }}>
                <option value="">Sem responsável</option>{analysts.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
              </select>) : (r.assignedName || '—')}</dd>
            {r.consent && <><dt>Consentimento</dt><dd>Termo v{r.consent.term_version} aceito em {fmtDate(r.consent.accepted_at)}</dd></>}
          </dl>
          {r.needsCellReview && decide && <CellReview id={id!} onDone={() => run(async () => {}, 'Célula conferida.')} />}
        </section>

        <section className="card">
          <h2>Contato</h2>
          <dl className="kv"><dt>Status do contato</dt><dd>{CONTACT_STATUS[r.contactStatus]}</dd></dl>
          {can(me, 'contact.manage') && (
            <>
              <div className="field">
                <label htmlFor="cs">Atualizar status do contato</label>
                <select id="cs" value={r.contactStatus} disabled={busy} onChange={(e) => run(() => api(`/api/admin/registrations/${id}/contact`, { method: 'POST', body: { status: e.target.value } }), 'Contato atualizado.')}>
                  {Object.entries(CONTACT_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div className="label">Abrir WhatsApp com mensagem preparada</div>
              <div className="row">
                {[['aprovada', 'Aprovada'], ['parcialmente_aprovada', 'Parcialmente aprovada'], ['lista_espera', 'Lista de espera'], ['informacoes', 'Pedir informações'], ['nao_selecionada', 'Não selecionada']].map(([k, l]) => (
                  <button key={k} className={'btn btn-sm ' + (k === suggested ? 'btn-ok' : 'btn-ghost')} onClick={() => whatsapp(k)}>{l}</button>
                ))}
              </div>
              <p className="hint">Abre uma conversa individual. Nada é enviado automaticamente; revise antes de enviar.</p>
            </>
          )}
          {r.contacts?.length > 0 && <><h3>Histórico de contato</h3>{r.contacts.map((c: any, i: number) => <div key={i} className="hint">{fmtDate(c.at)} — {CONTACT_STATUS[c.status]} {c.by && `· ${c.by}`}</div>)}</>}
        </section>
      </div>

      <section className="card">
        <div className="row space"><h2 style={{ margin: 0 }}>Temas solicitados</h2>
          {decide && <button className="btn btn-ok btn-sm" disabled={busy} onClick={() => run(async () => {
            const x = await api(`/api/admin/registrations/${id}/approve-all`, { method: 'POST', body: {} });
            if (x.failures.length) throw new Error('Alguns temas não foram aprovados: ' + x.failures.join('; '));
          }, 'Todos os temas aprovados.')}>Aprovar todos os temas</button>}
        </div>
        {!r.canReadJustifications && <p className="hint">Você não tem autorização para ler as justificativas pessoais.</p>}
        {r.themes.map((t: any) => (
          <div key={t.id} style={{ borderTop: '1px solid var(--line)', padding: '14px 0' }}>
            <div className="row space"><strong style={{ fontSize: '1.05rem' }}>{t.name}</strong><Badge s={t.status} label={THEME_STATUS[t.status]} /></div>
            {t.justification !== null && <div className="just-box">{t.justification}</div>}
            {t.decidedAt && <div className="hint">Última decisão: {fmtDate(t.decidedAt)}{t.decidedBy && ` por ${t.decidedBy}`}</div>}
            {decide && (
              <div className="row" style={{ marginTop: 8 }}>
                {t.status !== 'aprovado' && <button className="btn btn-ok btn-sm" disabled={busy} onClick={() => change(t.id, t.name, t.status, 'aprovado')}>Aprovar</button>}
                {t.status !== 'em_analise' && ['pendente'].includes(t.status) && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => change(t.id, t.name, t.status, 'em_analise')}>Em análise</button>}
                {t.status !== 'lista_espera' && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => change(t.id, t.name, t.status, 'lista_espera')}>Lista de espera</button>}
                {t.status !== 'nao_selecionado' && <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => change(t.id, t.name, t.status, 'nao_selecionado')}>Não selecionar</button>}
                {t.status === 'aprovado' && <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => change(t.id, t.name, t.status, 'cancelado')}>Cancelar aprovação</button>}
                {['nao_selecionado', 'cancelado', 'lista_espera'].includes(t.status) && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => change(t.id, t.name, t.status, 'pendente')}>Voltar para pendente</button>}
              </div>
            )}
          </div>
        ))}
      </section>

      <div className="two">
        {r.notes && (
          <section className="card">
            <h2>Observações internas</h2>
            {can(me, 'notes.write') && (
              <div className="field">
                <label htmlFor="note" className="sr-only">Nova observação</label>
                <textarea id="note" value={note} maxLength={4000} onChange={(e) => setNote(e.target.value)} placeholder="Registrar observação (visível apenas à equipe autorizada)" />
                <button className="btn btn-primary btn-sm" style={{ marginTop: 6 }} disabled={busy || !note.trim()} onClick={() => run(async () => { await api(`/api/admin/registrations/${id}/notes`, { method: 'POST', body: { body: note } }); setNote(''); }, 'Observação registrada.')}>Registrar observação</button>
              </div>
            )}
            {r.notes.length === 0 && <p className="muted">Nenhuma observação.</p>}
            {r.notes.map((n: any) => <div key={n.id} style={{ marginBottom: 10 }}><div className="hint">{fmtDate(n.at)} · {n.by}</div><div className="just-box">{n.body}</div></div>)}
          </section>
        )}
        {r.history && (
          <section className="card">
            <h2>Histórico de decisões</h2>
            {r.history.length === 0 && <p className="muted">Nenhuma decisão registrada.</p>}
            {r.history.map((h: any) => (
              <div key={h.id} style={{ marginBottom: 10 }}>
                <div className="hint">{fmtDate(h.at)} · {h.by}</div>
                <div><strong>{h.theme}</strong>: {THEME_STATUS[h.from] ?? h.from} → {THEME_STATUS[h.to] ?? h.to}</div>
                {h.reason && <div className="hint">Justificativa: {h.reason}</div>}
              </div>
            ))}
          </section>
        )}
      </div>

      {can(me, 'data.erase') && (
        <section className="card no-print">
          <h2>Dados pessoais (LGPD)</h2>
          <p className="hint">Use para atender pedidos de exclusão da participante. A anonimização remove nome, telefone, justificativas e observações, mantendo apenas números estatísticos.</p>
          <div className="row">
            <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => { const why = prompt('Motivo da anonimização (ex.: pedido da titular):'); if (why) run(() => api(`/api/admin/registrations/${id}/anonymize`, { method: 'POST', body: { reason: why } }), 'Inscrição anonimizada.').then(() => nav('/admin/inscricoes')); }}>Anonimizar</button>
            <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => { if (confirm('Excluir definitivamente esta inscrição? Esta ação não pode ser desfeita.')) run(() => api(`/api/admin/registrations/${id}`, { method: 'DELETE' }), 'Inscrição excluída.').then(() => nav('/admin/inscricoes')); }}>Excluir definitivamente</button>
          </div>
        </section>
      )}

      {action && (
        <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="mt">
          <div className="modal">
            <h2 id="mt">{THEME_STATUS[action.to]} — {action.theme}</h2>
            <p className="hint">Esta decisão exige justificativa interna (não é enviada à participante).</p>
            <textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} />
            <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
              <button className="btn btn-ghost" onClick={() => setAction(null)}>Cancelar</button>
              <button className="btn btn-primary" disabled={reason.trim().length < 3 || busy} onClick={() => { const a = action; setAction(null); run(() => api(`/api/admin/registrations/${id}/themes/${a.rtId}/status`, { method: 'POST', body: { status: a.to, reason } }), 'Status atualizado.'); }}>Confirmar</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function CellReview({ id, onDone }: { id: string; onDone: () => void }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    if (q.length < 2) return setItems([]);
    const t = setTimeout(() => api('/api/admin/cells?q=' + encodeURIComponent(q)).then((r) => setItems(r.cells.filter((c: any) => c.active).slice(0, 8))), 300);
    return () => clearTimeout(t);
  }, [q]);
  const pick = (cellId: string | null) => api(`/api/admin/registrations/${id}/cell`, { method: 'POST', body: { cellId } }).then(onDone);
  return (
    <div style={{ marginTop: 12, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
      <div className="label">Conferência de célula</div>
      <input type="text" placeholder="Buscar célula no catálogo" value={q} onChange={(e) => setQ(e.target.value)} style={{ minHeight: 40 }} />
      {items.map((c) => <div key={c.id} className="row space" style={{ padding: '4px 0' }}><span>{c.name} <span className="muted">{c.leader_name}</span></span><button className="btn btn-ghost btn-sm" onClick={() => pick(c.id)}>Vincular</button></div>)}
      <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => pick(null)}>Marcar como conferida sem vincular</button>
    </div>
  );
}
