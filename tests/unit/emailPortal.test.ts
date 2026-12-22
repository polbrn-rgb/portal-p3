import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';

// Motor de envio (apps-script/EmailPortal.gs) como está, com o Gmail e o banco trocados por versões de teste.
type Pedido = Record<string, unknown>;
type Ctx = Record<string, unknown> & { processarEmails_: () => void };

const IMAGEM = 'data:image/png;base64,AAAA';

type Arquivo = { tipo?: string; partes: number };

function montar(
  fila: { id: string; dados: Pedido }[],
  opcoes: { original?: { anexos: string[] } | null; arquivos?: Record<string, Arquivo>; thread?: null } = {},
) {
  const gravacoes: { caminho: string; campos: Record<string, unknown> }[] = [];
  const enviados: { para: string; assunto: string; opcoes: { attachments: { nome: string; tipo: string }[]; cc: string; name: string } }[] = [];
  const buscados: string[] = [];
  const blob = (nome: string, tipo = '') => ({ nome, tipo, setName: () => blob(nome, tipo), copyBlob: () => blob(nome, tipo) });
  const apagados: string[] = [];
  const ctx = {
    console: { error: () => undefined },
    consultar_: (_c: string, _campo: string, status: string) => fila.filter((e) => e.dados.status === status),
    gravarCampos_: (caminho: string, campos: Record<string, unknown>) => gravacoes.push({ caminho, campos }),
    PropertiesService: { getScriptProperties: () => ({ setProperty: () => undefined, deleteProperty: () => undefined }) },
    CONFIG_P3: { NOME_PORTAL: 'P/3 - 8º BPM/M' },
    obterDoc_: (caminho: string) => {
      const [, id, sub] = caminho.split('/');
      const a = opcoes.arquivos?.[id];
      if (!a) return null;
      return sub === 'partes' ? { dados: 'AAAA' } : a;
    },
    firestore_: (metodo: string, caminho: string) => metodo === 'delete' && apagados.push(caminho),
    caminhoDocs_: () => 'docs',
    Utilities: { base64Decode: () => [], newBlob: (_b: unknown, tipo: string, nome: string) => blob(nome, tipo) },
    GmailApp: {
      createDraft: (para: string, assunto: string, _texto: string, o: (typeof enviados)[number]['opcoes']) => ({
        send: () => {
          enviados.push({ para, assunto, opcoes: o });
          return { getThread: () => ({ getId: () => (opcoes.thread === null ? (() => { throw new Error('sem conversa'); })() : 'thr-1') }) };
        },
      }),
      getMessageById: (id: string) => {
        buscados.push(id);
        if (opcoes.original === null) throw new Error('Not found');
        return { getAttachments: () => (opcoes.original?.anexos ?? []).map((n) => blob(n)) };
      },
    },
  } as unknown as Ctx;
  runInNewContext(readFileSync('apps-script/EmailPortal.gs', 'utf8'), ctx);
  ctx.processarEmails_();
  const status = (id: string) => gravacoes.filter((g) => g.caminho === `emails/${id}`).map((g) => g.campos.status);
  const demandas = gravacoes.filter((g) => g.caminho.startsWith('demandas/'));
  return { enviados, buscados, status, demandas, gravacoes, apagados };
}

const pedido = (extra: Pedido = {}): Pedido => ({
  atalho: 'numerador',
  para: ['cpam11@policiamilitar.sp.gov.br'],
  cc: ['8bpmmp3@policiamilitar.sp.gov.br'],
  assunto: 'OFÍCIO Nº 8BPMM-2219/03/26 - Evento',
  html: '<p>Texto</p>',
  demandaNumero: 2219,
  anexos: [],
  imagens: { chefe: IMAGEM, transmissor: IMAGEM },
  status: 'pedido',
  ...extra,
});

