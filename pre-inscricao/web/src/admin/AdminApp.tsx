import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { api, ApiError } from '../api';
import { MeCtx, can, type Me } from './ctx';
import Dashboard from './Dashboard';
import Registrations from './Registrations';
import RegistrationDetail from './RegistrationDetail';
import Themes from './Themes';
import Cells from './Cells';
import Reports from './Reports';
import Users from './Users';
import SettingsPage from './SettingsPage';
import Audit from './Audit';

const MENU: [string, string, string[]][] = [
  ['/admin', 'Dashboard', ['dashboard.view']],
  ['/admin/inscricoes', 'Inscrições', ['registrations.view', 'registrations.view_approved']],
  ['/admin/inscricoes?status=pendente_analise&status=em_analise', 'Pendentes de análise', ['registrations.view']],
  ['/admin/inscricoes?status=aprovada', 'Aprovadas', ['registrations.view', 'registrations.view_approved']],
  ['/admin/inscricoes?status=parcialmente_aprovada', 'Parcialmente aprovadas', ['registrations.view', 'registrations.view_approved']],
  ['/admin/inscricoes?status=lista_espera', 'Lista de espera', ['registrations.view']],
  ['/admin/inscricoes?status=nao_selecionada', 'Não selecionadas', ['registrations.view']],
  ['/admin/temas', 'Temas e vagas', ['themes.view', 'themes.manage']],
  ['/admin/celulas', 'Células', ['cells.view']],
  ['/admin/relatorios', 'Relatórios', ['reports.view']],
  ['/admin/usuarios', 'Usuários e permissões', ['users.manage']],
  ['/admin/configuracoes', 'Configurações', ['settings.manage']],
  ['/admin/historico', 'Histórico de atividades', ['audit.view']],
];

export default function AdminApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { document.title = 'Administração — Ministrações'; api<Me>('/api/admin/me').then(setMe).catch(setErr); }, []);
  useEffect(() => setOpen(false), [loc.pathname, loc.search]);

  if (err) {
    return (
      <div className="page" style={{ paddingTop: 60 }}>
        <div className="card">
          <h1>Acesso restrito</h1>
          <p>{err.message}</p>
          {err.status === 401 && <p className="hint">Faça login pelo Cloudflare Access. Em desenvolvimento local, informe um e-mail de teste:
            <button className="btn btn-ghost btn-sm" onClick={() => { const e = prompt('E-mail (modo dev)'); if (e) { localStorage.setItem('devUserEmail', e); location.reload(); } }}>Entrar (dev)</button></p>}
        </div>
      </div>
    );
  }
  if (!me) return <p className="muted" style={{ textAlign: 'center', marginTop: 80 }}>Carregando…</p>;
  const current = loc.pathname + loc.search;
  return (
    <MeCtx.Provider value={me}>
      <div className="admin">
        <div className="topbar"><button className="btn btn-ghost btn-sm" aria-label="Abrir menu" onClick={() => setOpen(true)}>☰</button><strong>Ministrações</strong></div>
        <nav className={'side' + (open ? ' open' : '')} aria-label="Menu principal">
          <div className="brand">Ministrações · Admin</div>
          {MENU.filter(([, , p]) => can(me, ...p)).map(([to, label]) => (
            <NavLink key={to} to={to} end className={() => (current === to || (to === '/admin/inscricoes' && current === to) ? 'active' : '')}>{label}</NavLink>
          ))}
          <div className="who">{me.name}<br />{me.email}<br />Perfil: {me.role}</div>
          {open && <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Fechar</button>}
        </nav>
        <main className="main">
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="inscricoes" element={<Registrations />} />
            <Route path="inscricoes/:id" element={<RegistrationDetail />} />
            <Route path="temas" element={<Themes />} />
            <Route path="celulas" element={<Cells />} />
            <Route path="relatorios" element={<Reports />} />
            <Route path="usuarios" element={<Users />} />
            <Route path="configuracoes" element={<SettingsPage />} />
            <Route path="historico" element={<Audit />} />
          </Routes>
        </main>
      </div>
    </MeCtx.Provider>
  );
}
