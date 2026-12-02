import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, maskPhone } from './api';

type Theme = { id: string; name: string; question: string };
type Cell = { id: string; name: string; leader: string };
type Config = { settings: any; formOpen: boolean; themes: Theme[]; turnstileSiteKey: string | null };

declare global { interface Window { turnstile?: any; onTurnstileLoad?: () => void } }

function Paragraphs({ text }: { text: string }) {
  return <>{String(text || '').split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}</>;
}

function useTurnstile(siteKey: string | null) {
  const ref = useRef<HTMLDivElement>(null);
  const [token, setToken] = useState('');
  const widget = useRef<string | null>(null);
  useEffect(() => {
    if (!siteKey || !ref.current) return;
    const render = () => {
      if (!window.turnstile || !ref.current || widget.current) return;
      widget.current = window.turnstile.render(ref.current, {
        sitekey: siteKey, language: 'pt-BR', callback: setToken, 'expired-callback': () => setToken(''), 'error-callback': () => setToken(''),
      });
    };
    if (window.turnstile) render();
    else {
      window.onTurnstileLoad = render;
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit';
      s.async = true; document.head.appendChild(s);
    }
  }, [siteKey]);
  const reset = () => { if (window.turnstile && widget.current) window.turnstile.reset(widget.current); setToken(''); };
  return { ref, token, reset };
}

