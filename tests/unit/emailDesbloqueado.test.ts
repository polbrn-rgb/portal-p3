import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';

// importarDesbloqueados_ (apps-script/Pendentes.gs) como está, com Gmail, banco e propriedades de teste.
// Erro de 22/12/2026: o que chegava durante o bloqueio nunca mais entrava, nem depois de desbloquear.

const DIA = 24 * 3600 * 1000;
const FUNCIONAL = '8bpmmp3@policiamilitar.sp.gov.br';
type Msg = { id: string; de: string; corpo?: string; dias?: number };

function cenario(msgs: Msg[], dados: { itens: string[]; liberados?: string[] }) {
  const props: Record<string, string> = {};
  const banco = { dados: { ...dados } as Record<string, unknown>, versao: 1 };
  const noPortal = new Set<string>();
  const falhar = new Set<string>();
  const buscas: string[] = [];
  let aoBuscar = () => {};
  const conversas = msgs.map((m) => ({
    getMessages: () => [
      {
        getDate: () => new Date(Date.now() - (m.dias ?? 1) * DIA),
        getPlainBody: () => m.corpo ?? '',
        getFrom: () => m.de,
        getSubject: () => m.id,
        getId: () => m.id,
      },
    ],
    addLabel: () => undefined,
  }));
  const ctx: Record<string, unknown> = {
    console: { error: () => undefined },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props[k] ?? null,
        setProperty: (k: string, v: string) => (props[k] = v),
        deleteProperty: (k: string) => delete props[k],
      }),
    },
    GmailApp: {
      getUserLabelByName: () => ({}),
      search: (q: string, inicio: number, n: number) => {
        buscas.push(q);
        aoBuscar();
        return conversas.slice(inicio, inicio + n);
      },
    },
    CONFIG_P3: { PROJETO: 'x', EMAIL_FUNCIONAL: FUNCIONAL, EMAIL_PORTAL: '8bpmmp3@gmail.com', REMETENTES_IGNORADOS: [] },
  };
  runInNewContext(readFileSync('apps-script/Logica.gs', 'utf8'), ctx);
  runInNewContext(readFileSync('apps-script/Pendentes.gs', 'utf8'), ctx);
  const paraValor = ctx.jsParaValor as (x: unknown) => { mapValue: { fields: Record<string, unknown> } };
  const paraJs = ctx.camposParaJs as (x: unknown) => Record<string, unknown>;
  ctx.firestore_ = (metodo: string, caminho: string, corpo?: { fields: unknown }) => {
    if (metodo === 'get') return { status: 200, json: { fields: paraValor(banco.dados).mapValue.fields, updateTime: `v${banco.versao}` } };
    if (!caminho.endsWith(`updateTime=v${banco.versao}`)) return { status: 400, json: { error: { status: 'FAILED_PRECONDITION' } } };
    Object.assign(banco.dados, paraJs(corpo!.fields));
    banco.versao++;
    return { status: 200, json: {} };
  };
  ctx.importarEmail_ = (m: { getId: () => string }) => {
    if (falhar.has(m.getId())) throw new Error('falhou');
    if (noPortal.has(m.getId())) return false;
    noPortal.add(m.getId());
    return true;
  };
  return {
    ctx, props, banco, noPortal, falhar, buscas,
    aoBuscar: (f: () => void) => (aoBuscar = f),
    rodar: () => (ctx.importarDesbloqueados_ as () => number)(),
    liberados: () => [...(banco.dados.liberados as string[])],
  };
}

describe('E-mail desbloqueado volta para as Demandas Pendentes', () => {
  test('traz os do remetente (direto ou encaminhado), sem duplicar nem trazer os outros', () => {
    const c = cenario(
      [
        { id: 'direto', de: 'Loja <Vendas@Loja.com>', dias: 10 },
        { id: 'encaminhado', de: FUNCIONAL, corpo: 'De: Loja <x@loja.com>\nOi' },
        { id: 'jaEstava', de: 'x@loja.com' },
        { id: 'antigo', de: 'x@loja.com', dias: 31 },
        { id: 'outroEncaminhado', de: FUNCIONAL, corpo: 'De: Fulano <f@y.com>' },
        { id: 'aindaBloqueado', de: 'spam@loja.com' },
      ],
      { itens: ['spam@loja.com'], liberados: ['@loja.com'] },
    );
    c.noPortal.add('jaEstava');
    expect(c.rodar()).toBe(2);
    expect([...c.noPortal].sort()).toEqual(['direto', 'encaminhado', 'jaEstava']);
    expect(c.buscas[0]).toMatch(/^from:\(loja\.com OR 8bpmmp3@policiamilitar\.sp\.gov\.br\) after:\d+ -in:trash -in:spam$/);
    // Terminou: sai da lista, mantém os bloqueados e não busca de novo.
    expect(c.liberados()).toEqual([]);
    expect([...(c.banco.dados.itens as string[])]).toEqual(['spam@loja.com']);
    c.rodar();
    expect(c.buscas).toHaveLength(1);
  });

  test('documento antigo, sem "liberados": não busca nada', () => {
    const c = cenario([{ id: 'a', de: 'a@x.com' }], { itens: [] });
    expect(c.rodar()).toBe(0);
    expect(c.buscas).toEqual([]);
  });

  test('sem tempo na rodada: continua de onde parou', () => {
    const c = cenario(Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, de: 'a@x.com' })), { itens: [], liberados: ['a@x.com'] });
    c.ctx.TEMPO_DESBLOQUEADOS_MS = -1; // uma conversa por rodada
    c.rodar();
    expect(c.noPortal.size).toBe(1);
    expect(c.liberados()).toEqual(['a@x.com']);
    c.ctx.TEMPO_DESBLOQUEADOS_MS = 60000;
    expect(c.rodar()).toBe(59);
    expect(c.liberados()).toEqual([]);
  });

  test('falha tenta de novo; e-mail que falha sempre não prende o motor', () => {
    const c = cenario([{ id: 'ruim', de: 'a@x.com' }, { id: 'bom', de: 'a@x.com' }], { itens: [], liberados: ['a@x.com'] });
    c.falhar.add('ruim');
    for (let i = 0; i < 4; i++) {
      expect(c.rodar).toThrow('ruim: falhou');
      expect(c.liberados()).toEqual(['a@x.com']);
    }
    expect(c.noPortal.has('bom')).toBe(true);
    expect(c.rodar).toThrow('Desistiu');
    expect(c.liberados()).toEqual([]);
  });

  test('outro desbloqueio no meio da leitura não se perde', () => {
    const c = cenario([{ id: 'a', de: 'a@x.com' }, { id: 'b', de: 'b@y.com' }], { itens: [], liberados: ['a@x.com'] });
    c.aoBuscar(() => {
      c.aoBuscar(() => {});
      c.banco.dados.liberados = ['a@x.com', 'b@y.com'];
      c.banco.versao++;
    });
    c.rodar();
    expect(c.liberados()).toEqual(['a@x.com', 'b@y.com']);
    c.rodar();
    expect([...c.noPortal]).toEqual(['a', 'b']);
    expect(c.liberados()).toEqual([]);
  });
});
