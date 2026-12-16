import { describe, expect, test } from 'vitest';
import {
  limparNomePasta,
  mesDaPasta,
  partesDoCaminho,
  pastaDoMes,
  pastasComNome,
  previaDoCaminho,
  sugerirPedido,
  validarPedido,
} from '../../src/domain/pastaServidor';

const op = { categoria: 'Operações Policiais', dataEntrada: '2026-12-16', numero: 2151 };
const ped = { categoria: 'Pedidos de Policiamento', dataEntrada: '2026-03-05', numero: 2152 };

describe('nome de pasta', () => {
  test('tira o que o Windows não aceita e ponto/espaço no fim', () => {
    expect(limparNomePasta(' Jogo: Corinthians x "SPFC" / 2026?.  ')).toBe('Jogo Corinthians x SPFC 2026');
    expect(limparNomePasta('a\tb\nc')).toBe('a b c');
    expect(limparNomePasta('x'.repeat(300))).toHaveLength(100);
  });

  test('sugestão vem do assunto: pasta em maiúsculas, subpasta como digitado', () => {
    expect(sugerirPedido('Operações Policiais', 'Impacto Força Total')).toEqual({ modo: 'nova', pasta: 'IMPACTO FORÇA TOTAL', subpasta: 'Impacto Força Total' });
    expect(sugerirPedido('Pedidos de Policiamento', 'Corrida').modo).toBe('mes');
  });
});

describe('pastas de mês', () => {
  test('reconhece as escritas usadas no servidor', () => {
    expect(mesDaPasta('1-JANEIRO')).toBe(1);
    expect(mesDaPasta('10 - OUTUBRO')).toBe(10);
    expect(mesDaPasta('11- NOVEMBRO')).toBe(11);
    expect(mesDaPasta('3 - MARÇO')).toBe(3);
    expect(mesDaPasta('CORINTHIANS')).toBeNull();
    expect(mesDaPasta('0. MANUAL DE PLANEJAMENTO')).toBeNull();
    expect(mesDaPasta('4º COPA FEMININA CERET')).toBeNull();
  });

  test('reaproveita a pasta do mês que existe; senão cria "N - MÊS"', () => {
    expect(pastaDoMes(['1-JANEIRO', '12-DEZEMBRO'], 12)).toBe('12-DEZEMBRO');
    expect(pastaDoMes(['11- NOVEMBRO'], 12)).toBe('12 - DEZEMBRO');
  });

  test('lista de pastas com nome deixa os meses de fora', () => {
    expect(pastasComNome(['2-FEVEREIRO', 'HILLSONG ZL JUL a DEZ', 'CORRIDAS'])).toEqual(['CORRIDAS', 'HILLSONG ZL JUL a DEZ']);
  });
});

describe('caminho', () => {
  test('operação existente: pasta, mês da data de entrada e nº - assunto', () => {
    expect(partesDoCaminho(op, { modo: 'existente', pasta: 'IMPACTO FORÇA TOTAL', subpasta: 'Impacto 16/12' }, ['11- NOVEMBRO', '12- DEZEMBRO']))
      .toEqual(['2026', 'OPERAÇÕES', 'IMPACTO FORÇA TOTAL', '12- DEZEMBRO', '2151 - Impacto 16 12']);
  });

  test('operação nova: pasta com o nome, mês novo', () => {
    expect(partesDoCaminho(op, { modo: 'nova', pasta: 'NATAL SEGURO', subpasta: 'Natal' }))
      .toEqual(['2026', 'OPERAÇÕES', 'NATAL SEGURO', '12 - DEZEMBRO', '2151 - Natal']);
  });

  test('pedido de policiamento só no mês', () => {
    expect(partesDoCaminho(ped, { modo: 'mes', pasta: '', subpasta: 'Corrida' }, ['3-MARÇO']))
      .toEqual(['2026', 'PEDIDOS DE POLICIAMENTO', '3-MARÇO', '2152 - Corrida']);
  });

  test('o ano sai da data de entrada (virada de ano)', () => {
    expect(partesDoCaminho({ ...op, dataEntrada: '2027-01-02' }, { modo: 'nova', pasta: 'X', subpasta: 'y' })[0]).toBe('2027');
  });

  test('categoria sem pasta e data vazia', () => {
    expect(() => partesDoCaminho({ ...op, categoria: 'RAC' }, { modo: 'nova', pasta: 'X', subpasta: 'y' })).toThrow();
    expect(previaDoCaminho({ ...op, dataEntrada: '' }, { modo: 'nova', pasta: 'X', subpasta: 'y' })).toBe('');
  });

  test('prévia antes do nº', () => {
    expect(previaDoCaminho({ categoria: op.categoria, dataEntrada: op.dataEntrada }, { modo: 'nova', pasta: 'X', subpasta: 'y' }))
      .toBe('2026\\OPERAÇÕES\\X\\12 - DEZEMBRO\\Nº - y');
  });
});

describe('validação', () => {
  test('exige nomes e pasta existente da lista', () => {
    expect(validarPedido({ modo: 'nova', pasta: ' ', subpasta: '' })).toEqual({ pasta: 'Informe o nome da pasta.', subpasta: 'Informe o nome da subpasta.' });
    expect(validarPedido({ modo: 'existente', pasta: 'OUTRA', subpasta: 'a' }, ['IMPACTO'])).toEqual({ pasta: 'Escolha uma pasta da lista.' });
    expect(validarPedido({ modo: 'existente', pasta: 'IMPACTO', subpasta: 'a' }, ['IMPACTO'])).toEqual({});
    expect(validarPedido({ modo: 'nova', pasta: '12 - DEZEMBRO', subpasta: 'a' }).pasta).toBeDefined();
    expect(validarPedido({ modo: 'mes', pasta: '', subpasta: 'a' })).toEqual({});
  });
});
