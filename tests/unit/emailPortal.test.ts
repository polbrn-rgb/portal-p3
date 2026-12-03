import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';

// Motor de envio (apps-script/EmailPortal.gs) como está, com o Gmail e o banco trocados por versões de teste.
type Pedido = Record<string, unknown>;
type Ctx = Record<string, unknown> & { processarEmails_: () => void };

const IMAGEM = 'data:image/png;base64,AAAA';

function montar(fila: { id: string; dados: Pedido }[], opcoes: { original?: { anexos: string[] } | null } = {}) {
  const gravacoes: { caminho: string; campos: Record<string, unknown> }[] = [];
  const enviados: { para: string; assunto: string; opcoes: { attachments: { nome: string }[]; cc: string } }[] = [];
  const buscados: string[] = [];
  const blob = (nome: string) => ({ nome, setName: () => blob(nome), copyBlob: () => blob(nome) });
  const ctx = {
    console: { error: () => undefined },
    consultar_: () => fila,
    gravarCampos_: (caminho: string, campos: Record<string, unknown>) => gravacoes.push({ caminho, campos }),
    obterDoc_: () => null,
    firestore_: () => undefined,
    caminhoDocs_: () => 'docs',
    Utilities: { base64Decode: () => [], newBlob: (_b: unknown, _t: string, nome: string) => blob(nome) },
    GmailApp: {
      sendEmail: (para: string, assunto: string, _texto: string, o: (typeof enviados)[number]['opcoes']) => enviados.push({ para, assunto, opcoes: o }),
      getMessageById: (id: string) => {
        buscados.push(id);
        if (opcoes.original === null) throw new Error('Not found');
        return { getAttachments: () => (opcoes.original?.anexos ?? []).map(blob) };
      },
    },
  } as unknown as Ctx;
  runInNewContext(readFileSync('apps-script/EmailPortal.gs', 'utf8'), ctx);
  ctx.processarEmails_();
  const status = (id: string) => gravacoes.filter((g) => g.caminho === `emails/${id}`).map((g) => g.campos.status);
  const demandas = gravacoes.filter((g) => g.caminho.startsWith('demandas/'));
  return { enviados, buscados, status, demandas, gravacoes };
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

  test('sem as assinaturas: erro, nada enviado, demanda intacta', () => {
    const r = montar([{ id: 'e1', dados: pedido({ atalho: 'eap', imagens: { chefe: IMAGEM } }) }]);
    expect(r.enviados).toEqual([]);
    expect(r.status('e1')).toEqual(['enviando', 'erro']);
    expect(r.demandas).toEqual([]);
  });
});
