import type { Env } from './types';
import { nowIso } from './util';

export const DEFAULT_SETTINGS = {
  form_title: 'Pré-inscrição para Ministrações',
  intro_text:
    'Este formulário tem como objetivo conhecer você e identificar as áreas em que deseja receber ministração.\n\n' +
    'O preenchimento deste formulário não garante sua participação. As inscrições serão analisadas pela equipe responsável, que entrará em contato posteriormente com as participantes selecionadas.\n\n' +
    'Todas as informações serão tratadas com cuidado e confidencialidade.',
  logo_url: '/capa.jpg',
  theme_colors: { primary: '#8a4f7d', accent: '#e8a0b4', background: '#fbf7fa' },
  confirmation_title: 'Pré-inscrição recebida!',
  confirmation_text:
    'Sua pré-inscrição foi registrada com sucesso.\n\nNossa equipe analisará as informações e entrará em contato caso você seja selecionada para participar das ministrações.\n\nAgradecemos pela confiança!',
  form_open: false, // começa FECHADO: só abrir após validar termo, controlador e permissões
  registration_opens_at: null as string | null,
  registration_closes_at: null as string | null,
  justification_max_chars: 2000,
  minors_enabled: false,
  minimum_age: 18,
  minors_blocked_message:
    'No momento, as pré-inscrições estão disponíveis somente para maiores de 18 anos. Em caso de dúvidas, procure a liderança da sua célula.',
  consent_version: '1.0-rascunho',
  consent_text:
    'Termo de ciência e autorização para tratamento de dados pessoais\n\n' +
    'Declaro que estou ciente de que as informações fornecidas neste formulário serão utilizadas exclusivamente para análise da minha pré-inscrição, organização das ministrações e contato relacionado à minha participação.\n\n' +
    'Compreendo que minhas respostas poderão conter informações pessoais e sensíveis, que deverão ser tratadas de forma confidencial e acessadas somente pela equipe autorizada.\n\n' +
    'Estou ciente de que posso solicitar informações sobre o tratamento dos meus dados, sua correção ou exclusão, observadas as disposições legais aplicáveis.',
  consent_checkbox_label:
    'Li o aviso de privacidade e autorizo o tratamento dos dados pessoais e sensíveis fornecidos para as finalidades informadas.',
  controller_name: '[A DEFINIR — nome da organização responsável]',
  controller_document: '',
  dpo_contact: '[A DEFINIR — e-mail ou WhatsApp do encarregado/canal de privacidade]',
  privacy_policy_extra: '',
  retention_days: 365,
  cells_sync_interval_hours: 6,
  celula_in_range: '',
  whatsapp_templates: {
    aprovada: 'Olá, {nome}! Tudo bem?\n\nSua pré-inscrição foi analisada pela nossa equipe e você foi selecionada para participar da ministração referente ao tema {tema}.\n\nEm breve, compartilharemos as próximas orientações.',
    parcialmente_aprovada: 'Olá, {nome}! Tudo bem?\n\nSua pré-inscrição foi analisada pela nossa equipe e você foi selecionada para participar da ministração referente ao(s) tema(s) {tema}.\n\nEm breve, compartilharemos as próximas orientações.',
    lista_espera: 'Olá, {nome}! Tudo bem?\n\nSua pré-inscrição foi analisada e, no momento, você está na lista de espera para o(s) tema(s) {tema}. Caso surja uma vaga, entraremos em contato.',
    informacoes: 'Olá, {nome}! Tudo bem?\n\nEstamos analisando sua pré-inscrição e gostaríamos de confirmar algumas informações. Podemos conversar?',
    nao_selecionada: 'Olá, {nome}! Tudo bem?\n\nAgradecemos muito pela sua pré-inscrição. Neste momento, não será possível incluir sua participação nas ministrações. Continuamos à disposição e oramos por você.',
  } as Record<string, string>,
};

export type Settings = typeof DEFAULT_SETTINGS;
export const PUBLIC_SETTING_KEYS = [
  'form_title', 'intro_text', 'logo_url', 'theme_colors', 'confirmation_title', 'confirmation_text',
  'justification_max_chars', 'minors_enabled', 'minimum_age', 'minors_blocked_message', 'consent_version',
  'consent_text', 'consent_checkbox_label', 'controller_name', 'controller_document', 'dpo_contact',
  'privacy_policy_extra', 'retention_days',
] as const;

export async function getSettings(env: Env): Promise<Settings> {
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const s: any = structuredClone(DEFAULT_SETTINGS);
  for (const r of results) {
    if (r.key in s) {
      try { s[r.key] = JSON.parse(r.value); } catch { /* ignora valor corrompido */ }
    }
  }
  return s;
}

export async function saveSettings(env: Env, patch: Record<string, unknown>, by: string) {
  const ts = nowIso();
  const stmts = Object.entries(patch).map(([k, v]) =>
    env.DB.prepare('INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at, updated_by=excluded.updated_by')
      .bind(k, JSON.stringify(v), ts, by));
  if (stmts.length) await env.DB.batch(stmts);
}

/** Formulário aberto agora? Considera a chave manual e o período configurado. */
export function isFormOpen(s: Settings, now = new Date()) {
  if (!s.form_open) return false;
  if (s.registration_opens_at && now < new Date(s.registration_opens_at)) return false;
  if (s.registration_closes_at && now > new Date(s.registration_closes_at)) return false;
  return true;
}
