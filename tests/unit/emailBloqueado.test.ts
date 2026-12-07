import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { codigoDoMotor } from '../appsScript';
import { bloqueadosDe, bloqueioValido, LIMITE_BLOQUEADOS, novosBloqueios } from '../../src/domain/emailBloqueado';

describe('e-mails bloqueados (Administrador)', () => {
  test('aceita endereço inteiro ou domínio com @; vários separados por ";"', () => {
    expect(bloqueioValido('fulano@x.com')).toBe(true);
    expect(bloqueioValido('@x.com')).toBe(true);
    expect(bloqueioValido('@x')).toBe(false);
    expect(bloqueioValido('x.com')).toBe(false);
    expect(novosBloqueios(' A@x.com ; @Loja.com;a@x.com ', [])).toEqual({ novos: ['a@x.com', '@loja.com'] });
    expect(novosBloqueios('a@x.com; b@y.com', ['a@x.com'])).toEqual({ novos: ['b@y.com'] });
  });

  test('avisa o que está errado', () => {
    expect(novosBloqueios(' ; ', []).erro).toBe('Informe o e-mail (ou o domínio, começando com @).');
    expect(novosBloqueios('a@x.com; b@pm', []).erro).toBe('E-mail inválido: b@pm (confira o @ e o domínio).');
    expect(novosBloqueios('A@x.com', ['a@x.com']).erro).toBe('Este e-mail já está bloqueado.');
    expect(novosBloqueios('a@x.com; b@y.com', ['a@x.com', 'b@y.com']).erro).toBe('Todos já estão bloqueados.');
    const cheia = Array.from({ length: LIMITE_BLOQUEADOS }, (_, i) => `u${i}@x.com`);
    expect(novosBloqueios('novo@x.com', cheia).erro).toBe(`A lista aceita até ${LIMITE_BLOQUEADOS} bloqueios.`);
  });

  test('lê do banco limpo, sem repetir e em ordem; ignora item quebrado', () => {
    expect(bloqueadosDe(undefined)).toEqual([]);
    expect(bloqueadosDe({ itens: ['b@y.com', 3, null, ' A@X.com', 'a@x.com', ''] })).toEqual(['a@x.com', 'b@y.com']);
  });

  test('o motor bloqueia o mesmo que o portal aceita', () => {
    const ctx: Record<string, unknown> = {};
    runInNewContext(codigoDoMotor(), ctx);
    const bloqueado = ctx.emailBloqueado as (e: string[], l: string[]) => boolean;
    const { novos } = novosBloqueios('Fulano@X.com; @Loja.com', []);
    expect(bloqueado(['fulano@x.com'], novos)).toBe(true);
    expect(bloqueado(['vendas@loja.com'], novos)).toBe(true);
    expect(bloqueado(['outro@x.com'], novos)).toBe(false);
  });
});
