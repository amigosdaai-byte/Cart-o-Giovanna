-- Pré-inscrição para Ministrações — esquema inicial
-- Datas sempre em UTC (ISO 8601). Exibição em America/Sao_Paulo no frontend.

CREATE TABLE roles (
  id TEXT PRIMARY KEY,                 -- admin | analise | organizacao | visualizador
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE permissions (
  id TEXT PRIMARY KEY,
  description TEXT NOT NULL
);

CREATE TABLE role_permissions (
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL DEFAULT '',
  role_id TEXT NOT NULL REFERENCES roles(id),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  -- autorização específica (equipe de organização) para ler justificativas
  can_read_justifications INTEGER NOT NULL DEFAULT 0 CHECK (can_read_justifications IN (0,1)),
  -- autorização específica para exportar dados sensíveis
  can_export_sensitive INTEGER NOT NULL DEFAULT 0 CHECK (can_export_sensitive IN (0,1)),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE cells (
  id TEXT PRIMARY KEY,
  external_id TEXT,                    -- identificador da planilha, quando existir
  name TEXT NOT NULL,
  leader_name TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL,           -- nome + líder normalizados (sem acentos, minúsculo)
  dedupe_key TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  last_sync_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_cells_active ON cells(active);

CREATE TABLE participants (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,                 -- normalizado: 55DDDNUMERO (apenas dígitos)
  age INTEGER NOT NULL CHECK (age BETWEEN 0 AND 120),
  anonymized_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_participants_phone ON participants(phone);

CREATE TABLE themes (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  question TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  capacity INTEGER CHECK (capacity IS NULL OR capacity >= 0),  -- NULL = ilimitado
  sort_order INTEGER NOT NULL DEFAULT 0,
  opens_at TEXT,
  closes_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE registrations (
  id TEXT PRIMARY KEY,
  protocol TEXT NOT NULL UNIQUE,
  participant_id TEXT NOT NULL REFERENCES participants(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  in_cell INTEGER NOT NULL CHECK (in_cell IN (0,1)),
  cell_id TEXT REFERENCES cells(id),
  cell_external_id TEXT,
  cell_name_snapshot TEXT,
  cell_leader_snapshot TEXT,
  cell_not_found INTEGER NOT NULL DEFAULT 0 CHECK (cell_not_found IN (0,1)),
  cell_manual_text TEXT,
  needs_cell_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_cell_review IN (0,1)),
  atypical_mother INTEGER NOT NULL DEFAULT 0 CHECK (atypical_mother IN (0,1)),
  status TEXT NOT NULL DEFAULT 'pendente_analise' CHECK (status IN
    ('pendente_analise','em_analise','aprovada','parcialmente_aprovada','lista_espera','nao_selecionada','cancelada')),
  possible_duplicate INTEGER NOT NULL DEFAULT 0 CHECK (possible_duplicate IN (0,1)),
  assigned_user_id TEXT REFERENCES users(id),
  contact_status TEXT NOT NULL DEFAULT 'aguardando_contato' CHECK (contact_status IN
    ('aguardando_contato','contatada','aguardando_resposta','participacao_confirmada','desistiu')),
  anonymized_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_reg_status ON registrations(status);
CREATE INDEX idx_reg_created ON registrations(created_at);
CREATE INDEX idx_reg_participant ON registrations(participant_id);
CREATE INDEX idx_reg_cell ON registrations(cell_id);
CREATE INDEX idx_reg_assigned ON registrations(assigned_user_id);

CREATE TABLE registration_themes (
  id TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  theme_id TEXT NOT NULL REFERENCES themes(id),
  justification_enc TEXT,              -- AES-GCM (nível de aplicação)
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN
    ('pendente','em_analise','aprovado','lista_espera','nao_selecionado','cancelado')),
  decided_by TEXT REFERENCES users(id),
  decided_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (registration_id, theme_id)
);
CREATE INDEX idx_rt_theme_status ON registration_themes(theme_id, status);

CREATE TABLE internal_notes (
  id TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  body_enc TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_notes_reg ON internal_notes(registration_id);

CREATE TABLE approval_history (
  id TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  registration_theme_id TEXT REFERENCES registration_themes(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  reason_enc TEXT,
  user_id TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_approval_reg ON approval_history(registration_id);

CREATE TABLE contact_history (
  id TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  contact_status TEXT NOT NULL,
  template_key TEXT,
  user_id TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_contact_reg ON contact_history(registration_id);

CREATE TABLE consent_records (
  id TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  term_version TEXT NOT NULL,
  accepted INTEGER NOT NULL CHECK (accepted = 1),
  accepted_at TEXT NOT NULL,
  term_text_hash TEXT NOT NULL
);
CREATE INDEX idx_consent_reg ON consent_records(registration_id);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  user_email TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  details TEXT,                        -- JSON sem relatos, justificativas ou credenciais
  ip_hash TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_audit_created ON audit_logs(created_at);
CREATE INDEX idx_audit_entity ON audit_logs(entity, entity_id);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,                 -- JSON
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

CREATE TABLE synchronization_logs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'celula_in',
  trigger TEXT NOT NULL,               -- cron | manual
  status TEXT NOT NULL CHECK (status IN ('running','success','error')),
  cells_found INTEGER,
  error TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX idx_sync_started ON synchronization_logs(started_at);

CREATE TABLE rate_limits (
  bucket TEXT PRIMARY KEY,             -- chave:janela
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

-- ===== Dados iniciais =====
INSERT INTO roles (id, name, description) VALUES
 ('admin','Administrador','Acesso integral'),
 ('analise','Equipe de análise','Análise, aprovação por tema, observações e contato'),
 ('organizacao','Equipe de organização','Aprovadas, temas/vagas e confirmação de participação'),
 ('visualizador','Visualizador','Somente indicadores agregados');

INSERT INTO permissions (id, description) VALUES
 ('dashboard.view','Ver indicadores agregados'),
 ('registrations.view','Ver inscrições'),
 ('registrations.view_approved','Ver somente participantes aprovadas'),
 ('justifications.read','Ler justificativas pessoais'),
 ('registrations.decide','Aprovar/alterar status por tema'),
 ('notes.write','Registrar observações internas'),
 ('notes.read','Ler observações internas'),
 ('contact.manage','Contato e status de contato'),
 ('themes.view','Consultar temas e vagas'),
 ('themes.manage','Gerenciar temas e vagas'),
 ('cells.view','Consultar catálogo de células'),
 ('cells.sync','Sincronizar células'),
 ('reports.view','Ver e exportar relatórios agregados/sem dados sensíveis'),
 ('users.manage','Gerenciar usuários'),
 ('settings.manage','Alterar configurações'),
 ('audit.view','Ver histórico de atividades'),
 ('data.erase','Anonimizar/excluir dados (LGPD)');

INSERT INTO role_permissions (role_id, permission_id)
 SELECT 'admin', id FROM permissions;
INSERT INTO role_permissions (role_id, permission_id) VALUES
 ('analise','dashboard.view'),('analise','registrations.view'),('analise','justifications.read'),
 ('analise','registrations.decide'),('analise','notes.write'),('analise','notes.read'),
 ('analise','contact.manage'),('analise','themes.view'),('analise','cells.view'),('analise','reports.view'),
 ('organizacao','dashboard.view'),('organizacao','registrations.view_approved'),('organizacao','themes.view'),
 ('organizacao','contact.manage'),('organizacao','cells.view'),('organizacao','reports.view'),
 ('visualizador','dashboard.view');

INSERT INTO themes (id, slug, name, question, active, capacity, sort_order, created_at, updated_at) VALUES
 ('th_luto','luto','Luto','Por que você deseja receber ministração sobre Luto?',1,NULL,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('th_rejeicao','rejeicao','Rejeição','Por que você deseja receber ministração sobre Rejeição?',1,NULL,2,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('th_perdao','perdao','Perdão','Por que você deseja receber ministração sobre Perdão?',1,NULL,3,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('th_gerar','gerar','Gerar','Por que você deseja receber ministração sobre Gerar?',1,NULL,4,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
