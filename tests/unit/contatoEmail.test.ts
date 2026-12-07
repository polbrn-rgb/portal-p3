import { describe, expect, test } from 'vitest';
import { adicionarEndereco, contatosDe, emailsDoContato, normalizarContato, validarContato } from '../../src/domain/contatoEmail';

describe('e-mails cadastrados', () => {
  const cpa = { id: 'a', nome: 'CPA M-11', email: 'cpam11@policiamilitar.sp.gov.br' };

  test('validação: nome e e-mail obrigatórios; e-mail válido e sem repetir', () => {
    expect(validarContato({ nome: 'CPA', email: 'cpa@pm.sp.gov.br' })).toEqual({});
    expect(validarContato({ nome: ' ', email: '' })).toEqual({ nome: expect.any(String), email: 'Informe o e-mail.' });
    expect(validarContato({ nome: 'X', email: 'cpa@pm' })).toHaveProperty('email', 'E-mail inválido (confira o @ e o domínio).');
    expect(validarContato({ nome: 'X', email: 'cpa pm@x.com' })).toHaveProperty('email');
    expect(validarContato({ nome: 'X', email: ' CPAM11@policiamilitar.sp.gov.br ' }, [cpa])).toHaveProperty('email', 'Este e-mail já está cadastrado.');
  });

  test('grava limpo (e-mail em minúsculas) e lê em ordem alfabética, ignorando item quebrado', () => {
    expect(normalizarContato({ id: 'x', nome: ' Sala ', email: ' SALA@PM.SP.GOV.BR ' })).toEqual({ id: 'x', nome: 'Sala', email: 'sala@pm.sp.gov.br' });
    expect(contatosDe(undefined)).toEqual([]);
    const b = { id: 'b', nome: 'Batalhão', email: 'b@x.com' };
    expect(contatosDe({ itens: [cpa, null, { id: 'c' }, b] })).toEqual([b, cpa]);
  });

  test('escolher da lista acrescenta no campo, sem repetir e sem estragar o que foi digitado', () => {
    expect(adicionarEndereco('', 'a@x.com')).toBe('a@x.com');
    expect(adicionarEndereco('b@y.com', 'a@x.com')).toBe('b@y.com, a@x.com');
    expect(adicionarEndereco('b@y.com, ', 'a@x.com')).toBe('b@y.com, a@x.com');
    expect(adicionarEndereco('A@x.com; b@y.com', 'a@x.com')).toBe('A@x.com; b@y.com');
  });

  test('vários e-mails no mesmo cadastro, separados por ";"', () => {
    const grupo = { id: 'g', nome: 'Cmts de Cia', email: ' A@x.com ;b@y.com; ; a@x.com ' };
    expect(emailsDoContato(grupo)).toEqual(['a@x.com', 'b@y.com']);
    expect(validarContato(grupo)).toEqual({});
    expect(normalizarContato(grupo).email).toBe('a@x.com; b@y.com');
    expect(validarContato({ nome: 'X', email: 'a@x.com; b@pm' })).toEqual({ email: 'E-mail inválido: b@pm (confira o @ e o domínio).' });
    expect(validarContato({ nome: 'X', email: 'z@x.com; ' + cpa.email }, [cpa])).toEqual({ email: `Este e-mail já está cadastrado: ${cpa.email}.` });
    // Um e-mail que já está dentro de um cadastro com vários também conta como repetido.
    expect(validarContato({ nome: 'X', email: 'B@y.com' }, [normalizarContato(grupo)])).toHaveProperty('email', 'Este e-mail já está cadastrado.');
    // Escolher da lista: entram todos, sem repetir o que já está no campo.
    expect(adicionarEndereco('', 'a@x.com; b@y.com')).toBe('a@x.com, b@y.com');
    expect(adicionarEndereco('b@y.com', 'a@x.com; b@y.com')).toBe('b@y.com, a@x.com');
  });
});
