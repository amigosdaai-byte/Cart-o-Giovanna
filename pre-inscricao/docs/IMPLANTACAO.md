# Implantação, configuração, rollback e backup

## Recursos já criados na Cloudflare (conta Amigosdaai)

| Recurso | Nome | Estado |
|---|---|---|
| D1 homologação | `ministracoes-db-homolog` (id `ffb34acb-723a-4bb2-8887-cbd82c07e123`) | criado e com a migration 0001 aplicada |
| Worker homologação | `pre-inscricao-ministracoes-homolog` | **não publicado** — ver PENDENCIAS.md |

Nenhum Worker ou banco existente foi alterado.

## 1. Pré-requisitos

- Node 20+, `npm install --legacy-peer-deps`
- Token de API da Cloudflare com permissões *Workers Scripts: Edit*, *D1: Edit*, *Turnstile: Edit*, *Access: Apps and Policies: Edit*: `export CLOUDFLARE_API_TOKEN=...` e `export CLOUDFLARE_ACCOUNT_ID=7f24d5ca1f90b66a325a85c9468805e4`

## 2. Turnstile

Painel Cloudflare → Turnstile → *Add widget* → domínio do Worker (ex.: `pre-inscricao-ministracoes-homolog.<subdominio>.workers.dev`), modo *Managed*.
- Site key → `TURNSTILE_SITE_KEY` em `wrangler.toml` (`[env.homolog.vars]`)
- Secret → `npx wrangler secret put TURNSTILE_SECRET --env homolog`

## 3. Secrets

```bash
npm run gen:secrets   # gera valores aleatórios
npx wrangler secret put DATA_ENCRYPTION_KEY --env homolog
npx wrangler secret put HASH_PEPPER --env homolog
```
> **Guarde a `DATA_ENCRYPTION_KEY` num cofre de senhas.** Sem ela, as justificativas dos backups não podem ser lidas. Use chaves diferentes em homologação e produção.

## 4. Planilha Célula IN (somente leitura)

1. Google Cloud Console → projeto → ative **Google Sheets API**.
2. *IAM → Service Accounts* → criar conta (sem papéis) → *Keys* → JSON.
3. Na planilha Célula IN: **Compartilhar** com o e-mail da conta de serviço como **Leitor**.
4. `CELULA_IN_SPREADSHEET_ID` (trecho da URL entre `/d/` e `/edit`) em `wrangler.toml`.
5. `npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON --env homolog` (colar o JSON inteiro).
6. Se as células não estiverem na primeira aba, ajuste **Configurações → Intervalo da planilha** no painel (ex.: `'Células'!A:H`).
7. Painel → Células → **Sincronizar agora**.

## 5. Cloudflare Access (login do painel)

Zero Trust → *Access → Applications → Add → Self-hosted*:
- Domínio: o mesmo do Worker, **caminho `/admin`** e uma segunda entrada para **`/api/admin`**.
- Política *Allow*: e-mails da equipe (ou domínio). Método: *One-time PIN* (código por e-mail; gratuito).
- Copie o **Application Audience (AUD)** → `ACCESS_AUD`; o domínio do time (`<time>.cloudflareaccess.com`) → `ACCESS_TEAM_DOMAIN`.
- Em `BOOTSTRAP_ADMIN_EMAILS` coloque o(s) e-mail(s) do primeiro administrador. Os demais usuários são cadastrados no painel (Usuários e permissões).

## 6. Deploy de homologação

```bash
npm test
npm run deploy:homolog        # build + wrangler deploy --env homolog
npm run db:migrate:remote     # aplica migrations novas (a 0001 já está aplicada)
```
URLs: `https://pre-inscricao-ministracoes-homolog.<subdominio>.workers.dev/` (formulário) e `/admin` (painel).

O formulário começa **fechado** (`form_open = false`). Abra em Configurações após validar termo, controlador e permissões.

## 7. Produção

1. Criar D1: `npx wrangler d1 create ministracoes-db-prod` → colocar o id em `[env.production]`.
2. `npx wrangler d1 migrations apply ministracoes-db-prod --remote --env production`
3. Repetir os passos 2–5 com `--env production` (novas chaves!).
4. (Opcional) domínio próprio: *Workers → Settings → Domains & Routes*.
5. `npm run deploy:production`.

## 8. Rollback

- **Código:** `npx wrangler deployments list --env production` → `npx wrangler rollback <version-id> --env production` (instantâneo).
- **Dados:** D1 Time Travel (últimos 30 dias, gratuito): `npx wrangler d1 time-travel info ministracoes-db-prod` e `npx wrangler d1 time-travel restore ministracoes-db-prod --timestamp=<ISO>`.
- Migrations são apenas aditivas; ao criar uma nova, inclua no PR o SQL de reversão.

## 9. Backup e restauração

- Automático: D1 Time Travel (ponto no tempo, 30 dias).
- Manual/semanal: `npm run backup:production` → `backups/*.sql` (fora do git). Guarde criptografado (contém dados pessoais; justificativas já vão cifradas).
- Restaurar em banco novo: `npx wrangler d1 create ministracoes-db-restore` → `npx wrangler d1 execute ministracoes-db-restore --remote --file backups/<arquivo>.sql` → trocar o `database_id` no `wrangler.toml` → deploy.
- Teste do procedimento: `bash scripts/restore-test.sh` (exporta e restaura localmente, compara contagens).
