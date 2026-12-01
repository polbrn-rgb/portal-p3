import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { ARQUIVOS_GS } from '../appsScript';

// Proteções do motor (Apps Script) dividido em vários arquivos: no Google todos dividem o mesmo escopo, então um
// nome repetido em dois arquivos troca uma função pela outra sem erro nenhum. Aqui isso quebra o teste.
const texto = (f: string) => readFileSync(`apps-script/${f}`, 'utf8');
const nomesDeTopo = (f: string) => [...texto(f).matchAll(/^(?:function\s+([\w$]+)\s*\(|var\s+([\w$]+)\s*=)/gm)].map((m) => m[1] ?? m[2]);

/** Teto por arquivo: passou disso, divida por assunto (um arquivo novo é só criar o .gs e pôr na lista do Motor.gs). */
const TETO_BYTES = 60_000;

describe('arquivos do Apps Script', () => {
  test('cada arquivo é JavaScript válido e cabe no teto', () => {
    for (const f of ARQUIVOS_GS) {
      expect(() => new Function(texto(f)), f).not.toThrow();
      expect(Buffer.byteLength(texto(f)), `${f}: divida em arquivos menores`).toBeLessThanOrEqual(TETO_BYTES);
    }
  });

  test('nenhuma função ou constante com o mesmo nome em dois lugares', () => {
    const onde = new Map<string, string[]>();
    for (const f of ARQUIVOS_GS) for (const n of nomesDeTopo(f)) onde.set(n, [...(onde.get(n) ?? []), f]);
    const repetidos = [...onde].filter(([, fs]) => fs.length > 1).map(([n, fs]) => `${n} (${fs.join(', ')})`);
    expect(repetidos).toEqual([]);
  });

  test('a lista que o diagnóstico confere bate com a pasta, e cada função está no arquivo dela', () => {
    const ctx: Record<string, unknown> = {};
    runInNewContext(texto('Motor.gs'), ctx);
    const lista = ctx.ARQUIVOS_DO_MOTOR as Record<string, string>;
    const extras = ARQUIVOS_GS.filter((f) => f !== 'Motor.gs' && f !== 'Logica.gs').map((f) => f.replace(/\.gs$/, ''));
    expect(Object.keys(lista).sort()).toEqual(extras.sort());
    for (const [arq, fn] of Object.entries(lista)) expect(nomesDeTopo(`${arq}.gs`), `${arq}.gs`).toContain(fn);
  });
});
