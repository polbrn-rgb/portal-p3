import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';

// respostaDeEmailEnviado_ (apps-script/Pendentes.gs) como está, com a consulta ao banco trocada por versão de teste.
type Ctx = Record<string, unknown> & { respostaDeEmailEnviado_: (c: { getId: () => string }) => unknown };

function montar(consulta: () => { dados: Record<string, unknown> }[]) {
  const ctx = { console: { error: () => undefined }, consultar_: consulta } as unknown as Ctx;
  runInNewContext(readFileSync('apps-script/Pendentes.gs', 'utf8'), ctx);
  return ctx.respostaDeEmailEnviado_({ getId: () => 'thr-1' });
}

describe('resposta ligada ao e-mail enviado pelo portal', () => {
  test('conversa de um e-mail enviado: devolve a demanda e a mensagem', () => {
    expect(montar(() => [{ dados: { demandaNumero: 2219, numeroMensagem: '8BPMM-2219/03/26' } }])).toEqual({ demanda: 2219, mensagem: '8BPMM-2219/03/26' });
  });
  test('sem nº da mensagem: só a demanda', () => {
    expect(montar(() => [{ dados: { demandaNumero: 7 } }])).toEqual({ demanda: 7 });
  });
  test('conversa que o portal não enviou: sem vínculo', () => {
    expect(montar(() => [])).toBeNull();
  });
  test('falha na consulta não impede a importação', () => {
    expect(montar(() => { throw new Error('Firestore 500'); })).toBeNull();
  });
});
