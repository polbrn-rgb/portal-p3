import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, test } from 'vitest';
import { codigoDoMotor } from '../appsScript';

// Falhas no meio do trabalho do motor: o código como está, com um banco de teste que confere a hora da última
// mudança (currentDocument.updateTime), como o Firestore.
type Campos = Record<string, unknown>;
type Fn = (...a: unknown[]) => unknown;

const props = new Map<string, string>();
const banco = new Map<string, { versao: number; dados: Campos }>();
let ctx: Record<string, unknown>;
let falhar: (metodo: string, caminho: string, campos: Campos) => boolean;
let enviados: string[];

const portal = (caminho: string, dados: Campos) => banco.set(caminho, { versao: (banco.get(caminho)?.versao ?? 0) + 1, dados });
const lido = (caminho: string) => banco.get(caminho)?.dados;
const rodar = (nome: string) => (ctx[nome] as Fn)();

beforeEach(() => {
  props.clear();
  banco.clear();
  enviados = [];
  falhar = () => false;
  ctx = {
    console: { error: () => undefined, info: () => undefined },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props.get(k) ?? null,
        setProperty: (k: string, v: string) => props.set(k, v),
        deleteProperty: (k: string) => props.delete(k),
      }),
    },
    Utilities: { formatDate: (d: Date) => d.toISOString().slice(0, 10) },
    GmailApp: { sendEmail: (_para: string, assunto: string) => enviados.push(assunto) },
  };
  runInNewContext(codigoDoMotor(), ctx);
  const paraJs = ctx.camposParaJs as (f: unknown) => Campos;
  ctx.firestore_ = (metodo: string, url: string, corpo: { fields?: unknown; structuredQuery?: Record<string, any> }) => {
    const [caminho, busca = ''] = url.split('/documents')[1].replace(/^\//, '').split('?');
    const campos = paraJs(corpo?.fields);
    if (falhar(metodo, caminho, campos)) return { status: 503, json: { error: { status: 'UNAVAILABLE' } } };
    if (corpo?.structuredQuery) {
      const { from, where } = corpo.structuredQuery;
      const { field, value } = where.fieldFilter;
      const quer = paraJs({ v: value }).v;
      const achados = [...banco].filter(([k, d]) => k.startsWith(`${from[0].collectionId}/`) && d.dados[field.fieldPath] === quer);
      return { status: 200, json: achados.map(([k, d]) => ({ document: { name: `x/${k}`, updateTime: String(d.versao), fields: (ctx.jsParaValor as (x: unknown) => any)(d.dados).mapValue.fields } })) };
    }
    const doc = banco.get(caminho);
    if (metodo === 'get') return doc ? { status: 200, json: { fields: (ctx.jsParaValor as (x: unknown) => any)(doc.dados).mapValue.fields } } : { status: 404, json: {} };
    if (metodo === 'post') {
      portal(`${caminho}/${new URLSearchParams(busca).get('documentId')}`, campos);
      return { status: 200, json: {} };
    }
    const versao = new URLSearchParams(busca).get('currentDocument.updateTime');
    if (versao && versao !== String(doc?.versao)) return { status: 400, json: { error: { status: 'FAILED_PRECONDITION' } } };
    portal(caminho, { ...doc?.dados, ...campos });
    return { status: 200, json: {} };
  };
});

describe('corrigido no portal enquanto o motor grava na planilha', () => {
  // aoGravar: roda no meio da gravação na planilha (a pessoa salva de novo no portal).
  const planilha = (aoGravar: () => void) => {
    const celulas: Record<number, unknown> = {};
    const aba = {
      getLastColumn: () => 3,
      getRange: (linha: number) => ({
        getValues: () => [['', '', (ctx.dataLocal as Fn)('2026-12-01')]],
        setValue: (v: unknown) => {
          celulas[linha] = v;
          aoGravar();
        },
      }),
    };
    ctx.SpreadsheetApp = { openById: () => ({ getSheets: () => [aba] }) };
    return celulas;
  };

  test('resultado da Sala: a planilha recebe o valor novo na rodada seguinte', () => {
    const r = (v: number) => ({ numero: '1', dia: '2026-12-01', protocoloResultado: 'P', valores: { 8: v }, gravado: false });
    portal('operacoes/1', { planilha: { id: 'p' } });
    portal('resultados/1_2026-12-01', r(5));
    let corrigiu = false;
    const celulas = planilha(() => {
      if (!corrigiu) portal('resultados/1_2026-12-01', r(9));
      corrigiu = true;
    });
    rodar('gravarResultados_');
    expect([celulas[8], lido('resultados/1_2026-12-01')?.gravado]).toEqual([5, false]);
    rodar('gravarResultados_');
    expect([celulas[8], lido('resultados/1_2026-12-01')?.gravado]).toEqual([9, true]);
  });

  test('Documentos Mensais, ICC e EAP também só marcam se nada mudou', () => {
    for (const colecao of ['docsMensais', 'respostasIcc', 'eapRespostas']) {
      portal(`${colecao}/a`, { gravado: false });
      const [item] = (ctx.consultar_ as Fn)(colecao, 'gravado', false) as unknown[];
      portal(`${colecao}/a`, { gravado: false, novo: true });
      (ctx.marcarGravado_ as Fn)(colecao, item);
      expect(lido(`${colecao}/a`)?.gravado).toBe(false);
    }
    const codigo = codigoDoMotor();
    for (const c of ['docsMensais', 'respostasIcc', 'eapRespostas', 'resultados']) {
      expect(codigo).toContain(`marcarGravado_('${c}'`);
      expect(codigo).not.toMatch(new RegExp(`gravarCampos_\\('${c}/'[^\\n]*gravado: true`));
    }
  });

  test('banco fora do ar não passa por "mudou": dá erro e tenta de novo', () => {
    falhar = () => true;
    expect(() => (ctx.marcarGravado_ as Fn)('resultados', { id: 'a', atualizadoEm: '1' })).toThrow(/503/);
  });
});

