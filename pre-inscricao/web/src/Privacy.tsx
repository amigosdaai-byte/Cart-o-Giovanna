import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api';

export default function Privacy() {
  const [s, setS] = useState<any>(null);
  useEffect(() => { api('/api/public/config').then((c) => setS(c.settings)); }, []);
  if (!s) return <div className="page"><p className="muted" style={{ marginTop: 60, textAlign: 'center' }}>Carregando…</p></div>;
  return (
    <main className="page" style={{ paddingTop: 24 }}>
      <Link to="/">← Voltar ao formulário</Link>
      <article className="card">
        <h1>Política de Privacidade</h1>
        <p className="hint">Formulário: {s.form_title} · Versão do termo: {s.consent_version}</p>
        <h2>1. Responsável pelo tratamento (controlador)</h2>
        <p>{s.controller_name}{s.controller_document ? ` — ${s.controller_document}` : ''}</p>
        <h2>2. Canal de contato e encarregado</h2>
        <p>Para dúvidas, pedidos de acesso, correção ou exclusão dos seus dados: {s.dpo_contact}</p>
        <h2>3. Dados coletados</h2>
        <ul>
          <li>Nome completo, telefone/WhatsApp e idade;</li>
          <li>Participação em célula e identificação da célula;</li>
          <li>Indicação opcional de ser mãe atípica (sem informações sobre filhos ou diagnósticos);</li>
          <li>Temas escolhidos e o motivo informado para cada um — que podem revelar convicção religiosa e aspectos de saúde emocional, considerados <strong>dados pessoais sensíveis</strong> (art. 5º, II, da LGPD);</li>
          <li>Registro do aceite deste termo (data, horário e versão).</li>
        </ul>
        <p>Não coletamos CPF, endereço, diagnósticos médicos ou dados de terceiros.</p>
        <h2>4. Finalidades</h2>
        <p>Os dados são utilizados exclusivamente para analisar sua pré-inscrição, organizar as ministrações e o acolhimento e entrar em contato sobre sua participação. Não utilizamos inteligência artificial para analisar ou classificar suas respostas e não as enviamos a serviços de IA.</p>
        <h2>5. Bases legais</h2>
        <p>Consentimento específico e destacado do titular para os dados sensíveis (art. 11, I, LGPD) e para os demais dados (art. 7º, I). Organizações religiosas sem fins lucrativos podem ainda se valer do art. 11, II, “d”, e do art. 7º, IX, conforme avaliação jurídica da organização. <em>[Validar com a assessoria jurídica antes da publicação.]</em></p>
        <h2>6. Acesso e compartilhamento</h2>
        <p>As informações são acessadas somente pela equipe autorizada, com permissões por função. Os motivos informados ficam criptografados no banco de dados. Os dados não são vendidos nem compartilhados com terceiros, exceto com provedores de infraestrutura tecnológica (Cloudflare, para hospedagem e banco de dados) estritamente para operação do sistema, ou quando exigido por lei.</p>
        <h2>7. Prazo de retenção</h2>
        <p>Os dados pessoais são mantidos por até {s.retention_days} dias após a inscrição e, depois disso, anonimizados — restando apenas números estatísticos sem identificação.</p>
        <h2>8. Seus direitos</h2>
        <p>Você pode solicitar confirmação do tratamento, acesso, correção, anonimização ou eliminação dos dados, informações sobre compartilhamento e revogação do consentimento (art. 18, LGPD), pelo canal indicado acima. A revogação não afeta tratamentos já realizados.</p>
        <h2>9. Menores de idade</h2>
        <p>{s.minors_enabled ? 'Inscrições de menores exigem consentimento específico de um dos pais ou responsável legal (art. 14, LGPD).' : `No momento, as pré-inscrições são aceitas somente para pessoas com ${s.minimum_age} anos ou mais.`}</p>
        <h2>10. Segurança</h2>
        <p>Utilizamos conexão criptografada (HTTPS), autenticação para a equipe, controle de acesso por função, registro de auditoria, criptografia dos relatos e proteção contra envios automatizados.</p>
        {s.privacy_policy_extra && <><h2>11. Informações adicionais</h2><p style={{ whiteSpace: 'pre-line' }}>{s.privacy_policy_extra}</p></>}
        <h2>Texto do termo aceito no formulário</h2>
        <div className="privacy-box" style={{ maxHeight: 'none' }}>{s.consent_text}</div>
      </article>
    </main>
  );
}
