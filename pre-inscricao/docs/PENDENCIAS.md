# Pendências e bloqueios

## Bloqueios de integração (precisam de ação sua)

1. **Publicação do Worker (homologação).** As ferramentas Cloudflare conectadas a esta sessão permitem criar/consultar D1, mas não publicar Workers, e não há token de API no ambiente. O banco de homologação **já foi criado e migrado**. Para publicar: gerar um token (IMPLANTACAO.md §1) e rodar `npm run deploy:homolog`.
2. **Planilha Célula IN não localizada.** A conexão com o Google disponível aqui lê planilhas por ID, mas não pesquisa o Drive. Preciso do **link da planilha** para analisar a estrutura real; a integração detecta as colunas automaticamente, mas convém validar com a planilha verdadeira. Também é preciso criar a **conta de serviço** e compartilhar a planilha com ela (IMPLANTACAO.md §4).
3. **Repositório GitHub isolado.** A integração do GitHub desta sessão não tem permissão para criar repositórios (HTTP 403). O código foi versionado na pasta isolada `pre-inscricao/` do repositório `Cart-o-Giovanna`, branch `claude/nice-feynman-2gqkzu`, sem alterar os arquivos existentes. Para mover: crie um repositório privado vazio e rode `git subtree split -P pre-inscricao -b ministracoes && git push <novo-repo> ministracoes:main`.
4. **Turnstile e Cloudflare Access**: precisam ser criados no painel (ou via token) — IMPLANTACAO.md §2 e §5.

## Validações obrigatórias antes da publicação

- Nome do **controlador**, CNPJ e **canal de contato/encarregado** (hoje `[A DEFINIR]`).
- **Base legal** (consentimento × art. 11, II, "d" para organizações religiosas) — validar com assessoria jurídica.
- Texto final do termo e versão `1.0` (hoje `1.0-rascunho`).
- Política de **menores** (desabilitada; idade mínima 18).
- **Prazo de retenção** (padrão 365 dias).
- Processo de atendimento às participantes (quem responde pedidos LGPD e prazo).
- Revisão dos perfis e usuários.

## Melhorias futuras sugeridas

- Exportação PDF gerada no servidor (hoje: impressão do navegador → PDF, sem custo).
- Rotação da chave de criptografia (prefixo `v1:` já previsto no formato).
- Notificação por e-mail quando a sincronização falhar.