describe('envio que para no meio', () => {
  const dia = '2026-12-21';
  beforeEach(() => {
    ctx.planilhaQapDoMes_ = () => ({ getId: () => 'p', getName: () => 'QAP', getUrl: () => 'url' });
    ctx.preencherAbaQap_ = () => undefined;
    ctx.anexoEmail_ = () => ({});
    ctx.SpreadsheetApp = { flush: () => undefined };
    portal(`qapEnvios/${dia}`, { dia, assunto: 'QAP', corpo: 'x', status: 'pedido' });
  });

  test('QAP saiu e o banco falhou: não vira erro; a rodada seguinte marca enviado, sem mandar outro', () => {
    falhar = (_m, _c, campos) => campos.status === 'enviado';
    rodar('processarQap_');
    expect(lido(`qapEnvios/${dia}`)?.status).toBe('enviando');
    falhar = () => false;
    rodar('processarQap_');
    expect(lido(`qapEnvios/${dia}`)).toMatchObject({ status: 'enviado', planilhaUrl: 'url' });
    expect(enviados).toEqual(['QAP']);
    expect(props.size).toBe(0);
  });

  test('QAP parado em "enviando" sem saber se saiu: vira erro (dá para pedir de novo) e não reenvia sozinho', () => {
    portal(`qapEnvios/${dia}`, { dia, status: 'enviando' });
    rodar('processarQap_');
    expect(lido(`qapEnvios/${dia}`)).toMatchObject({ status: 'erro', erro: expect.stringMatching(/pode ter saído/) });
    expect(enviados).toEqual([]);
  });

  test('e-mail: ao acertar, conclui a demanda e apaga o anexo que faltaram', () => {
    const apagados: string[] = [];
    ctx.apagarArquivo_ = (id: string) => apagados.push(id);
    let envios = 0;
    ctx.enviarEmailPortal_ = () => (envios++, 'thr');
    portal('demandas/7', { status: 'em_aberto' });
    portal('emails/e1', { status: 'pedido', atalho: 'eap', demandaNumero: 7, anexos: [{ tipo: 'arquivo', id: 'w1' }, { tipo: 'planilha', id: 's' }] });
    falhar = (_m, _c, campos) => campos.status === 'enviado';
    rodar('processarEmails_');
    expect([lido('emails/e1')?.status, lido('demandas/7')?.status, apagados]).toEqual(['enviando', 'em_aberto', []]);
    falhar = () => false;
    rodar('processarEmails_');
    expect([lido('emails/e1')?.status, lido('emails/e1')?.gmailThreadId, lido('demandas/7')?.status, apagados, envios]).toEqual(['enviado', 'thr', 'concluido', ['w1'], 1]);
  });
});

test('importação que falha não salva os anexos de novo no Drive', () => {
  const criados: string[] = [];
  let quebrado = 'b.pdf';
  ctx.pastaAnexos_ = () => ({
    createFile: (b: string) => {
      if (b === quebrado) throw new Error('Drive fora do ar');
      criados.push(b);
      return { setName: () => ({ getUrl: () => `url/${b}` }) };
    },
  });
  const anexo = (n: string) => ({ getName: () => n, copyBlob: () => n });
  const msg = {
    getId: () => 'm1', getSubject: () => 'Evento', getDate: () => new Date(0),
    getAttachments: () => [anexo('a.pdf'), anexo('b.pdf')],
  };
  const importar = () => (ctx.importarEmail_ as Fn)(msg, { getId: () => 'c', getPermalink: () => 'l' }, 'texto', 'x@y.z');
  expect(importar).toThrow(/Drive/);
  quebrado = '';
  falhar = (m, c) => m === 'post' && c === 'caixaEntrada';
  expect(importar).toThrow(/503/);
  falhar = () => false;
  expect(importar()).toBe(true);
  expect(criados).toEqual(['a.pdf', 'b.pdf']);
  expect(lido('caixaEntrada/email_m1')?.anexos).toEqual([{ nome: 'a.pdf', url: 'url/a.pdf' }, { nome: 'b.pdf', url: 'url/b.pdf' }]);
  expect(props.size).toBe(0);
});
