import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { criarPastaDaDemanda, listarPastasExistentes } from '../../scripts/pastasDisco';

let base: string;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'servidorp3-'));
  mkdirSync(join(base, '2026', 'OPERAÇÕES', 'IMPACTO FORÇA TOTAL', '12- DEZEMBRO'), { recursive: true });
  writeFileSync(join(base, '2026', 'OPERAÇÕES', 'IMPACTO FORÇA TOTAL', '12- DEZEMBRO', 'oficio.pdf'), 'x');
  mkdirSync(join(base, '2026', 'PEDIDOS DE POLICIAMENTO', '1-JANEIRO'), { recursive: true });
  mkdirSync(join(base, '2026', 'PEDIDOS DE POLICIAMENTO', 'CORRIDAS'), { recursive: true });
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

const op = { categoria: 'Operações Policiais', dataEntrada: '2026-12-16', numero: 2151 };

describe('vigia: criar pasta no disco', () => {
  test('dentro da operação existente, no mês que já existe, sem mexer no resto', () => {
    const c = criarPastaDaDemanda(base, op, { modo: 'existente', pasta: 'IMPACTO FORÇA TOTAL', subpasta: 'Impacto' });
    expect(c).toBe(join(base, '2026', 'OPERAÇÕES', 'IMPACTO FORÇA TOTAL', '12- DEZEMBRO', '2151 - Impacto'));
    expect(existsSync(c)).toBe(true);
    expect(readdirSync(join(base, '2026', 'OPERAÇÕES', 'IMPACTO FORÇA TOTAL'))).toEqual(['12- DEZEMBRO']);
    expect(existsSync(join(base, '2026', 'OPERAÇÕES', 'IMPACTO FORÇA TOTAL', '12- DEZEMBRO', 'oficio.pdf'))).toBe(true);
  });

  test('operação nova em ano que ainda não tem pasta', () => {
    const c = criarPastaDaDemanda(base, { ...op, dataEntrada: '2027-01-05' }, { modo: 'nova', pasta: 'NATAL', subpasta: 'Natal' });
    expect(c).toBe(join(base, '2027', 'OPERAÇÕES', 'NATAL', '1 - JANEIRO', '2151 - Natal'));
    expect(existsSync(c)).toBe(true);
  });

  test('pedido de policiamento no mês existente; criar de novo não dá erro', () => {
    const d = { categoria: 'Pedidos de Policiamento', dataEntrada: '2026-01-10', numero: 7 };
    const p = { modo: 'mes' as const, pasta: '', subpasta: 'Corrida' };
    const c = criarPastaDaDemanda(base, d, p);
    expect(c).toBe(join(base, '2026', 'PEDIDOS DE POLICIAMENTO', '1-JANEIRO', '7 - Corrida'));
    expect(criarPastaDaDemanda(base, d, p)).toBe(c);
  });

  test('pasta existente que sumiu do servidor vira erro (não cria outra)', () => {
    expect(() => criarPastaDaDemanda(base, op, { modo: 'existente', pasta: 'APAGADA', subpasta: 'x' })).toThrow(/não existe mais/);
    expect(existsSync(join(base, '2026', 'OPERAÇÕES', 'APAGADA'))).toBe(false);
  });

  test('base inexistente vira erro', () => {
    expect(() => criarPastaDaDemanda(join(base, 'nada'), op, { modo: 'nova', pasta: 'X', subpasta: 'y' })).toThrow(/base/);
  });

  test('lista publicada para o portal', () => {
    expect(listarPastasExistentes(base, '2026')).toEqual({ 'OPERAÇÕES': ['IMPACTO FORÇA TOTAL'], 'PEDIDOS DE POLICIAMENTO': ['CORRIDAS'] });
    expect(listarPastasExistentes(base, '2030')).toEqual({ 'OPERAÇÕES': [], 'PEDIDOS DE POLICIAMENTO': [] });
  });
});
