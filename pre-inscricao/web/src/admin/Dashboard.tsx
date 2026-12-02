import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Bars } from './ctx';

export default function Dashboard() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/api/admin/dashboard').then(setD).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="notice err">{err}</div>;
  if (!d) return <p className="muted">Carregando…</p>;
  const t = d.totals;
  const k = (l: string, v: number, to?: string) => (
    <div className="kpi">{to ? <Link to={to} style={{ textDecoration: 'none' }}><div className="v">{v ?? 0}</div></Link> : <div className="v">{v ?? 0}</div>}<div className="l">{l}</div></div>
  );
  return (
    <>
      <h1>Dashboard</h1>
      <h3>Participantes (pessoas)</h3>
      <div className="grid">
        {k('Total de participantes inscritas', t.total, '/admin/inscricoes')}
        {k('Pendentes de análise', (t.pendentes ?? 0) + (t.em_analise ?? 0), '/admin/inscricoes?status=pendente_analise&status=em_analise')}
        {k('Aprovadas', t.aprovadas, '/admin/inscricoes?status=aprovada')}
        {k('Parcialmente aprovadas', t.parciais, '/admin/inscricoes?status=parcialmente_aprovada')}
        {k('Lista de espera', t.espera, '/admin/inscricoes?status=lista_espera')}
        {k('Não selecionadas', t.nao_selecionadas, '/admin/inscricoes?status=nao_selecionada')}
        {k('Mães atípicas', t.maes_atipicas, '/admin/inscricoes?atypical=1')}
        {k('Em célula', t.em_celula, '/admin/inscricoes?inCell=1')}
        {k('Não estão em célula', t.sem_celula, '/admin/inscricoes?inCell=0')}
        {k('Possíveis duplicidades', t.duplicadas, '/admin/inscricoes?duplicate=1')}
        {k('Célula a conferir', t.celula_conferir, '/admin/inscricoes?needsCellReview=1')}
        {k('Participação confirmada', t.confirmadas, '/admin/inscricoes?contactStatus=participacao_confirmada')}
      </div>

      <h3 style={{ marginTop: 28 }}>Solicitações por tema <span className="muted" style={{ fontSize: '.85rem', fontFamily: 'inherit' }}>(uma participante pode solicitar vários temas)</span></h3>
      <div className="table-wrap">
        <table className="resp-table">
          <thead><tr><th>Tema</th><th>Solicitações</th><th>Aprovadas</th><th>Pendentes</th><th>Lista de espera</th><th>Não selecionadas</th><th>Vagas disponíveis</th><th>Ocupação</th></tr></thead>
          <tbody>
            {d.themes.map((x: any) => (
              <tr key={x.id}>
                <td data-label="Tema"><Link to={`/admin/inscricoes?themeId=${x.id}`}>{x.name}</Link>{!x.active && <span className="muted"> (inativo)</span>}</td>
                <td data-label="Solicitações">{x.solicitacoes}</td><td data-label="Aprovadas">{x.aprovadas ?? 0}</td><td data-label="Pendentes">{x.pendentes ?? 0}</td>
                <td data-label="Lista de espera">{x.espera ?? 0}</td><td data-label="Não selecionadas">{x.nao_selecionadas ?? 0}</td>
                <td data-label="Vagas disponíveis">{x.vagas_disponiveis ?? 'Ilimitadas'}{x.capacity !== null && <span className="muted"> / {x.capacity}</span>}</td>
                <td data-label="Ocupação">{x.ocupacao === null ? '—' : x.ocupacao + '%'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="two" style={{ marginTop: 20 }}>
        <div className="card"><h2>Solicitações por tema</h2><Bars data={d.themes.map((x: any) => ({ label: x.name, n: x.solicitacoes }))} /></div>
        <div className="card"><h2>Faixa etária</h2><Bars data={d.byAge.map((x: any) => ({ label: x.faixa, n: x.n }))} /></div>
        <div className="card"><h2>Participação em célula</h2><Bars data={[{ label: 'Em célula', n: t.em_celula ?? 0 }, { label: 'Sem célula', n: t.sem_celula ?? 0 }]} /></div>
        <div className="card"><h2>Inscrições por dia</h2>{d.byDay.length ? <Bars data={d.byDay.slice(-14).map((x: any) => ({ label: x.dia.split('-').reverse().slice(0, 2).join('/'), n: x.n }))} /> : <p className="muted">Sem inscrições.</p>}</div>
      </div>
    </>
  );
}
