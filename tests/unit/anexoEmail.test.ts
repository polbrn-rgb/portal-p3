import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { codigoDoMotor } from '../appsScript';
import { runInNewContext } from 'node:vm';
import {
  ACCEPT_ANEXO_EMAIL,
  erroDosAnexos,
  juntarAnexos,
  tamanhoLegivel,
  tipoDoAnexo,
  TIPOS_ANEXO_EMAIL,
} from '../../src/domain/anexoEmail';

const MB = 1024 * 1024;
const arq = (name: string, size = 1000) => ({ name, size });

describe('anexos do e-mail', () => {
  test('tipo pela extensão (maiúscula ou não); o resto não vai', () => {
    expect(tipoDoAnexo('Ofício.PDF')).toBe('application/pdf');
    expect(tipoDoAnexo('planilha.xlsx')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(tipoDoAnexo('foto.JPEG')).toBe('image/jpeg');
    expect(tipoDoAnexo('arquivo.zip')).toBe('');
    expect(tipoDoAnexo('programa.exe')).toBe('');
    expect(tipoDoAnexo('sem-extensao')).toBe('');
    expect(ACCEPT_ANEXO_EMAIL).toContain('.docx');
  });

  test('confere tipo, tamanho de cada um, total e quantidade', () => {
    expect(erroDosAnexos([])).toBe('');
    expect(erroDosAnexos([arq('a.pdf'), arq('b.docx'), arq('c.png')])).toBe('');
    expect(erroDosAnexos([arq('a.zip')])).toContain('a.zip: tipo não aceito');
    expect(erroDosAnexos([arq('a.pdf', 0)])).toBe('a.pdf está vazio.');
    expect(erroDosAnexos([arq('a.pdf', 10 * MB)])).toBe('');
    expect(erroDosAnexos([arq('a.pdf', 10 * MB + 1)])).toContain('no máximo 10 MB');
    expect(erroDosAnexos([arq('a.pdf', 9 * MB), arq('b.pdf', 9 * MB)])).toBe('');
    expect(erroDosAnexos([arq('a.pdf', 9 * MB), arq('b.pdf', 9 * MB + 1)])).toContain('no máximo 18 MB');
    expect(erroDosAnexos(Array.from({ length: 11 }, (_, i) => arq(`${i}.pdf`)))).toBe('No máximo 10 anexos por e-mail.');
  });

  test('não repete o mesmo arquivo escolhido duas vezes', () => {
    expect(juntarAnexos([arq('a.pdf')], [arq('a.pdf'), arq('b.pdf'), arq('b.pdf')]).map((a) => a.name)).toEqual(['a.pdf', 'b.pdf']);
  });

  test('tamanho legível', () => {
    expect(tamanhoLegivel(500)).toBe('1 KB');
    expect(tamanhoLegivel(1536 * 1024)).toBe('1,5 MB');
  });

  test('as regras do banco aceitam exatamente os mesmos tipos', () => {
    const regras = readFileSync('firestore.rules', 'utf8');
    const bloco = /match \/arquivos\/\{id\}[\s\S]*?tipo in \[([\s\S]*?)\]/.exec(regras)?.[1] ?? '';
    const nasRegras = [...bloco.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    expect(nasRegras).toEqual([...new Set(Object.values(TIPOS_ANEXO_EMAIL))].sort());
  });
});

describe('anexos parados (Apps Script)', () => {
  const ctx: Record<string, unknown> = {};
  runInNewContext(codigoDoMotor(), ctx);
  const anexosParados = ctx.anexosParados as (e: Record<string, unknown>, agora: number) => string[];
  const agora = Date.parse('2026-12-20T12:00:00Z');
  const anexos = [{ tipo: 'arquivo', id: 'a1', nome: 'x.docx' }, { tipo: 'pdf', id: 'a2', nome: 'y.pdf' }, { tipo: 'planilha', id: 'p', nome: 'z' }];

  test('e-mail com erro há mais de 7 dias perde os anexos do banco (planilha do Drive não)', () => {
    expect(anexosParados({ status: 'erro', criadoEm: '2026-12-12T11:00:00Z', anexos }, agora)).toEqual(['a1', 'a2']);
  });

  test('menos de 7 dias, enviado, já apagado ou sem data: não mexe', () => {
    expect(anexosParados({ status: 'erro', criadoEm: '2026-12-14T00:00:00Z', anexos }, agora)).toEqual([]);
    expect(anexosParados({ status: 'enviado', criadoEm: '2026-12-01T00:00:00Z', anexos }, agora)).toEqual([]);
    expect(anexosParados({ status: 'erro', criadoEm: '2026-12-01T00:00:00Z', anexos, anexosApagados: true }, agora)).toEqual([]);
    expect(anexosParados({ status: 'erro', anexos }, agora)).toEqual([]);
  });
});
