import { describe, expect, it } from 'vitest';
import { adm, pub, payload, ADMIN, ANALISE, ORG, VIEW, BASE } from './helpers';

async function create(over: Record<string, any> = {}) {
  const r = await pub('/api/public/registrations', payload(over));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const list = await adm(ADMIN, '/api/admin/registrations?q=' + r.body.protocol);
  return { protocol: r.body.protocol as string, id: list.body.items[0].id as string };
}
async function detail(id: string, who = ADMIN) { return (await adm(who, '/api/admin/registrations/' + id)).body; }
async function setStatus(id: string, rtId: string, status: string, reason?: string, who = ADMIN) {
  return adm(who, `/api/admin/registrations/${id}/themes/${rtId}/status`, 'POST', { status, reason });
}

describe('formulário público', () => {
  it('configuração pública não expõe segredos', async () => {
    const r = await pub('/api/public/config');
    expect(r.status).toBe(200);
    expect(r.body.formOpen).toBe(true);
    expect(r.body.themes.map((t: any) => t.name)).toEqual(['Luto', 'Rejeição', 'Perdão', 'Gerar']);
    expect(JSON.stringify(r.body)).not.toMatch(/whatsapp_templates|DATA_ENCRYPTION|celula_in_range/);
  });

  it('3. busca células por nome e por líder, só ativas, sem dados pessoais', async () => {
    const byName = await pub('/api/public/cells?q=esperan');
    expect(byName.body.cells).toHaveLength(1);
    expect(Object.keys(byName.body.cells[0]).sort()).toEqual(['id', 'leader', 'name']);
    const byLeader = await pub('/api/public/cells?q=exemplo dois');
    expect(byLeader.body.cells[0].name).toBe('Célula Vida Nova');
    const inactive = await pub('/api/public/cells?q=encerrada');
    expect(inactive.body.cells).toHaveLength(0);
  });

  it('1. inscrição de participante em célula (armazena id e nome da célula)', async () => {
    const { id } = await create({ inCell: true, cellId: 'cell_teste_1' });
    const d = await detail(id);
    expect(d.inCell).toBe(true);
    expect(d.cellName).toBe('Célula Esperança');
    expect(d.cellExternalId).toBe('C001');
    expect(d.status).toBe('pendente_analise');
  });

  it('2. inscrição de participante sem célula', async () => {
    const { id } = await create({ inCell: false, cellId: 'cell_teste_1' });
    const d = await detail(id);
    expect(d.inCell).toBe(false);
    expect(d.cellName).toBeNull();
  });

  it('4. célula não encontrada vai para conferência', async () => {
    const { id } = await create({ inCell: true, cellNotFound: true, cellManualText: 'Célula do bairro, líder Fictícia' });
    const d = await detail(id);
    expect(d.needsCellReview).toBe(true);
    expect(d.cellManualText).toContain('bairro');
    expect((await adm(ADMIN, '/api/admin/registrations?needsCellReview=1')).body.items.some((x: any) => x.id === id)).toBe(true);
  });

  it('célula inativa ou inexistente é recusada', async () => {
    const r = await pub('/api/public/registrations', payload({ inCell: true, cellId: 'cell_teste_3' }));
    expect(r.status).toBe(422);
  });

  it('5/6. um tema e vários temas, cada um com justificativa própria', async () => {
    const { id } = await create({ themes: [
      { themeId: 'th_luto', justification: 'Motivo A' }, { themeId: 'th_perdao', justification: 'Motivo B' }, { themeId: 'th_gerar', justification: 'Motivo C' }] });
    const d = await detail(id);
    expect(d.themes.map((t: any) => [t.name, t.justification])).toEqual([['Luto', 'Motivo A'], ['Perdão', 'Motivo B'], ['Gerar', 'Motivo C']]);
  });

  it('7. bloqueia envio com tema sem justificativa', async () => {
    const r = await pub('/api/public/registrations', payload({ themes: [{ themeId: 'th_luto', justification: 'ok' }, { themeId: 'th_gerar', justification: '' }] }));
    expect(r.status).toBe(422);
    expect(r.body.fields.theme_th_gerar).toBeTruthy();
  });

  it('bloqueia sem tema e com tema inexistente', async () => {
    expect((await pub('/api/public/registrations', payload({ themes: [] }))).status).toBe(422);
    expect((await pub('/api/public/registrations', payload({ themes: [{ themeId: 'x', justification: 'a' }] }))).status).toBe(422);
  });

  it('8. bloqueia envio sem aceite da LGPD', async () => {
    const r = await pub('/api/public/registrations', payload({ consentAccepted: false }));
    expect(r.status).toBe(422);
    expect(r.body.fields.consent).toBeTruthy();
  });

  it('registra o consentimento com versão e data', async () => {
    const { id } = await create();
    const d = await detail(id);
    expect(d.consent.term_version).toBe('1.0-rascunho');
    expect(d.consent.accepted_at).toMatch(/Z$/);
  });

  it('9. mãe atípica', async () => {
    const { id } = await create({ atypicalMother: true });
    expect((await detail(id)).atypicalMother).toBe(true);
    expect((await adm(ADMIN, '/api/admin/registrations?atypical=1')).body.items.some((x: any) => x.id === id)).toBe(true);
  });

  it('10. identifica possíveis duplicadas pelo telefone sem excluir', async () => {
    const p1 = payload(); const p2 = payload({ phone: p1.phone.replace(/\D/g, '') });
    const a = await pub('/api/public/registrations', p1);
    const b = await pub('/api/public/registrations', p2);
    expect(a.status).toBe(201); expect(b.status).toBe(201);
    const list = (await adm(ADMIN, '/api/admin/registrations?duplicate=1')).body.items.map((x: any) => x.protocol);
    expect(list).toContain(a.body.protocol);
    expect(list).toContain(b.body.protocol);
  });

  it('envio repetido (mesma chave) devolve o mesmo protocolo', async () => {
    const p = payload();
    const [a, b] = await Promise.all([pub('/api/public/registrations', p), pub('/api/public/registrations', p)]);
    expect(a.body.protocol).toBe(b.body.protocol);
    const list = await adm(ADMIN, '/api/admin/registrations?q=' + a.body.protocol);
    expect(list.body.total).toBe(1);
  });

  it('honeypot preenchido é recusado', async () => {
    expect((await pub('/api/public/registrations', payload({ website: 'spam' }))).status).toBe(400);
  });

  it('rate limit de envios por IP', async () => {
    const ip = '10.200.0.1';
    const codes: number[] = [];
    for (let i = 0; i < 10; i++) codes.push((await pub('/api/public/registrations', payload(), ip)).status);
    expect(codes).toContain(429);
  });

  it('23. bloqueia menores enquanto não regulamentado', async () => {
    const r = await pub('/api/public/registrations', payload({ age: 16 }));
    expect(r.status).toBe(422);
    expect(r.body.code).toBe('MINOR_BLOCKED');
    const s = await adm(ADMIN, '/api/admin/settings', 'PUT', { minors_enabled: true });
    expect(s.status).toBe(422); // exige confirmação explícita do procedimento
  });

  it('21. justificativa fica criptografada e persiste', async () => {
    const { id } = await create({ themes: [{ themeId: 'th_rejeicao', justification: 'Texto confidencial de teste' }] });
    expect((await detail(id)).themes[0].justification).toBe('Texto confidencial de teste');
  });
});

