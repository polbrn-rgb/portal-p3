import { describe, expect, test } from 'vitest';
import {
  alternarSalaDaCia,
  destinosDaP3,
  filtrarPlanilhas,
  normalizarLinkPlanilha,
  rotulosDestinos,
  validarPlanilha,
  type Planilha,
} from '../../src/domain/planilhas';

const ID = '1cY1jbA7AGNLN66tTqH0CyuwHe9X-Xz_DVdcv0xWjado';

describe('normalizarLinkPlanilha', () => {
  test('planilha do Google: tira o resto do link e mantém a aba (gid)', () => {
    expect(normalizarLinkPlanilha(`  https://docs.google.com/spreadsheets/d/${ID}/edit?gid=89920111#gid=89920111 `)).toBe(
      `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=89920111`,
    );
    expect(normalizarLinkPlanilha(`https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing`)).toBe(`https://docs.google.com/spreadsheets/d/${ID}/edit`);
    expect(normalizarLinkPlanilha(`https://docs.google.com/spreadsheets/u/0/d/${ID}/edit`)).toBe(`https://docs.google.com/spreadsheets/d/${ID}/edit`);
  });

  test('arquivo do Drive (ex.: .xlsx)', () => {
    expect(normalizarLinkPlanilha(`https://drive.google.com/file/d/${ID}/view?usp=drive_link`)).toBe(`https://drive.google.com/file/d/${ID}/view`);
  });

  test('recusa o que não é planilha do Google', () => {
    for (const l of ['', 'planilha', `http://docs.google.com/spreadsheets/d/${ID}`, `https://docs.google.com/document/d/${ID}/edit`, 'https://exemplo.com/d/abcdefghijkl', 'https://docs.google.com/spreadsheets/']) {
      expect(normalizarLinkPlanilha(l)).toBeNull();
    }
  });
});

test('validarPlanilha', () => {
  expect(validarPlanilha('  ', '')).toEqual({ nome: 'Informe o nome da planilha.', link: 'Cole o link da planilha.' });
  expect(validarPlanilha('x'.repeat(121), 'abc').link).toMatch(/planilha do Google/);
  expect(validarPlanilha('x'.repeat(121), 'abc').nome).toMatch(/120/);
  expect(validarPlanilha('Viaturas', `https://docs.google.com/spreadsheets/d/${ID}/edit`)).toEqual({});
});

test('destinosDaP3: ordem da tela e tira a Sala da Cia que deixou de receber', () => {
  expect(destinosDaP3(['sala', 'ft', '1cia'], ['1cia', 'ft', 'sala-1cia', 'sala-ft'])).toEqual(['1cia', 'ft', 'sala', 'sala-1cia', 'sala-ft']);
  expect(destinosDaP3(['1cia'], ['1cia', 'ft', 'sala-1cia', 'sala-ft'])).toEqual(['1cia', 'sala-1cia']);
  expect(destinosDaP3([])).toEqual([]);
});

test('alternarSalaDaCia mexe só na Sala da Cia', () => {
  expect(alternarSalaDaCia(['1cia', '2cia'], '2cia', true)).toEqual(['1cia', '2cia', 'sala-2cia']);
  expect(alternarSalaDaCia(['1cia', '2cia', 'sala-2cia', 'sala-1cia'], '2cia', false)).toEqual(['1cia', '2cia', 'sala-1cia']);
  expect(alternarSalaDaCia(['sala-2cia'], '2cia', true)).toEqual(['sala-2cia']);
});

test('rotulosDestinos', () => {
  expect(rotulosDestinos(['1cia', 'ft', 'sala', 'sala-3cia'])).toEqual(['1ª CIA', 'CIA FT', 'Sala de Operações do Batalhão', 'Sala de Operações 3ª CIA']);
});

test('filtrarPlanilhas: ordem alfabética e busca sem acento', () => {
  const p = (nome: string): Planilha => ({ id: nome, nome, url: '', dono: 'p3', destinos: [], criadoPor: '' });
  const lista = [p('Viaturas'), p('Efetivo diário'), p('Operação Verão')];
  expect(filtrarPlanilhas(lista, '').map((x) => x.nome)).toEqual(['Efetivo diário', 'Operação Verão', 'Viaturas']);
  expect(filtrarPlanilhas(lista, 'OPERACAO').map((x) => x.nome)).toEqual(['Operação Verão']);
});
