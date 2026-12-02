# Relatório de testes

Execução: `npm test` — **50/50 aprovados** (unitários + integração). Integração roda contra o **Worker real** (`wrangler dev`) com **D1 local** criado do zero pelas migrations e dados **fictícios** (`tests/fixtures/seed.sql`).

| # | Critério | Resultado | Como |
|---|---|---|---|
| 1 | Inscrição em célula | ✅ | integração: grava id externo e nome |
| 2 | Inscrição sem célula | ✅ | integração: campos de célula ignorados |
| 3 | Busca de células da Célula IN | ✅ parcial | busca por nome/líder, só ativas, sem dados pessoais — **com catálogo fictício**; leitura da planilha real bloqueada (ver Pendências). Parser testado com planilha simulada (cabeçalho com título acima, duplicadas, inativas, colunas de telefone/endereço descartadas) |
| 4 | Célula não encontrada | ✅ | sinaliza conferência; filtro funciona |
| 5/6 | Um / vários temas | ✅ | justificativa própria por tema |
| 7 | Bloqueio sem justificativa | ✅ | backend (422) + frontend (visual verificado) |
| 8 | Bloqueio sem aceite LGPD | ✅ | 422; aceite registra versão/data/hash |
| 9 | Mãe atípica | ✅ | |
| 10 | Duplicadas por telefone | ✅ | formatos diferentes do mesmo número; nada excluído |
| 11 | Aprovação integral | ✅ | |
| 12 | Aprovação parcial | ✅ | |
| 13 | Lista de espera | ✅ | |
| 14 | Concorrência de vagas | ✅ | 6 aprovações simultâneas por 2 usuários em tema de 2 vagas → exatamente 2 aprovadas, 4 recusadas (409) |
| 15 | Alteração de decisão | ✅ | justificativa obrigatória; histórico e auditoria (sem o texto do motivo) |
| 16 | Filtros combinados | ✅ | 9 filtros simultâneos |
| 17 | Exportação | ✅ | CSV, Excel (SpreadsheetML) para 10 relatórios; PDF via impressão do navegador (verificado manualmente) |
| 18 | Restrições por perfil | ✅ | visualizador, organização, análise, inativo, não cadastrado |
| 19 | Planilha indisponível | ✅ | falha registrada, alerta no painel, catálogo anterior em uso |
| 20 | Celular | ✅ | Playwright em iPhone 13: preenchimento, busca de célula, erros, envio, protocolo; sem erros no console |
| 21 | Persistência | ✅ | dados no D1; justificativa cifrada e lida de volta |
| 22 | Admin protegido | ✅ | 401 sem login; CSRF; Origin externa; SQL injection inofensivo |
| 23 | Menores bloqueados | ✅ | 422 + mensagem; habilitar exige confirmação explícita |
| 24 | Restauração de backup | ✅ | `scripts/restore-test.sh`: export → import em banco novo → contagens idênticas |

Extras: idempotência com envios simultâneos, honeypot, rate limit (429), termo alterado exige nova versão, anonimização, formulário fechado, cabeçalhos de segurança, normalização de telefone.

Bugs encontrados pelos testes e corrigidos: telefone com zero antes do DDD (`0 11 9...`) era rejeitado; linha de título acima do cabeçalho da planilha era confundida com o cabeçalho; páginas estáticas sem cabeçalhos de segurança.

**Não testado em ambiente publicado** (Worker não publicado — ver Pendências): Turnstile real, Cloudflare Access real, cron real, leitura da planilha real.