describe('análise e aprovação', () => {
  it('11. aprovação integral', async () => {
    const { id } = await create({ themes: [{ themeId: 'th_luto', justification: 'a' }, { themeId: 'th_perdao', justification: 'b' }] });
    const r = await adm(ADMIN, `/api/admin/registrations/${id}/approve-all`, 'POST', {});
    expect(r.body.approved).toBe(2);
    expect((await detail(id)).status).toBe('aprovada');
  });

  it('12/13. aprovação parcial e lista de espera; justificativa obrigatória para não seleção', async () => {
    const { id } = await create({ themes: [{ themeId: 'th_luto', justification: 'a' }, { themeId: 'th_perdao', justification: 'b' }, { themeId: 'th_rejeicao', justification: 'c' }] });
    const d = await detail(id);
    const [luto, rej, perdao] = d.themes; // ordem: Luto, Rejeição, Perdão
    expect((await setStatus(id, luto.id, 'aprovado')).status).toBe(200);
    expect((await setStatus(id, perdao.id, 'lista_espera')).status).toBe(200);
    expect((await setStatus(id, rej.id, 'nao_selecionado')).status).toBe(422);
    expect((await setStatus(id, rej.id, 'nao_selecionado', 'Critério interno')).status).toBe(200);
    const d2 = await detail(id);
    expect(d2.status).toBe('parcialmente_aprovada');
    expect(d2.history.length).toBe(3);
    expect(d2.history.find((h: any) => h.to === 'nao_selecionado').reason).toBe('Critério interno');
  });

  it('15. alteração de decisão exige justificativa e fica no histórico', async () => {
    const { id } = await create();
    const rt = (await detail(id)).themes[0];
    await setStatus(id, rt.id, 'aprovado');
    expect((await setStatus(id, rt.id, 'lista_espera')).status).toBe(422);
    expect((await setStatus(id, rt.id, 'lista_espera', 'Reavaliação')).status).toBe(200);
    expect((await setStatus(id, rt.id, 'cancelado', 'Desistência')).status).toBe(200);
    const d = await detail(id);
    expect(d.themes[0].status).toBe('cancelado');
    expect(d.history.length).toBe(3);
    const audit = await adm(ADMIN, '/api/admin/audit?entityId=' + id);
    expect(audit.body.items.filter((a: any) => a.action === 'theme.status_changed').length).toBe(3);
    expect(JSON.stringify(audit.body.items)).not.toContain('Reavaliação'); // motivo não vai para o log técnico
  });

  it('14. controle simultâneo de vagas não ultrapassa a capacidade', async () => {
    const t = await adm(ADMIN, '/api/admin/themes', 'POST', { name: 'Tema Vagas Teste', capacity: 2 });
    expect(t.status).toBe(201);
    const regs = [];
    for (let i = 0; i < 6; i++) regs.push(await create({ themes: [{ themeId: t.body.id, justification: 'x' }] }));
    const rts = await Promise.all(regs.map(async (r) => ({ id: r.id, rt: (await detail(r.id)).themes[0].id })));
    const results = await Promise.all(rts.map((x, i) => setStatus(x.id, x.rt, 'aprovado', undefined, i % 2 ? ADMIN : ANALISE)));
    expect(results.filter((r) => r.status === 200).length).toBe(2);
    expect(results.filter((r) => r.status === 409).length).toBe(4);
    const th = (await adm(ADMIN, '/api/admin/themes')).body.themes.find((x: any) => x.id === t.body.id);
    expect(th.aprovadas).toBe(2);
    // reduzir capacidade abaixo das aprovadas é bloqueado; aumentar libera
    expect((await adm(ADMIN, '/api/admin/themes/' + t.body.id, 'PUT', { name: 'Tema Vagas Teste', capacity: 1 })).status).toBe(409);
    expect((await adm(ADMIN, '/api/admin/themes/' + t.body.id, 'PUT', { name: 'Tema Vagas Teste', capacity: 3 })).status).toBe(200);
    const pending = rts.find((_, i) => results[i].status === 409)!;
    expect((await setStatus(pending.id, pending.rt, 'aprovado')).status).toBe(200);
    // tema com inscrições não pode ser excluído
    expect((await adm(ADMIN, '/api/admin/themes/' + t.body.id, 'DELETE')).status).toBe(409);
  });

  it('observações, responsável e contato', async () => {
    const { id } = await create();
    expect((await adm(ANALISE, `/api/admin/registrations/${id}/notes`, 'POST', { body: 'Observação de teste' })).status).toBe(200);
    expect((await adm(ANALISE, `/api/admin/registrations/${id}/assign`, 'POST', { userId: 'u_analise' })).status).toBe(200);
    expect((await adm(ORG, `/api/admin/registrations/${id}/contact`, 'POST', { status: 'contatada' })).status).toBe(404); // org não vê não-aprovada
    expect((await adm(ANALISE, `/api/admin/registrations/${id}/contact`, 'POST', { status: 'participacao_confirmada' })).status).toBe(200);
    const d = await detail(id);
    expect(d.notes[0].body).toBe('Observação de teste');
    expect(d.assignedUserId).toBe('u_analise');
    expect(d.status).toBe('em_analise');
    expect(d.contactStatus).toBe('participacao_confirmada');
    expect((await adm(ADMIN, '/api/admin/registrations?assignedUserId=u_analise')).body.items.some((x: any) => x.id === id)).toBe(true);
  });

  it('16. filtros combinados', async () => {
    const { id } = await create({ age: 52, inCell: true, cellId: 'cell_teste_2', atypicalMother: true, themes: [{ themeId: 'th_gerar', justification: 'x' }] });
    const qs = 'ageBand=45–59&inCell=1&cell=Vida&atypical=1&themeId=th_gerar&status=pendente_analise&from=2020-01-01&to=2100-01-01';
    const r = await adm(ADMIN, '/api/admin/registrations?' + qs);
    expect(r.body.items.map((x: any) => x.id)).toContain(id);
    const none = await adm(ADMIN, '/api/admin/registrations?' + qs + '&ageMax=40');
    expect(none.body.items.map((x: any) => x.id)).not.toContain(id);
  });

  it('dashboard diferencia participantes de solicitações', async () => {
    const d = await adm(VIEW, '/api/admin/dashboard');
    expect(d.status).toBe(200);
    const totalReq = d.body.themes.reduce((s: number, t: any) => s + t.solicitacoes, 0);
    expect(totalReq).toBeGreaterThan(d.body.totals.total);
    expect(JSON.stringify(d.body)).not.toContain('Motivo');
  });
});