function CellPicker({ value, onChange, invalid }: { value: Cell | null; onChange: (c: Cell | null) => void; invalid: boolean }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Cell[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setItems([]); return; }
    setLoading(true);
    const t = setTimeout(() => {
      api<{ cells: Cell[] }>('/api/public/cells?q=' + encodeURIComponent(q.trim()))
        .then((r) => { setItems(r.cells); setActive(0); setOpen(true); })
        .catch(() => setItems([])).finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  if (value) {
    return (
      <div className="selected-cell">
        <div><strong>{value.name}</strong>{value.leader && <div className="hint">Líder: {value.leader}</div>}</div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onChange(null); setQ(''); }}>Trocar</button>
      </div>
    );
  }
  return (
    <div className="combo">
      <input id="cell" type="text" role="combobox" aria-expanded={open} aria-controls="cell-list" aria-autocomplete="list" autoComplete="off"
        className={invalid ? 'invalid' : ''} placeholder="Digite o nome da célula ou do líder" value={q}
        onChange={(e) => setQ(e.target.value)} onFocus={() => items.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter' && open && items[active]) { e.preventDefault(); onChange(items[active]); setOpen(false); }
        }} />
      {loading && <div className="hint">Buscando…</div>}
      {open && q.trim().length >= 2 && (
        <ul id="cell-list" role="listbox">
          {items.length === 0 && !loading && <li aria-disabled>Nenhuma célula encontrada. Use a opção “Não encontrei minha célula”.</li>}
          {items.map((c, i) => (
            <li key={c.id} role="option" aria-selected={i === active} onMouseDown={() => { onChange(c); setOpen(false); }}>
              {c.name}{c.leader && <small>Líder: {c.leader}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function PublicForm() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [age, setAge] = useState('');
  const [inCell, setInCell] = useState<boolean | null>(null);
  const [cell, setCell] = useState<Cell | null>(null);
  const [cellNotFound, setCellNotFound] = useState(false);
  const [cellManual, setCellManual] = useState('');
  const [atypical, setAtypical] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [just, setJust] = useState<Record<string, string>>({}); // preservado ao desmarcar/remarcar
  const [consent, setConsent] = useState(false);
  const [hp, setHp] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitErr, setSubmitErr] = useState('');
  const [sending, setSending] = useState(false);
  const [protocol, setProtocol] = useState('');
  const idemKey = useMemo(() => crypto.randomUUID(), []);
  const ts = useTurnstile(cfg?.turnstileSiteKey ?? null);

  useEffect(() => { api<Config>('/api/public/config').then(setCfg).catch(() => setLoadErr('Não foi possível carregar o formulário. Tente novamente em instantes.')); }, []);
  useEffect(() => {
    if (!cfg) return;
    document.title = cfg.settings.form_title;
    const c = cfg.settings.theme_colors || {};
    const root = document.documentElement.style;
    if (c.primary) { root.setProperty('--primary', c.primary); root.setProperty('--primary-dark', c.primary); }
    if (c.accent) root.setProperty('--accent', c.accent);
    if (c.background) root.setProperty('--bg', c.background);
  }, [cfg]);

  if (loadErr) return <div className="page"><div className="card notice err" style={{ marginTop: 40 }}>{loadErr}</div></div>;
  if (!cfg) return <div className="page"><p style={{ textAlign: 'center', marginTop: 80 }} className="muted">Carregando…</p></div>;
  const s = cfg.settings;
  const max = s.justification_max_chars as number;
  const chosen = cfg.themes.filter((t) => selected[t.id]);

  const done = [
    fullName.trim().includes(' '), phone.replace(/\D/g, '').length >= 10, !!age,
    inCell === false || (inCell === true && (cellNotFound ? cellManual.trim().length > 1 : !!cell)),
    chosen.length > 0 && chosen.every((t) => (just[t.id] || '').trim()), consent,
  ];
  const pct = Math.round((done.filter(Boolean).length / done.length) * 100);

  function validate() {
    const e: Record<string, string> = {};
    if (!fullName.trim().includes(' ') || fullName.trim().length < 3) e.fullName = 'Informe seu nome completo.';
    const d = phone.replace(/\D/g, '');
    if (d.length < 10 || (d.length === 11 && d[2] !== '9')) e.phone = 'Informe um telefone/WhatsApp válido com DDD.';
    const a = Number(age);
    if (!Number.isInteger(a) || a < 1 || a > 120) e.age = 'Informe uma idade válida.';
    else if (a < s.minimum_age && !s.minors_enabled) e.age = s.minors_blocked_message;
    if (inCell === null) e.inCell = 'Informe se está participando de uma célula.';
    if (inCell && !cellNotFound && !cell) e.cell = 'Selecione sua célula.';
    if (inCell && cellNotFound && cellManual.trim().length < 2) e.cell = 'Informe o nome da célula ou do líder.';
    if (chosen.length === 0) e.themes = 'Selecione pelo menos um tema.';
    for (const t of chosen) {
      const j = (just[t.id] || '').trim();
      if (!j) e['theme_' + t.id] = 'Explique brevemente o motivo desta escolha.';
      else if (j.length > max) e['theme_' + t.id] = `Máximo de ${max} caracteres.`;
    }
    if (!consent) e.consent = 'É necessário ler e aceitar o termo para enviar.';
    if (cfg!.turnstileSiteKey && !ts.token) e.turnstile = 'Aguarde a verificação de segurança.';
    return e;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (sending) return;
    setSubmitErr('');
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      const first = Object.keys(e)[0];
      document.getElementById(first.startsWith('theme_') ? first : first === 'themes' ? 'themes' : first)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setSending(true);
    try {
      const r = await api<{ protocol: string }>('/api/public/registrations', {
        method: 'POST',
        body: {
          idempotencyKey: idemKey, fullName, phone, age: Number(age), inCell, cellId: inCell && !cellNotFound ? cell?.id : null,
          cellNotFound: !!inCell && cellNotFound, cellManualText: inCell && cellNotFound ? cellManual : undefined, atypicalMother: atypical,
          // somente temas selecionados no momento do envio
          themes: chosen.map((t) => ({ themeId: t.id, justification: just[t.id] })),
          consentAccepted: consent, consentVersion: s.consent_version, turnstileToken: ts.token, website: hp,
        },
      });
      setProtocol(r.protocol);
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (err instanceof ApiError && err.data?.fields) setErrors(err.data.fields);
      setSubmitErr(err instanceof ApiError ? err.message : 'Falha de conexão. Verifique sua internet e tente novamente.');
      ts.reset();
    } finally { setSending(false); }
  }

  const Err = ({ k }: { k: string }) => errors[k] ? <div className="error" role="alert">{errors[k]}</div> : null;

  if (protocol) {
    return (
      <>
        <div className="hero"><img src={s.logo_url} alt="" /></div>
        <div className="page">
          <div className="card success" aria-live="polite">
            <div className="icon" aria-hidden>✓</div>
            <h1>{s.confirmation_title}</h1>
            <Paragraphs text={s.confirmation_text} />
            <div>Seu número de protocolo:</div>
            <div className="protocol">{protocol}</div>
            <p className="hint">Guarde este número para eventuais contatos com a equipe.</p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="hero"><img src={s.logo_url} alt="Ilustração de uma jovem segurando flores, olhando para o alto" /></div>
      <main className="page">
        <h1 className="title">{s.form_title}</h1>
        <div className="intro"><Paragraphs text={s.intro_text} /></div>

        {!cfg.formOpen ? (
          <div className="card notice">As pré-inscrições não estão abertas no momento. Acompanhe os avisos da sua célula.</div>
        ) : (
          <form onSubmit={submit} noValidate>
            <div className="progress" aria-hidden>
              <div className="progress-bar"><div style={{ width: pct + '%' }} /></div>
              <small>{pct}% preenchido</small>
            </div>
            <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden name="website" value={hp} onChange={(e) => setHp(e.target.value)} />

            <section className="card" aria-labelledby="s1">
              <h2 id="s1">Seus dados</h2>
              <div className={'field' + (errors.fullName ? ' invalid' : '')}>
                <label htmlFor="fullName">Nome completo <span className="req">*</span></label>
                <input id="fullName" type="text" autoComplete="name" maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} aria-invalid={!!errors.fullName} />
                <Err k="fullName" />
              </div>
              <div className={'field' + (errors.phone ? ' invalid' : '')}>
                <label htmlFor="phone">Telefone/WhatsApp <span className="req">*</span></label>
                <input id="phone" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="(00) 00000-0000" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} aria-invalid={!!errors.phone} />
                <Err k="phone" />
              </div>
              <div className={'field' + (errors.age ? ' invalid' : '')}>
                <label htmlFor="age">Idade <span className="req">*</span></label>
                <input id="age" type="number" inputMode="numeric" min={1} max={120} value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, '').slice(0, 3))} aria-invalid={!!errors.age} style={{ maxWidth: 160 }} />
                <Err k="age" />
              </div>
              <div className="field" id="inCell">
                <span className="label" id="inCellLbl">Você está participando de uma célula? <span className="req">*</span></span>
                <div className="seg" role="group" aria-labelledby="inCellLbl">
                  <button type="button" aria-pressed={inCell === true} onClick={() => setInCell(true)}>Sim</button>
                  <button type="button" aria-pressed={inCell === false} onClick={() => setInCell(false)}>Não</button>
                </div>
                <Err k="inCell" />
              </div>
              {inCell && (
                <div className={'field' + (errors.cell ? ' invalid' : '')}>
                  <label htmlFor="cell">Qual é a sua célula? <span className="req">*</span></label>
                  {!cellNotFound && <CellPicker value={cell} onChange={setCell} invalid={!!errors.cell} />}
                  <label className="check" style={{ marginTop: 10, fontWeight: 400 }}>
                    <input type="checkbox" checked={cellNotFound} onChange={(e) => { setCellNotFound(e.target.checked); if (e.target.checked) setCell(null); }} />
                    <span>Não encontrei minha célula</span>
                  </label>
                  {cellNotFound && (
                    <div className="field">
                      <label htmlFor="cellManual">Nome da célula ou do líder <span className="req">*</span></label>
                      <input id="cellManual" type="text" maxLength={150} value={cellManual} onChange={(e) => setCellManual(e.target.value)} />
                      <div className="hint">Nossa equipe fará a conferência.</div>
                    </div>
                  )}
                  <Err k="cell" />
                </div>
              )}
              <label className="check">
                <input type="checkbox" checked={atypical} onChange={(e) => setAtypical(e.target.checked)} />
                <span>Sou mãe atípica<div className="hint">Opcional. Usado apenas para organizar o acolhimento.</div></span>
              </label>
            </section>

            <section className="card" aria-labelledby="s2" id="themes">
              <h2 id="s2">Em quais áreas você deseja receber ministração? <span className="req">*</span></h2>
              <p className="hint" style={{ marginTop: -4 }}>Selecione os temas nos quais deseja receber ministração e explique brevemente o motivo de cada escolha. Não é preciso contar detalhes.</p>
              {cfg.themes.map((t) => {
                const on = !!selected[t.id];
                const len = (just[t.id] || '').length;
                return (
                  <div key={t.id} className={'theme-card' + (on ? ' on' : '')}>
                    <label>
                      <input type="checkbox" checked={on} onChange={(e) => setSelected({ ...selected, [t.id]: e.target.checked })} aria-controls={'theme_' + t.id} />
                      {t.name}
                    </label>
                    {on && (
                      <div className={'just' + (errors['theme_' + t.id] ? ' invalid' : '')}>
                        <label htmlFor={'theme_' + t.id} style={{ fontWeight: 600 }}>{t.question} <span className="req">*</span></label>
                        <textarea id={'theme_' + t.id} maxLength={max} value={just[t.id] || ''} onChange={(e) => setJust({ ...just, [t.id]: e.target.value })} aria-invalid={!!errors['theme_' + t.id]} />
                        <div className={'counter' + (len > max ? ' over' : '')}>{len}/{max}</div>
                        <Err k={'theme_' + t.id} />
                      </div>
                    )}
                  </div>
                );
              })}
              <Err k="themes" />
            </section>

            <section className="card" aria-labelledby="s3" id="consent">
              <h2 id="s3">Privacidade</h2>
              <div className="privacy-box" tabIndex={0}>{s.consent_text}</div>
              <p className="hint">Leia a <Link to="/privacidade" target="_blank">Política de Privacidade completa</Link>. Versão do termo: {s.consent_version}.</p>
              <label className="check" style={errors.consent ? { borderColor: 'var(--err)' } : undefined}>
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-invalid={!!errors.consent} />
                <span>{s.consent_checkbox_label} <span className="req">*</span></span>
              </label>
              <Err k="consent" />
            </section>

            {cfg.turnstileSiteKey && <div style={{ display: 'flex', justifyContent: 'center', margin: '12px 0' }} id="turnstile"><div ref={ts.ref} /></div>}
            <Err k="turnstile" />
            {submitErr && <div className="notice err" role="alert" style={{ margin: '12px 0' }}>{submitErr}</div>}
            <button className="btn btn-primary btn-block" type="submit" disabled={sending}>{sending ? 'Enviando…' : 'Enviar pré-inscrição'}</button>
          </form>
        )}
        <div className="footer"><Link to="/privacidade">Política de Privacidade</Link></div>
      </main>
    </>
  );
}
