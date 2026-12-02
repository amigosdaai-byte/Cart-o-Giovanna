# Pré-inscrição para Ministrações

Sistema de pré-inscrição com formulário público (mobile-first) e painel administrativo para análise e aprovação **por tema**, integrado à planilha **Célula IN** (somente leitura).

| Parte | Tecnologia |
|---|---|
| Frontend | React 19 + TypeScript + Vite (SPA servida como Static Assets do Worker) |
| Backend | Cloudflare Worker (TypeScript, sem framework) |
| Banco | Cloudflare D1 (SQLite) — fonte oficial das inscrições |
| Anti-robô | Cloudflare Turnstile + honeypot + rate limit + idempotência |
| Login admin | Cloudflare Access (Zero Trust, gratuito até 50 usuários) + RBAC no banco |
| Células | Google Sheets API (conta de serviço, escopo `spreadsheets.readonly`) com cache no D1 |

## Comandos

```bash
npm install --legacy-peer-deps
npm run gen:secrets          # gera DATA_ENCRYPTION_KEY e HASH_PEPPER → copie para .dev.vars
npm run db:migrate:local
npm run build && npx wrangler dev   # http://localhost:8787  (admin: /admin, modo dev)
npm test                     # 50 testes (unitários + integração com Worker e D1 reais locais)
bash scripts/restore-test.sh # teste de backup/restauração
```

## Documentação

- [docs/TECNICO.md](docs/TECNICO.md) — arquitetura, banco, segurança, API
- [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md) — configuração, homologação, produção, rollback, backup
- [docs/MANUAL-ADMIN.md](docs/MANUAL-ADMIN.md) — manual da equipe
- [docs/TESTES.md](docs/TESTES.md) — relatório de testes
- [docs/CUSTOS.md](docs/CUSTOS.md) — estimativa de custos
- [docs/PENDENCIAS.md](docs/PENDENCIAS.md) — pendências e bloqueios
