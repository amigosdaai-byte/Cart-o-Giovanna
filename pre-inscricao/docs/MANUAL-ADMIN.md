# Manual administrativo

## Acesso
Abra `/admin`. Informe seu e-mail e o código recebido (Cloudflare Access). Só entra quem foi cadastrado em **Usuários e permissões**.

## Perfis
- **Administrador:** tudo.
- **Equipe de análise:** inscrições, justificativas, decisões por tema, observações, contato.
- **Equipe de organização:** somente aprovadas (sem justificativas, salvo autorização), temas/vagas, confirmação de participação.
- **Visualizador:** somente o dashboard.

## Rotina de análise
1. **Pendentes de análise** → abra a inscrição.
2. Atribua um **Responsável** (os temas passam para "Em análise").
3. Leia cada justificativa e decida **por tema**: *Aprovar*, *Lista de espera*, *Não selecionar*, *Cancelar aprovação* ou *Voltar para pendente*. Não selecionar, cancelar ou mudar uma decisão já tomada pede **justificativa interna** (não vai para a participante).
4. O **status geral** é calculado sozinho (ex.: um aprovado e outro em espera = *Parcialmente aprovada*).
5. Se aparecer "Vagas esgotadas", aumente a capacidade em **Temas e vagas** ou use a lista de espera.

## Alertas na inscrição
- **Possível duplicada:** mesmo telefone em outra inscrição. Nada é apagado. Compare e use *Não é duplicada* se for o caso.
- **Célula a conferir:** a participante não encontrou a célula. Busque no catálogo e *Vincular*, ou marque como conferida.

## Contato pelo WhatsApp
Na inscrição, em **Contato**, clique na mensagem adequada (o botão verde é a sugerida). Abre o WhatsApp com o texto pronto para revisão — **nada é enviado automaticamente**. Atualize o status (Contatada, Aguardando resposta, Participação confirmada, Desistiu). Edite os textos em **Configurações**.

## Temas e vagas
Crie, edite, ative/desative, defina vagas (ou ilimitadas), período e ordem. Temas com inscrições não podem ser excluídos — desative.

## Células
Mostra última sincronização, quantidade, falhas e permite **Sincronizar agora**. Se a planilha falhar, o formulário continua com o último catálogo.

## Relatórios
Escolha o relatório → *Visualizar*, *CSV*, *Excel* ou *PDF (imprimir → salvar como PDF)*. Por padrão sem justificativas. A opção de incluir justificativas só aparece para quem tem autorização e fica registrada no histórico.

## Configurações
Abrir/fechar formulário e período; textos; imagem e cores; termo de privacidade (**ao mudar o texto, mude a versão**); controlador e canal de contato; retenção; menores; mensagens de WhatsApp; frequência de sincronização.

## Pedidos das participantes (LGPD)
Pedido de acesso/correção: localize pelo nome/telefone/protocolo. Pedido de exclusão: **Anonimizar** (mantém só estatística) ou **Excluir definitivamente** (somente administrador). Tudo fica no histórico.

## Antes de abrir o formulário ao público
- [ ] Controlador, canal de contato e base legal validados juridicamente
- [ ] Texto do termo revisado e versão definida (ex.: `1.0`)
- [ ] Usuários e perfis revisados
- [ ] Processo de atendimento às participantes definido (quem responde pedidos LGPD e em quanto tempo)
- [ ] Turnstile e Access configurados (Configurações → Ambiente mostra ✓)
- [ ] Planilha Célula IN sincronizada
