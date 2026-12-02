import { describe, expect, test } from 'vitest';
import { montarHtmlEmail, tituloDoTipo } from '../../src/domain/email';
import {
  aplicarModelo,
  assuntoDoEmail,
  enderecoDoRemetente,
  gmailIdDaPendente,
  modelosDe,
  modelosDoModo,
  modelosPadrao,
  numeroProvisorio,
  validarModelo,
} from '../../src/domain/modeloEmail';

describe('cabeçalho pelo tipo de saída', () => {
  test('MSG ELETRÔNICA vira MENSAGEM ELETRÔNICA; os outros tipos ficam como estão', () => {
    expect(tituloDoTipo('MSG ELETRÔNICA')).toBe('MENSAGEM ELETRÔNICA');
    expect(tituloDoTipo('OFÍCIO')).toBe('OFÍCIO');
    expect(tituloDoTipo('')).toBe('MENSAGEM ELETRÔNICA');
  });

  test('assunto: tipo, nº e a demanda numa linha só', () => {
    expect(assuntoDoEmail('OFÍCIO', '8BPMM-2219/03/26', ' Policiamento\n do  evento ')).toBe('OFÍCIO Nº 8BPMM-2219/03/26 - Policiamento do evento');
    expect(assuntoDoEmail('MSG ELETRÔNICA', '8BPMM-2219/03/26', 'X')).toBe('MENSAGEM ELETRÔNICA Nº 8BPMM-2219/03/26 - X');
  });

  test('nº provisório da prévia usa o ano da entrada', () => {
    expect(numeroProvisorio('2026-03-10')).toBe('8BPMM-____/03/26');
  });

  test('HTML: o título troca "MENSAGEM ELETRÔNICA" e, sem título, nada muda (EAP)', () => {
    const base = { data: '2026-03-10', numeroMensagem: '8BPMM-2219/03/26', ao: 'Ao Sr. Cmt', assunto: 'Teste', corpo: 'Texto' };
    const img = { chefe: '', transmissor: '' };
    expect(montarHtmlEmail({ ...base, titulo: 'OFÍCIO' }, img)).toContain('OFÍCIO Nº 8BPMM-2219/03/26');
    expect(montarHtmlEmail({ ...base, titulo: 'OFÍCIO' }, img)).not.toContain('MENSAGEM ELETRÔNICA Nº');
    expect(montarHtmlEmail(base, img)).toContain('MENSAGEM ELETRÔNICA Nº 8BPMM-2219/03/26');
    expect(montarHtmlEmail(base, img)).not.toContain('Mensagem original');
  });

  test('HTML: responder/encaminhar cita o original (escapado) depois das assinaturas', () => {
    const html = montarHtmlEmail(
      { data: '2026-03-10', numeroMensagem: 'N', ao: 'Ao', assunto: 'A', corpo: 'C', original: { remetente: 'Cpa <cpa@pm.sp.gov.br>', assunto: 'Pedido', texto: 'linha 1\nlinha <2>' } },
      { chefe: 'cid:a', transmissor: 'cid:b' },
    );
    expect(html).toContain('Mensagem original');
    expect(html).toContain('Cpa &lt;cpa@pm.sp.gov.br&gt;');
    expect(html).toContain('linha 1<br>linha &lt;2&gt;');
    expect(html.indexOf('Mensagem original')).toBeGreaterThan(html.indexOf('Transmitido por'));
  });
});

describe('modelos', () => {
  test('sem nada salvo valem os padrões (um de cada modo)', () => {
    expect(modelosDe(undefined)).toEqual(modelosPadrao());
    for (const modo of ['responder', 'encaminhar', 'novo'] as const) expect(modelosDoModo(modelosPadrao(), modo)).toHaveLength(1);
  });

  test('salvo: usa o salvo (mesmo vazio) e ignora item quebrado', () => {
    expect(modelosDe({ itens: [] })).toEqual([]);
    const bom = { id: 'a', nome: 'A', modo: 'novo', ao: '', corpo: 'x' };
    expect(modelosDe({ itens: [bom, { id: 'b', nome: 'B', modo: 'outro', ao: '', corpo: 'x' }, null] })).toEqual([bom]);
  });

  test('variáveis viram os dados da demanda', () => {
    const t = 'Ref. {demanda} ({tipo} {numero}), origem {origem}. {DEMANDA}';
    expect(aplicarModelo(t, { demanda: 'Evento X', numero: '8BPMM-1/03/26', tipo: 'MSG ELETRÔNICA', origem: 'SEI 123' })).toBe(
      'Ref. Evento X (MENSAGEM ELETRÔNICA 8BPMM-1/03/26), origem SEI 123. Evento X',
    );
  });

  test('validação: nome e texto obrigatórios; nome sem repetir', () => {
    expect(validarModelo({ nome: 'A', corpo: 'x' })).toEqual({});
    expect(validarModelo({ nome: ' ', corpo: '' })).toEqual({ nome: expect.any(String), corpo: expect.any(String) });
    expect(validarModelo({ nome: 'resposta padrão', corpo: 'x' }, modelosPadrao())).toHaveProperty('nome');
  });
});

describe('e-mail que chegou', () => {
  test('id do Gmail sai da pendente de e-mail', () => {
    expect(gmailIdDaPendente({ id: 'email_18f00abc', tipo: 'email' })).toBe('18f00abc');
    expect(gmailIdDaPendente({ id: 'sei_1', tipo: 'sei' })).toBe('');
    expect(gmailIdDaPendente(null)).toBe('');
  });

  test('Para da resposta: o endereço de quem mandou o original', () => {
    expect(enderecoDoRemetente('CPA M-11 <CPAM11@policiamilitar.sp.gov.br>')).toBe('cpam11@policiamilitar.sp.gov.br');
    expect(enderecoDoRemetente('cpam11@policiamilitar.sp.gov.br')).toBe('cpam11@policiamilitar.sp.gov.br');
    expect(enderecoDoRemetente('Fulano de Tal')).toBe('');
    expect(enderecoDoRemetente(undefined)).toBe('');
  });
});