describe('motor: envio dos e-mails do portal', () => {
  test('EAP: envia e conclui a MSG ELETRÔNICA no Numerador (como sempre)', () => {
    const r = montar([{ id: 'e1', dados: pedido({ atalho: 'eap' }) }]);
    expect(r.enviados).toHaveLength(1);
    expect(r.status('e1')).toEqual(['enviando', 'enviado']);
    expect(r.demandas).toEqual([{ caminho: 'demandas/2219', campos: { status: 'concluido' } }]);
  });

  test('Numerador: envia e NÃO conclui a demanda', () => {
    const r = montar([{ id: 'e1', dados: pedido({ modo: 'novo' }) }]);
    expect(r.enviados).toHaveLength(1);
    expect(r.enviados[0]).toMatchObject({ para: 'cpam11@policiamilitar.sp.gov.br', assunto: 'OFÍCIO Nº 8BPMM-2219/03/26 - Evento' });
    expect(r.enviados[0].opcoes.cc).toBe('8bpmmp3@policiamilitar.sp.gov.br');
    expect(r.status('e1')).toEqual(['enviando', 'enviado']);
    expect(r.demandas).toEqual([]);
  });

  test('grava a conversa do Gmail no pedido enviado (para ligar a resposta à demanda)', () => {
    const r = montar([{ id: 'e1', dados: pedido({ modo: 'novo' }) }]);
    expect(r.gravacoes.find((g) => g.campos.status === 'enviado')?.campos.gmailThreadId).toBe('thr-1');
  });

  test('sem achar a conversa o e-mail continua "enviado" (nunca vira erro depois de sair)', () => {
    const r = montar([{ id: 'e1', dados: pedido({ modo: 'novo' }) }], { thread: null });
    expect(r.status('e1')).toEqual(['enviando', 'enviado']);
    expect(r.gravacoes.find((g) => g.campos.status === 'enviado')?.campos).not.toHaveProperty('gmailThreadId');
  });

  test('encaminhar: leva os anexos do e-mail original', () => {
    const r = montar([{ id: 'e1', dados: pedido({ modo: 'encaminhar', gmailId: '18f00abc' }) }], { original: { anexos: ['oficio.pdf', 'mapa.png'] } });
    expect(r.buscados).toEqual(['18f00abc']);
    expect(r.enviados[0].opcoes.attachments.map((a) => a.nome)).toEqual(['oficio.pdf', 'mapa.png']);
  });

  test('responder e novo: não buscam o original nem levam os anexos dele', () => {
    const r = montar([
      { id: 'e1', dados: pedido({ modo: 'responder', gmailId: '18f00abc' }) },
      { id: 'e2', dados: pedido({ modo: 'novo' }) },
    ]);
    expect(r.buscados).toEqual([]);
    expect(r.enviados.map((e) => e.opcoes.attachments)).toEqual([[], []]);
  });

  test('encaminhar com o original apagado do Gmail: erro claro, nada enviado', () => {
    const r = montar([{ id: 'e1', dados: pedido({ modo: 'encaminhar', gmailId: 'sumiu' }) }], { original: null });
    expect(r.enviados).toEqual([]);
    expect(r.status('e1')).toEqual(['enviando', 'erro']);
    expect(r.gravacoes.find((g) => g.campos.status === 'erro')?.campos.erro).toMatch(/original não está mais no Gmail/);
  });

  test('anexos de outros tipos vão com o tipo certo e saem do banco depois de enviados', () => {
    const anexos = [
      { tipo: 'arquivo', id: 'w1', nome: 'Relatório.docx' },
      { tipo: 'arquivo', id: 'x1', nome: 'Efetivo.xlsx' },
      { tipo: 'pdf', id: 'p1', nome: 'Antigo.pdf' },
    ];
    const r = montar([{ id: 'e1', dados: pedido({ anexos }) }], {
      arquivos: {
        w1: { tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', partes: 1 },
        x1: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', partes: 2 },
        p1: { partes: 1 },
      },
    });
    expect(r.enviados[0].opcoes.name).toBe('P/3 - 8º BPM/M');
    expect(r.enviados[0].opcoes.attachments).toEqual([
      expect.objectContaining({ nome: 'Relatório.docx', tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
      expect.objectContaining({ nome: 'Efetivo.xlsx', tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      expect.objectContaining({ nome: 'Antigo.pdf', tipo: 'application/pdf' }),
    ]);
    expect(r.apagados).toEqual([
      'docs/arquivos/w1', 'docs/arquivos/w1/partes/0',
      'docs/arquivos/x1', 'docs/arquivos/x1/partes/0', 'docs/arquivos/x1/partes/1',
      'docs/arquivos/p1', 'docs/arquivos/p1/partes/0',
    ]);
  });

  test('anexo que já saiu do banco: erro pedindo para montar de novo, nada enviado', () => {
    const r = montar([{ id: 'e1', dados: pedido({ anexos: [{ tipo: 'arquivo', id: 'sumiu', nome: 'a.docx' }] }) }]);
    expect(r.enviados).toEqual([]);
    expect(r.gravacoes.find((g) => g.campos.status === 'erro')?.campos.erro).toMatch(/não está mais no portal: monte o e-mail de novo/);
  });

  test('sem as assinaturas: erro, nada enviado, demanda intacta', () => {
    const r = montar([{ id: 'e1', dados: pedido({ atalho: 'eap', imagens: { chefe: IMAGEM } }) }]);
    expect(r.enviados).toEqual([]);
    expect(r.status('e1')).toEqual(['enviando', 'erro']);
    expect(r.demandas).toEqual([]);
  });
});