describe('17. relatórios e exportação', () => {
  it('CSV e Excel sem justificativas por padrão', async () => {
    const csv = await adm(ADMIN, '/api/admin/reports/inscricoes?format=csv');
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toContain('text/csv');
    expect(csv.body).toContain('Protocolo');
    expect(csv.body).not.toContain('Motivo A');
    const xls = await adm(ADMIN, '/api/admin/reports/tema?format=xls');
    expect(xls.body).toContain('<Workbook');
    for (const t of ['status', 'celula', 'faixa_etaria', 'periodo', 'maes_atipicas', 'confirmadas', 'lista_espera', 'aprovadas']) {
      expect((await adm(ADMIN, `/api/admin/reports/${t}`)).status, t).toBe(200);
    }
  });
  it('exportação sensível só para autorizados e auditada', async () => {
    expect((await adm(ANALISE, '/api/admin/reports/inscricoes?format=csv&sensitive=1')).status).toBe(403);
    const ok = await adm(ADMIN, '/api/admin/reports/inscricoes?format=csv&sensitive=1');
    expect(ok.status).toBe(200);
    expect(ok.body).toContain('Justificativas');
    const audit = await adm(ADMIN, '/api/admin/audit?action=export.sensitive');
    expect(audit.body.items.length).toBeGreaterThan(0);
  });
});

