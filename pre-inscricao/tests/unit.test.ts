import { describe, expect, it } from 'vitest';
import { computeOverallStatus, requiresReason } from '../worker/src/status';
import { parseCells, detectColumns } from '../worker/src/sheets';
import { normalizePhone } from '../worker/src/util';
import { validateSubmission } from '../worker/src/public';

describe('status geral', () => {
  it('aprovação integral, parcial, espera, não selecionada', () => {
    expect(computeOverallStatus(['aprovado', 'aprovado'])).toBe('aprovada');
    expect(computeOverallStatus(['aprovado', 'lista_espera', 'nao_selecionado'])).toBe('parcialmente_aprovada');
    expect(computeOverallStatus(['lista_espera', 'nao_selecionado'])).toBe('lista_espera');
    expect(computeOverallStatus(['nao_selecionado'])).toBe('nao_selecionada');
    expect(computeOverallStatus(['pendente', 'pendente'])).toBe('pendente_analise');
    expect(computeOverallStatus(['pendente', 'nao_selecionado'])).toBe('em_analise');
    expect(computeOverallStatus(['aprovado', 'cancelado'])).toBe('aprovada');
    expect(computeOverallStatus(['cancelado'])).toBe('cancelada');
  });
  it('exige justificativa para não seleção, cancelamento e alteração', () => {
    expect(requiresReason('pendente', 'aprovado')).toBe(false);
    expect(requiresReason('pendente', 'nao_selecionado')).toBe(true);
    expect(requiresReason('aprovado', 'cancelado')).toBe(true);
    expect(requiresReason('lista_espera', 'aprovado')).toBe(true);
  });
});

describe('telefone', () => {
  it('normaliza formatos brasileiros', () => {
    expect(normalizePhone('(11) 98765-4321')).toBe('5511987654321');
    expect(normalizePhone('+55 11 98765 4321')).toBe('5511987654321');
    expect(normalizePhone('011987654321')).toBe('5511987654321');
    expect(normalizePhone('(31) 3333-4444')).toBe('553133334444');
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('(11) 88765-4321')).toBeNull();
  });
});

describe('planilha Célula IN (parser)', () => {
  const rows = [
    ['Planilha de células'],
    ['ID', 'Nome da Célula', 'Líder', 'Telefone do Líder', 'Endereço', 'Status'],
    ['1', 'Célula Ágape', 'Fulana Exemplo', '11999990000', 'Rua X', 'Ativa'],
    ['1', 'Célula Ágape', 'Fulana Exemplo', '11999990000', 'Rua X', 'Ativa'],
    ['2', 'Célula Shalom', 'Beltrana Exemplo', '11999990001', 'Rua Y', 'Inativa'],
    ['', '', '', '', '', ''],
    ['3', 'Célula Graça', '', '', '', ''],
  ];
  it('detecta colunas, elimina duplicidades e descarta dados pessoais', () => {
    const m = detectColumns(rows)!;
    expect(m.headerRow).toBe(1);
    const { cells } = parseCells(rows);
    expect(cells).toHaveLength(3);
    expect(cells.find((c) => c.name === 'Célula Shalom')!.active).toBe(false);
    expect(JSON.stringify(cells)).not.toContain('11999990000');
    expect(JSON.stringify(cells)).not.toContain('Rua X');
  });
  it('falha com cabeçalho irreconhecível', () => {
    expect(() => parseCells([['a', 'b'], ['1', '2']])).toThrow();
  });
});

describe('validação do envio', () => {
  const opts = { maxChars: 2000, minAge: 18, minorsEnabled: false, themeIds: new Set(['a', 'b']) };
  const base = { idempotencyKey: 'abcdefabcdefabcdef12', fullName: 'Maria Teste', phone: '11987654321', age: 30, inCell: false, themes: [{ themeId: 'a', justification: 'x' }], consentAccepted: true, consentVersion: '1' };
  it('aceita envio válido com resposta curta', () => expect(validateSubmission(base as any, opts).errors).toEqual({}));
  it('bloqueia tema sem justificativa', () => expect(validateSubmission({ ...base, themes: [{ themeId: 'a', justification: '  ' }] } as any, opts).errors.theme_a).toBeTruthy());
  it('bloqueia sem tema', () => expect(validateSubmission({ ...base, themes: [] } as any, opts).errors.themes).toBeTruthy());
  it('bloqueia sem aceite', () => expect(validateSubmission({ ...base, consentAccepted: false } as any, opts).errors.consent).toBeTruthy());
  it('bloqueia menor', () => expect(validateSubmission({ ...base, age: 15 } as any, opts).errors.age).toBe('MINOR_BLOCKED'));
  it('bloqueia justificativa acima do limite', () => expect(validateSubmission({ ...base, themes: [{ themeId: 'a', justification: 'x'.repeat(2001) }] } as any, opts).errors.theme_a).toBeTruthy());
  it('exige célula quando participa', () => expect(validateSubmission({ ...base, inCell: true } as any, opts).errors.cell).toBeTruthy());
});
