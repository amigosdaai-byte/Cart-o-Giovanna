# Estimativa de custos operacionais

Tudo cabe nos planos gratuitos para o volume esperado (centenas a poucos milhares de inscrições):

| Serviço | Limite gratuito | Uso estimado | Custo |
|---|---|---|---|
| Workers (Free) | 100.000 requisições/dia | < 5.000/dia em pico | R$ 0 |
| Cron Triggers | incluso | 24 execuções/dia | R$ 0 |
| D1 (Free) | 5 GB; 5 mi leituras/dia; 100 mil escritas/dia | < 50 MB; < 100 mil leituras/dia | R$ 0 |
| D1 Time Travel | 30 dias | — | R$ 0 |
| Turnstile | ilimitado | — | R$ 0 |
| Cloudflare Access (Zero Trust Free) | até 50 usuários | equipe | R$ 0 |
| Google Sheets API | 300 leituras/min por projeto | ~2 a cada sincronização | R$ 0 |
| GitHub | repositório privado | — | R$ 0 |

Custos só surgiriam com: domínio próprio (opcional, ~R$ 40–60/ano), mais de 50 usuários no Access, ou volume acima de 100 mil requisições/dia (Workers Paid: US$ 5/mês).
