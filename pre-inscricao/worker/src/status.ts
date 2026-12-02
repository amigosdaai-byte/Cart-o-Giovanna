export const THEME_STATUSES = ['pendente', 'em_analise', 'aprovado', 'lista_espera', 'nao_selecionado', 'cancelado'] as const;
export type ThemeStatus = (typeof THEME_STATUSES)[number];
export type RegStatus = 'pendente_analise' | 'em_analise' | 'aprovada' | 'parcialmente_aprovada' | 'lista_espera' | 'nao_selecionada' | 'cancelada';

/** Calcula o status geral da inscrição a partir dos status individuais dos temas. */
export function computeOverallStatus(statuses: ThemeStatus[]): RegStatus {
  if (statuses.length === 0) return 'pendente_analise';
  const live = statuses.filter((s) => s !== 'cancelado');
  if (live.length === 0) return 'cancelada';
  const approved = live.filter((s) => s === 'aprovado').length;
  if (approved === live.length) return 'aprovada';
  if (approved > 0) return 'parcialmente_aprovada';
  if (live.every((s) => s === 'pendente')) return 'pendente_analise';
  if (live.some((s) => s === 'pendente' || s === 'em_analise')) return 'em_analise';
  if (live.some((s) => s === 'lista_espera')) return 'lista_espera';
  return 'nao_selecionada';
}

/** Transições que exigem justificativa interna. */
export function requiresReason(from: ThemeStatus, to: ThemeStatus) {
  if (to === 'nao_selecionado' || to === 'cancelado') return true;
  // alteração de uma decisão anterior
  return ['aprovado', 'lista_espera', 'nao_selecionado', 'cancelado'].includes(from) && from !== to;
}
