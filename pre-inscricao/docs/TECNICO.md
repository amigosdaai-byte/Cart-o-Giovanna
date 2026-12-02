# Documentação técnica

## Arquitetura

```
Participante (celular) ──HTTPS──▶ Cloudflare Worker "pre-inscricao-ministracoes"
                                   ├─ Static Assets (React SPA: /, /privacidade, /admin/*)
                                   ├─ /api/public/*  (config, busca de células, envio)  ← Turnstile + rate limit
                                   ├─ /api/admin/*   (painel)  ← Cloudflare Access JWT + RBAC + CSRF
                                   ├─ D1 (ministracoes-db-*)   ← fonte oficial
                                   └─ Cron (a cada hora) ─▶ Google Sheets API (Célula IN, leitura) ─▶ cache em `cells`
```

Decisões e análise crítica:

- **Um único Worker** (assets + API) em vez de Pages + Worker: um deploy, um domínio, sem CORS.
- **D1** é suficiente (volume esperado de centenas/milhares de inscrições) e gratuito. As escritas no D1 são serializadas, o que permite **controle atômico de vagas** com um único `UPDATE ... WHERE (SELECT COUNT(*) aprovadas) < capacidade` — sem contadores que possam dessincronizar.
- **Cloudflare Access** em vez de senha própria: sem armazenar senhas, MFA/código por e-mail, bloqueio e controle de tentativas feitos pela Cloudflare. O Worker **valida o JWT** (assinatura RS256, `aud`, `iss`, `exp`) e ainda exige que o e-mail esteja cadastrado e ativo na tabela `users` — dupla barreira.
- **Google Sheets só pelo backend**, com cache: o formulário consulta o D1, nunca a planilha. Se a planilha cair, o último catálogo válido continua em uso.
- **Criptografia em nível de aplicação** (AES-256-GCM) para justificativas, observações e motivos de decisão. A chave fica só em *secret* do Worker. Um vazamento do banco ou de um backup não expõe os relatos.

## Banco de dados (migrations/0001_init.sql)

| Tabela | Função |
|---|---|
| `participants` | nome, telefone normalizado (`55DDDNNNNNNNNN`), idade |
| `registrations` | inscrição: protocolo, célula (id + nome/líder no momento da inscrição), mãe atípica, status geral, duplicidade, responsável, status de contato, chave de idempotência |
| `themes` | temas, vagas (`NULL` = ilimitado), ordem, período, ativo |
| `registration_themes` | um registro por tema solicitado: justificativa **criptografada** e status individual |
| `cells` | catálogo sincronizado (somente id, nome, líder, ativo — sem telefones/endereços) |
| `users`, `roles`, `permissions`, `role_permissions` | RBAC |
| `internal_notes` | observações (criptografadas) |
| `approval_history` | toda mudança de status por tema, com motivo criptografado |
| `contact_history` | mudanças de status de contato |
| `consent_records` | aceite: versão, data/hora UTC, hash do texto aceito |
| `audit_logs` | auditoria (sem relatos/justificativas/tokens) |
| `settings` | configurações editáveis no painel (JSON) |
| `synchronization_logs` | histórico de sincronizações da Célula IN |
| `rate_limits` | janelas de rate limit |

Datas em UTC (ISO-8601); exibição em `America/Sao_Paulo`.

### Status geral (calculado a partir dos temas — `worker/src/status.ts`)

| Situação dos temas (ignorando cancelados) | Status geral |
|---|---|
| todos aprovados | Aprovada |
| algum aprovado, outros não | Parcialmente aprovada |
| todos pendentes | Pendente de análise |
| nenhum aprovado, algum pendente/em análise | Em análise |
| nenhum aprovado, algum em lista de espera | Lista de espera |
| todos não selecionados | Não selecionada |
| todos cancelados | Cancelada |

## Segurança implementada

| Requisito | Implementação |
|---|---|
| HTTPS | Cloudflare (HSTS no cabeçalho) |
| Autenticação admin | Cloudflare Access + validação do JWT no Worker + cadastro ativo obrigatório |
| RBAC no backend | `requirePerm()` em toda rota; organização só enxerga inscrições com tema aprovado (filtro SQL + 404 em IDs fora do escopo) |
| SQL Injection | 100% consultas parametrizadas (`bind`) — testado |
| XSS | React escapa todo conteúdo; nenhum `dangerouslySetInnerHTML`; CSP restritiva |
| CSRF | cabeçalho `X-Requested-With` obrigatório + verificação de `Origin` em métodos de escrita — testado |
| Rate limiting | D1: 8 envios/10 min por IP; 120 buscas/min; 300 req/min no admin |
| Robôs | Turnstile (validado no servidor), honeypot, idempotência |
| Cliques repetidos | chave de idempotência única → mesmo protocolo — testado com envios simultâneos |
| Secrets | `wrangler secret put`; nada no repositório (`.dev.vars` no `.gitignore`) |
| Logs | erros registram só tipo/mensagem curta; auditoria nunca grava relatos |
| IDOR | IDs UUID aleatórios + checagem de escopo por perfil |
| Exportação sensível | só usuários com `can_export_sensitive` + leitura de justificativas; auditada |
| CSV injection | células iniciadas por `= + - @` são prefixadas |
| Retenção | anonimização automática diária após N dias (configurável); anonimização/exclusão manual por pedido da titular |
| Cabeçalhos | CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, noindex |

## API

Público: `GET /api/public/config`, `GET /api/public/cells?q=`, `POST /api/public/registrations`.

Admin (todas exigem Access + perfil): `me`, `dashboard`, `registrations` (lista com filtros: `q, phone, ageMin, ageMax, ageBand, themeId, themeStatus, cellId, cell, inCell, atypical, status (múltiplo), from, to, assignedUserId, duplicate, needsCellReview, contactStatus, page`), `registrations/:id` (GET/DELETE), `.../themes/:rtId/status`, `.../approve-all`, `.../notes`, `.../assign`, `.../contact`, `.../cell`, `.../not-duplicate`, `.../anonymize`, `themes` (CRUD + `reorder`), `cells`, `cells/status`, `cells/sync`, `users`, `settings`, `audit`, `reports/:tipo?format=json|csv|xls[&sensitive=1]`, `retention/run`, `whatsapp-templates`.

## Integração Célula IN

`worker/src/sheets.ts`: autentica com a conta de serviço (JWT RS256 assinado no próprio Worker), lê a primeira aba (ou o intervalo configurado), **detecta as colunas pelo cabeçalho** (nome da célula, líder, id/código, status/situação — tolerante a acentos e a linhas de título acima do cabeçalho), descarta todas as outras colunas em memória, filtra inativas, remove duplicidades (por id; sem id, por nome+líder) e grava no D1. Células que somem da planilha ficam inativas (não são apagadas). Falha → log de erro, catálogo anterior preservado, alerta no painel.
