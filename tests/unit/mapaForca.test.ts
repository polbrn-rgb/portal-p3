import { describe, expect, test } from 'vitest';
import { diasComErro, diasDoPeriodo, erroDoPeriodo, limparLogradouro, mapaVazio, montarLancamento, validarMapa, type DadosMapa } from '../../src/domain/mapaForca';

const impacto = (parte: Partial<DadosMapa> = {}): DadosMapa => ({
  ...mapaVazio(),
  operacao: ' impacto ',
  qtd: { 'TEN PM': '2', 'CB/SD PM': '145', 'BCM': '' },
  qtdCop: '167',
  locais: 'Área do Batalhão\n\n  Av. São João, 1º  ',
  ...parte,
});

describe('Mapa Força', () => {
  test('logradouro sem acento, Ç, ponto nem caractere especial (o SICOORDOP não grava)', () => {
    expect(limparLogradouro(' Praça da Sé, nº 1.  ')).toBe('PRACA DA SE N 1');
  });

  test('período: dia a dia, no máximo 31 dias, final não pode ser antes', () => {
    expect(diasDoPeriodo('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(erroDoPeriodo('2026-12-02', '2026-12-01')).toMatch(/não pode ser antes/);
    expect(erroDoPeriodo('2026-12-01', '2026-12-31')).toBe('');
    expect(erroDoPeriodo('2026-12-01', '2027-01-01')).toMatch(/No máximo 31/);
  });

  test('confere operação, horário, quantidades, COP e local', () => {
    expect(validarMapa(impacto())).toEqual({});
    expect(Object.keys(validarMapa({ ...mapaVazio(), termino: '00:00', qtd: { BCM: '1,5' } })).sort()).toEqual(['horario', 'locais', 'operacao', 'qtd', 'qtdCop']);
    expect(validarMapa(impacto({ cop: false, qtdCop: '' }))).toEqual({});
  });

  test('cada dia usa o padrão, menos os dias diferentes; o que vai para o SICOORDOP já sai limpo', () => {
    const l = { de: '2026-12-21', ate: '2026-12-23', padrao: impacto(), diferentes: { '2026-12-22': impacto({ qtd: { 'CB/SD PM': '80' }, cop: false }) } };
    const [d1, d2, d3] = montarLancamento(l);
    expect(d1).toMatchObject({ data: '2026-12-21', operacao: 'IMPACTO', qtd: { 'TEN PM': 2, 'CB/SD PM': 145 }, qtdCop: 167, locais: ['AREA DO BATALHAO', 'AV SAO JOAO 1'] });
    expect(d2).toMatchObject({ data: '2026-12-22', qtd: { 'CB/SD PM': 80 }, cop: false, qtdCop: 0 });
    expect(d3.qtd).toEqual(d1.qtd);
    expect(diasComErro({ ...l, diferentes: { '2026-12-23': impacto({ locais: '' }) } })).toEqual(['2026-12-23']);
  });
});
