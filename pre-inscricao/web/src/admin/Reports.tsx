import { useState } from 'react';
import { api, download } from '../api';
import { can, useMe, useToast } from './ctx';

const REPORTS: [string, string, boolean][] = [
  ['tema', 'Por tema', false], ['status', 'Por status de aprovação', false], ['celula', 'Por célula', false], ['faixa_etaria', 'Por faixa etária', false],
  ['periodo', 'Por período de inscrição', false], ['maes_atipicas', 'Mães atípicas (lista)', true], ['aprovadas', 'Aprovadas (lista)', true],
  ['confirmadas', 'Participantes confirmadas (lista)', true], ['lista_espera', 'Lista de espera (lista)', true], ['inscricoes', 'Todas as inscrições (lista)', true],
];

export default function Reports() {
  const me = useMe();
  const toast = useToast();
  const [type, setType] = useState('tema');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sensitive, setSensitive] = useState(false);
  const [data, setData] = useState<any>(null);
  const isList = REPORTS.find((r) => r[0] === type)![2];
  const canList = can(me, 'registrations.view', 'registrations.view_approved');
  const qs = (fmt: string) => {
    const p = new URLSearchParams({ format: fmt });
    if (from) p.set('from', from); if (to) p.set('to', to);
    if (sensitive && isList) p.set('sensitive', '1');
    return `/api/admin/reports/${type}?${p}`;
  };
  const view = () => api(qs('json')).then(setData).catch((e) => toast.show(e.message));
  const exp = (fmt: string) => download(qs(fmt)).catch((e) => toast.show(e.message));
  return (
    <>
      {toast.el}
      <h1>Relatórios</h1>
      <div className="filters no-print">
        <div><label htmlFor="rt">Relatório</label><select id="rt" value={type} onChange={(e) => { setType(e.target.value); setData(null); }}>
          {REPORTS.filter((r) => !r[2] || canList).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        {isList && <><div><label htmlFor="rf">De</label><input id="rf" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label htmlFor="rto">Até</label><input id="rto" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div></>}
        {isList && me.canExportSensitive && can(me, 'justifications.read') && (
          <label className="check" style={{ alignSelf: 'end', padding: 8 }}><input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} />Incluir justificativas (sensível, auditado)</label>)}
        <div className="row" style={{ alignSelf: 'end' }}>
          <button className="btn btn-primary btn-sm" onClick={view}>Visualizar</button>
          <button className="btn btn-ghost btn-sm" onClick={() => exp('csv')}>CSV</button>
          <button className="btn btn-ghost btn-sm" onClick={() => exp('xls')}>Excel</button>
          <button className="btn btn-ghost btn-sm" onClick={() => (data ? window.print() : view().then(() => setTimeout(() => window.print(), 300)))}>PDF (imprimir)</button>
        </div>
      </div>
      <p className="hint no-print">Por padrão as exportações não incluem justificativas nem observações. Exportações de listas são registradas no histórico.</p>
      {data && (
        <div className="card">
          <h2>{data.title}</h2>
          <p className="hint">Gerado em {new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} — confidencial</p>
          <div className="table-wrap"><table><thead><tr>{data.columns.map((c: string) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{data.rows.map((r: any[], i: number) => <tr key={i}>{r.map((v, j) => <td key={j}>{String(v ?? '')}</td>)}</tr>)}</tbody></table></div>
        </div>
      )}
    </>
  );
}
