import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';

// importarEmails_ (apps-script/Pendentes.gs) como está, com Gmail, banco e propriedades trocados por versões de teste.
// Erro de 15/12/2026: e-mail encaminhado pelo Outlook chegou ao Gmail depois da folga de 10 min; como o filtro usava
// a hora de ENVIO, ele nunca entrava nas Demandas Pendentes, mesmo estando no Gmail.

const MIN = 60 * 1000;

function rodar(enviadoHaMs: number, ultimaBuscaHaMs: number) {
  const agora = Date.now();
  const props: Record<string, string> = { EMAILS_DESDE: String(agora - ultimaBuscaHaMs) };
  const importados: string[] = [];
  const msg = {
    getDate: () => new Date(agora - enviadoHaMs),
    getPlainBody: () => 'De: alan alves aranha [mailto:alan@policiamilitar.sp.gov.br]\nExclusão de escala',
    getFrom: () => '8bpmmdejem <8bpmmdejem@policiamilitar.sp.gov.br>',
    getSubject: () => 'ENC: Exclusao de escala',
    getId: () => 'm1',
  };
  const conversa = { getMessages: () => [msg], addLabel: () => undefined };
  const ctx: Record<string, unknown> = {
    console: { error: () => undefined },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => (props[k] = v) }) },
    GmailApp: { getUserLabelByName: () => ({}), search: (_q: string, inicio: number) => (inicio === 0 ? [conversa] : []) },
    CONFIG_P3: { EMAIL_FUNCIONAL: '8bpmmp3@policiamilitar.sp.gov.br', EMAIL_PORTAL: '8bpmmp3@gmail.com', REMETENTES_IGNORADOS: [] },
    obterDoc_: () => null,
  };
  runInNewContext(readFileSync('apps-script/Logica.gs', 'utf8'), ctx);
  runInNewContext(readFileSync('apps-script/Pendentes.gs', 'utf8'), ctx);
  ctx.importarEmail_ = (m: { getId: () => string }) => (importados.push(m.getId()), true);
  const novos = (ctx.importarEmails_ as () => number)();
  return { novos, importados };
}

describe('Demandas Pendentes: e-mail que chega atrasado ao Gmail', () => {
  test('enviado 40 min antes da última busca (chegou atrasado) entra', () => {
    expect(rodar(50 * MIN, 10 * MIN)).toEqual({ novos: 1, importados: ['m1'] });
  });

  test('enviado há mais de 2 dias (mensagem antiga da conversa) não entra de novo', () => {
    expect(rodar(3 * 24 * 60 * MIN, 10 * MIN).importados).toEqual([]);
  });
});