describe('18/22. permissões e proteção do administrativo', () => {
  it('sem autenticação: 401; e-mail não cadastrado ou inativo: 403', async () => {
    expect((await adm(null, '/api/admin/registrations')).status).toBe(401);
    expect((await adm('estranho@teste.local', '/api/admin/registrations')).status).toBe(403);
    expect((await adm('inativo@teste.local', '/api/admin/dashboard')).status).toBe(403);
  });
  it('CSRF: sem cabeçalho ou com origem externa é bloqueado', async () => {
    const r = await fetch(BASE + '/api/admin/themes', { method: 'POST', headers: { 'X-Dev-User-Email': ADMIN, 'Content-Type': 'application/json' }, body: '{"name":"x"}' });
    expect(r.status).toBe(403);
    expect((await adm(ADMIN, '/api/admin/themes', 'POST', { name: 'Ataque' }, { Origin: 'https://malicioso.example' })).status).toBe(403);
  });
  it('visualizador: só indicadores', async () => {
    expect((await adm(VIEW, '/api/admin/dashboard')).status).toBe(200);
    expect((await adm(VIEW, '/api/admin/registrations')).status).toBe(403);
    expect((await adm(VIEW, '/api/admin/reports/tema')).status).toBe(403);
  });
  it('organização: só aprovadas e sem justificativas; IDs de outras inscrições dão 404', async () => {
    const a = await create({ themes: [{ themeId: 'th_luto', justification: 'Segredo' }, { themeId: 'th_gerar', justification: 'Outro' }] });
    const b = await create();
    const rt = (await detail(a.id)).themes[0];
    await setStatus(a.id, rt.id, 'aprovado');
    const list = await adm(ORG, '/api/admin/registrations');
    const ids = list.body.items.map((x: any) => x.id);
    expect(ids).toContain(a.id);
    expect(ids).not.toContain(b.id);
    const d = await adm(ORG, '/api/admin/registrations/' + a.id);
    expect(d.body.themes).toHaveLength(1);
    expect(d.body.themes[0].justification).toBeNull();
    expect(d.body.notes).toBeUndefined();
    expect((await adm(ORG, '/api/admin/registrations/' + b.id)).status).toBe(404);
    expect((await setStatus(a.id, rt.id, 'lista_espera', 'x', ORG)).status).toBe(403);
    expect((await adm(ORG, `/api/admin/registrations/${a.id}/contact`, 'POST', { status: 'participacao_confirmada' })).status).toBe(200);
  });
  it('análise não gerencia usuários, configurações nem temas', async () => {
    expect((await adm(ANALISE, '/api/admin/users')).status).toBe(403);
    expect((await adm(ANALISE, '/api/admin/settings', 'PUT', { form_title: 'x' })).status).toBe(403);
    expect((await adm(ANALISE, '/api/admin/themes', 'POST', { name: 'x' })).status).toBe(403);
  });
  it('SQL injection em filtros é inofensivo', async () => {
    const r = await adm(ADMIN, "/api/admin/registrations?q=" + encodeURIComponent("' OR 1=1; DROP TABLE registrations; --"));
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(0);
    expect((await adm(ADMIN, '/api/admin/registrations')).body.total).toBeGreaterThan(0);
  });
  it('cabeçalhos de segurança presentes', async () => {
    const r = await fetch(BASE + '/');
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(r.headers.get('x-frame-options')).toBe('DENY');
  });
});

