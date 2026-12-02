import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { codigoDoMotor } from '../appsScript';

// sincronizarControleOperacoes_ com a planilha e o Firestore falsos.
function montar() {
  const props = new Map<string, string>();
  const banco = new Map<string, Record<string, unknown>>();
  const valores = [
    ['Seq', 'Operação', 'OPM', 'ORDEM', 'Origem', 'Data Início', 'Data Término', 'Coluna 1', 'Objetivo'],
    [2, 'IMPACTO ADEGA', '8º BPM/M', 'MSG 1', 'Coord Op PM', '27/11/2026', '27/11/2026', '', 'Fiscalizar adegas'],
    [1, 'MULHER SEGURA', '8º BPM/M', 'OOp 2', 'Coord Op PM', '01/01/2026', '08/01/2026', '', ''],
  ];
  const ctx: Record<string, unknown> = {
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => props.set(k, v) }),
    },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => ({ getDataRange: () => ({ getValues: () => valores }) }) }) },
    Utilities: {
      base64Encode: (s: string) => s,
      computeDigest: (_a: unknown, s: string) => s,
      DigestAlgorithm: { MD5: 'md5' },
      Charset: { UTF_8: 'utf8' },
    },
  };
  runInNewContext(codigoDoMotor(), ctx);
  ctx.listarTodos_ = () => [...banco].map(([k, dados]) => ({ id: k.split('/')[1], dados }));
  ctx.obterDoc_ = (c: string) => banco.get(c) ?? null;
  ctx.gravarCampos_ = (c: string, o: Record<string, unknown>) => banco.set(c, { ...banco.get(c), ...o });
  const sincronizar = ctx.sincronizarControleOperacoes_ as (forcar: boolean) => number;
  return { banco, sincronizar };
}

describe('sincronizarControleOperacoes_', () => {
  test('planilha sem mudança e portal com tudo: não faz nada', () => {
    const { sincronizar } = montar();
    expect(sincronizar(false)).toBe(2);
    expect(sincronizar(false)).toBe(0);
  });

  test('depois do "Zerar portal" traz tudo de novo, mesmo com a planilha igual', () => {
    const { banco, sincronizar } = montar();
    sincronizar(false);
    banco.clear(); // zeragem apaga a coleção controleOperacoes
    expect(sincronizar(false)).toBe(2);
    expect(banco.get('controleOperacoes/2026-11-27_impacto-adega')).toMatchObject({ objetivo: 'Fiscalizar adegas', fonte: 'planilha' });
  });
});
