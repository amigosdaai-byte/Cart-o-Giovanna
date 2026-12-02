import { useEffect, useState } from 'react';
import { api } from '../api';
import { useToast } from './ctx';

const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(v + ':00-03:00').toISOString() : null);

export default function SettingsPage() {
  const toast = useToast();
  const [s, setS] = useState<any>(null);
  const [envInfo, setEnvInfo] = useState<any>(null);
  const [orig, setOrig] = useState<any>(null);
  const [minorsOk, setMinorsOk] = useState(false);
  useEffect(() => { api('/api/admin/settings').then((r) => { setS(r.settings); setOrig(r.settings); setEnvInfo(r.env); }); }, []);
  if (!s) return <p className="muted">Carregando…</p>;
  const set = (k: string, v: unknown) => setS({ ...s, [k]: v });
  const text = (k: string, label: string, rows = 0) => (
    <div className="field"><label htmlFor={k}>{label}</label>
      {rows ? <textarea id={k} rows={rows} value={s[k] ?? ''} onChange={(e) => set(k, e.target.value)} /> : <input id={k} type="text" value={s[k] ?? ''} onChange={(e) => set(k, e.target.value)} />}</div>
  );
  async function save() {
    const patch: any = {};
    for (const k of Object.keys(s)) if (JSON.stringify(s[k]) !== JSON.stringify(orig[k])) patch[k] = s[k];
    if (!Object.keys(patch).length) return toast.show('Nada para salvar.');
    if (patch.minors_enabled) patch.minors_procedure_confirmed = minorsOk;
    try { await api('/api/admin/settings', { method: 'PUT', body: patch }); setOrig(s); toast.show('Configurações salvas.'); }
    catch (e: any) { toast.show(e.message); }
  }
  const consentChanged = orig && (s.consent_text !== orig.consent_text || s.consent_checkbox_label !== orig.consent_checkbox_label);
  return (
    <>
      {toast.el}
      <div className="row space"><h1>Configurações</h1><button className="btn btn-primary" onClick={save}>Salvar alterações</button></div>
      {envInfo && <div className="card"><h2>Ambiente</h2><ul className="hint">
        <li>Ambiente: <strong>{envInfo.environment}</strong></li>
        <li>Turnstile (anti-robô): {envInfo.turnstile ? '✓ configurado' : '✗ não configurado'}</li>
        <li>Planilha Célula IN: {envInfo.sheetsConfigured ? '✓ configurada' : '✗ não configurada'}</li>
        <li>Cloudflare Access: {envInfo.accessConfigured ? '✓ configurado' : '✗ não configurado'}</li></ul></div>}

      <section className="card"><h2>Abertura das inscrições</h2>
        <label className="check"><input type="checkbox" checked={s.form_open} onChange={(e) => set('form_open', e.target.checked)} /><span><strong>Formulário aberto</strong><div className="hint">Antes de abrir publicamente: validar termo de privacidade, controlador, permissões e processo de atendimento.</div></span></label>
        <div className="two">
          <div className="field"><label htmlFor="oa">Abrir em (opcional)</label><input id="oa" type="datetime-local" value={toLocal(s.registration_opens_at)} onChange={(e) => set('registration_opens_at', fromLocal(e.target.value))} /></div>
          <div className="field"><label htmlFor="ca">Encerrar em (opcional)</label><input id="ca" type="datetime-local" value={toLocal(s.registration_closes_at)} onChange={(e) => set('registration_closes_at', fromLocal(e.target.value))} /></div>
        </div>
      </section>

      <section className="card"><h2>Formulário e identidade visual</h2>
        {text('form_title', 'Nome do formulário')}
        {text('intro_text', 'Texto introdutório (parágrafos separados por linha em branco)', 6)}
        {text('logo_url', 'Imagem de capa / logo (URL ou caminho)')}
        <div className="row">{(['primary', 'accent', 'background'] as const).map((c) => (
          <div key={c} className="field"><label htmlFor={'c' + c}>{{ primary: 'Cor principal', accent: 'Cor de destaque', background: 'Fundo' }[c]}</label>
            <input id={'c' + c} type="color" value={s.theme_colors[c]} onChange={(e) => set('theme_colors', { ...s.theme_colors, [c]: e.target.value })} style={{ width: 80, padding: 4 }} /></div>))}</div>
        {text('confirmation_title', 'Título da confirmação')}
        {text('confirmation_text', 'Mensagem de confirmação', 5)}
        <div className="field"><label htmlFor="mc">Limite de caracteres por justificativa</label><input id="mc" type="number" value={s.justification_max_chars} onChange={(e) => set('justification_max_chars', Number(e.target.value))} /></div>
      </section>

      <section className="card"><h2>Privacidade (LGPD)</h2>
        {text('controller_name', 'Responsável pelo tratamento (controlador)')}
        {text('controller_document', 'CNPJ / identificação (opcional)')}
        {text('dpo_contact', 'Canal de contato / encarregado')}
        {text('consent_text', 'Texto do termo', 8)}
        {text('consent_checkbox_label', 'Texto da caixa de aceite', 2)}
        {text('consent_version', 'Versão do termo')}
        {consentChanged && s.consent_version === orig.consent_version && <div className="notice err">O termo foi alterado: informe uma nova versão.</div>}
        {text('privacy_policy_extra', 'Informações adicionais na política de privacidade', 4)}
        <div className="field"><label htmlFor="rd">Retenção (dias até anonimização automática)</label><input id="rd" type="number" min={30} value={s.retention_days} onChange={(e) => set('retention_days', Number(e.target.value))} /></div>
        <h3>Menores de idade</h3>
        <div className="field"><label htmlFor="ma">Idade mínima</label><input id="ma" type="number" value={s.minimum_age} onChange={(e) => set('minimum_age', Number(e.target.value))} style={{ maxWidth: 120 }} /></div>
        {text('minors_blocked_message', 'Mensagem exibida a menores', 2)}
        <label className="check"><input type="checkbox" checked={s.minors_enabled} onChange={(e) => set('minors_enabled', e.target.checked)} /><span>Permitir inscrições de menores<div className="hint">Desabilitado até a organização definir critérios e procedimentos (consentimento de pais/responsáveis — art. 14 LGPD).</div></span></label>
        {s.minors_enabled && !orig.minors_enabled && <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={minorsOk} onChange={(e) => setMinorsOk(e.target.checked)} />Confirmo que os critérios e procedimentos legais foram definidos e aprovados.</label>}
      </section>

      <section className="card"><h2>Mensagens de WhatsApp</h2>
        <p className="hint">Variáveis: {'{nome}'} e {'{tema}'}. Não inclua informações pessoais ou justificativas.</p>
        {Object.entries({ aprovada: 'Participante aprovada', parcialmente_aprovada: 'Parcialmente aprovada', lista_espera: 'Lista de espera', informacoes: 'Solicitação de informações', nao_selecionada: 'Não selecionada' }).map(([k, l]) => (
          <div className="field" key={k}><label htmlFor={'w' + k}>{l}</label><textarea id={'w' + k} rows={4} value={s.whatsapp_templates[k] || ''} onChange={(e) => set('whatsapp_templates', { ...s.whatsapp_templates, [k]: e.target.value })} /></div>))}
      </section>

      <section className="card"><h2>Integração Célula IN</h2>
        <div className="field"><label htmlFor="si">Frequência de sincronização (horas)</label><input id="si" type="number" min={1} value={s.cells_sync_interval_hours} onChange={(e) => set('cells_sync_interval_hours', Number(e.target.value))} style={{ maxWidth: 120 }} /></div>
        {text('celula_in_range', "Intervalo da planilha (opcional, ex.: 'Células'!A:H — vazio = primeira aba)")}
      </section>
      <button className="btn btn-primary" onClick={save}>Salvar alterações</button>
    </>
  );
}