describe('19. indisponibilidade da planilha', () => {
  it('falha de sincronização mantém o último catálogo e sinaliza no painel', async () => {
    const s = await adm(ADMIN, '/api/admin/cells/sync', 'POST', {});
    expect(s.status).toBe(502); // planilha não configurada no ambiente de teste
    const st = await adm(ADMIN, '/api/admin/cells/status');
    expect(st.body.failing).toBe(true);
    expect(st.body.lastSuccess.cells_found).toBe(2);
    expect((await pub('/api/public/cells?q=esperan')).body.cells).toHaveLength(1);
  });
});

describe('formulário fechado e LGPD', () => {
  it('termo alterado exige nova versão; versão antiga é recusada no envio', async () => {
    expect((await adm(ADMIN, '/api/admin/settings', 'PUT', { consent_text: 'Novo texto' })).status).toBe(422);
    expect((await adm(ADMIN, '/api/admin/settings', 'PUT', { consent_text: 'Novo texto', consent_version: '1.1' })).status).toBe(200);
    expect((await pub('/api/public/registrations', payload())).status).toBe(409);
    expect((await pub('/api/public/registrations', payload({ consentVersion: '1.1' }))).status).toBe(201);
  });
  it('anonimização remove dados pessoais', async () => {
    const { id } = await create({ consentVersion: '1.1' });
    expect((await adm(ANALISE, `/api/admin/registrations/${id}/anonymize`, 'POST', { reason: 'x' })).status).toBe(403);
    expect((await adm(ADMIN, `/api/admin/registrations/${id}/anonymize`, 'POST', { reason: 'pedido da titular' })).status).toBe(200);
    const d = await detail(id);
    expect(d.fullName).toBe('Anonimizada');
    expect(d.themes[0].justification).toBeNull();
  });
  it('formulário fechado recusa envios', async () => {
    await adm(ADMIN, '/api/admin/settings', 'PUT', { form_open: false });
    expect((await pub('/api/public/config')).body.formOpen).toBe(false);
    expect((await pub('/api/public/registrations', payload({ consentVersion: '1.1' }))).status).toBe(403);
    await adm(ADMIN, '/api/admin/settings', 'PUT', { form_open: true });
  });
});
