import { describe, expect, test } from 'vitest';
import {
  CIAS_SICOORDOP,
  diasComErro,
  diasDoPeriodo,
  erroDoPeriodo,
  GPS_SICOORDOP,
  mapaVazio,
  montarLancamento,
  OPERACOES_SICOORDOP,
  semEspeciais,
  validarMapa,
  type DadosMapa,
} from '../../src/domain/mapaForca';

const impacto = (parte: Partial<DadosMapa> = {}): DadosMapa => ({
  ...mapaVazio(),
  operacao: 'IMPACTO',
  qtd: { ten: '2', sgt: '20', cbsd: '145', vtr4: '60', bcm: '' },
  qtdCop: '167',
  locais: 'Área do Batalhão\n\n  Av. São João, 1º  ',
  ...parte,
});

describe('Mapa Força', () => {
  test('listas iguais às do SICOORDOP', () => {
    expect(OPERACOES_SICOORDOP).toHaveLength(82);
    expect(OPERACOES_SICOORDOP).toContain('ESCOLTA E/OU PROTECAO DE AUTORIDADES E/OU PUBLICO');
    expect(CIAS_SICOORDOP.map(([v]) => v)).toEqual(['N/A', '1.CIA', '2.CIA', '3.CIA', '4.CIA', '5.CIA', '6.CIA', '7.CIA', 'CIA FT']);
    expect(GPS_SICOORDOP.slice(7, 9)).toEqual([['7.GP', '7ª GP'], ['1.Pel', '1ª Pel']]);
  });

  test('sem acento, Ç, ponto nem caractere especial (o SICOORDOP não grava)', () => {
    expect(semEspeciais(' Praça da Sé, nº 1.  ')).toBe('PRACA DA SE N 1');
  });

  test('período: dia a dia, no máximo 31 dias, final não pode ser antes', () => {
    expect(diasDoPeriodo('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(erroDoPeriodo('2026-12-02', '2026-12-01')).toMatch(/não pode ser antes/);
    expect(erroDoPeriodo('2026-12-01', '2026-12-31')).toBe('');
    expect(erroDoPeriodo('2026-12-01', '2027-01-01')).toMatch(/No máximo 31/);
  });

  test('confere como o SICOORDOP: operação da lista, horário, quantidades, COP e local', () => {
    expect(validarMapa(impacto())).toEqual({});
    expect(Object.keys(validarMapa({ ...mapaVazio(), termino: '00:00', qtd: { bcm: '1,5' } })).sort()).toEqual(['horario', 'locais', 'operacao', 'qtd', 'qtdCop']);
    expect(validarMapa(impacto({ operacao: 'impacto' })).operacao).toBeDefined();
    // Sem COP: motivo obrigatório. Menos COP que o efetivo (167): observação obrigatória.
    expect(validarMapa(impacto({ cop: false, qtdCop: '0' }))).toMatchObject({ motivoCop: expect.any(String), obsCop: expect.stringContaining('167') });
    expect(validarMapa(impacto({ cop: false, qtdCop: '0', motivoCop: 'pane', obsCop: 'sem equipamento' }))).toEqual({});
    expect(validarMapa(impacto({ qtd: { cbsd: '10' }, qtdCop: '10' }))).toEqual({});
  });

  test('cada dia usa o padrão, menos os dias diferentes; vai com os campos do formulário do SICOORDOP', () => {
    const l = { de: '2026-12-21', ate: '2026-12-23', padrao: impacto(), diferentes: { '2026-12-22': impacto({ cia: '2.CIA', qtd: { cbsd: '80' }, cop: false, qtdCop: '0', motivoCop: 'Câmeras em manutenção', obsCop: 'idem.' }) } };
    const [d1, d2, d3] = montarLancamento(l);
    expect(d1.campos).toMatchObject({ batalhao: '8.BPM/M', subunidade1: 'N/A', subunidade2: 'N/A', operacao: 'IMPACTO', cidade: 'SAO PAULO' });
    expect(d1.campos).toMatchObject({ dt_inicio: '2026-12-21', hr_inicio: '00:00', dt_fim: '2026-12-21', hr_fim: '23:59', ten: '2', cbsd: '145', bcm: '', cel: '' });
    expect(d1.campos).toMatchObject({ cop_camera: 'SIM', cop_qtd: '167', cop_motivo: '', cop_obs: '', "b'": 'Enviar' });
    expect(d1.locais).toEqual([
      { logradouro: 'AREA DO BATALHAO', d1: '2026-12-21', h1: '00:00', d2: '2026-12-21', h2: '23:59' },
      { logradouro: 'AV SAO JOAO 1', d1: '2026-12-21', h1: '00:00', d2: '2026-12-21', h2: '23:59' },
    ]);
    expect(d2.campos).toMatchObject({ subunidade1: '2.CIA', cbsd: '80', ten: '', cop_camera: 'NAO', cop_qtd: '0', cop_motivo: 'CAMERAS EM MANUTENCAO', cop_obs: 'IDEM' });
    expect(d3.campos).toEqual({ ...d1.campos, dt_inicio: '2026-12-23', dt_fim: '2026-12-23' });
    expect(diasComErro({ ...l, diferentes: { '2026-12-23': impacto({ locais: '' }) } })).toEqual(['2026-12-23']);
  });
});
