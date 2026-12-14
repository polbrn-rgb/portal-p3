import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { codigoDoMotor } from '../appsScript';
import {
  chaveMapa,
  CIAS_SICOORDOP,
  diasComErro,
  diasDoPeriodo,
  erroDoPeriodo,
  erroEnvioNumeros,
  GPS_SICOORDOP,
  mapaVazio,
  montarLancamento,
  numerosDoLog,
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

describe('Mapa Força: nºs dos mapas na planilha de resultado', () => {
  test('lê o resultado do favorito: só as linhas com ✅, data -> nº', () => {
    const log = [
      '✅ 01/12/2026: mapa nº 21628170',
      'Primeiro dia lançado (mapa nº 1)',
      '✅ 02/12/2026: mapa nº 21628178',
      '❌ 03/12/2026: o SICOORDOP respondeu 500. Parou aqui: 1 dia(s) seguinte(s) não foram lançados.',
      'Pronto: 2 dia(s) lançado(s).',
    ].join('\n');
    expect(numerosDoLog(log)).toEqual({ '2026-12-01': '21628170', '2026-12-02': '21628178' });
    expect(numerosDoLog('❌ 03/12/2026: mapa nº 21628190 não foi confirmado')).toEqual({});
    // Nº curto também vale (o filtro de 5+ dígitos perdia os nºs: o portal não enviava nada).
    expect(numerosDoLog('✅ 21/12/2026: mapa nº 1001')).toEqual({ '2026-12-21': '1001' });
  });

  test('chave da operação nos envios: só letra, número e _ (o motor grava "envios.CHAVE")', () => {
    expect(chaveMapa('ESCOLTA E/OU PROTECAO DE AUTORIDADES E/OU PUBLICO')).toBe('ESCOLTA_E_OU_PROTECAO_DE_AUTORIDADES_E_OU_PUBLICO');
    expect(OPERACOES_SICOORDOP.map(chaveMapa).filter((c) => !/^[A-Z][A-Z0-9_]*$/.test(c))).toEqual([]);
    expect(new Set(OPERACOES_SICOORDOP.map(chaveMapa)).size).toBe(OPERACOES_SICOORDOP.length);
  });

  test('só envia com link de Planilhas Google e com nºs', () => {
    const n = { '2026-12-01': '21628170' };
    expect(erroEnvioNumeros(null, n)).toMatch(/Cole o link/);
    expect(erroEnvioNumeros('https://drive.google.com/file/d/1YjjoA2AhIo0ofn8_48JwuqgDaw355lxX/view', n)).toMatch(/Salvar como Planilhas Google/);
    expect(erroEnvioNumeros('https://docs.google.com/spreadsheets/d/abcdefghijkl/edit', {})).toMatch(/Cole o resultado/);
    expect(erroEnvioNumeros('https://docs.google.com/spreadsheets/d/abcdefghijkl/edit', n)).toBe('');
  });

  // Motor (apps-script/MapaForca.gs) com uma planilha falsa: linha 1 = datas, linha 2 = nºs.
  function motor(abas: unknown[][][], envio: unknown, abre = true) {
    const ctx: Record<string, unknown> = {};
    runInNewContext(codigoDoMotor(), ctx);
    const gravado: { aba: number; l: number; c: number; v: unknown }[] = [];
    const respostas: unknown[] = [];
    // Data da planilha é Date do próprio Apps Script (no teste, do contexto do motor).
    const doMotor = (v: unknown) => (v instanceof Date ? runInNewContext(`new Date(${v.getTime()})`, ctx) : v);
    const sheets = abas.map((linhas, aba) => ({
      getLastColumn: () => linhas[0].length,
      getRange: (l: number, c: number, nl?: number, nc?: number) => ({
        getValues: () => linhas.slice(l - 1, l - 1 + (nl ?? 1)).map((r) => r.slice(c - 1, c - 1 + (nc ?? 1)).map(doMotor)),
        setValue: (v: unknown) => gravado.push({ aba, l, c, v }),
      }),
    }));
    ctx.obterDoc_ = () => (envio === undefined ? null : { envios: { IMPACTO: envio, BLOQUEIO: { ...pedido({}), status: 'gravado' } } });
    ctx.gravarSubcampos_ = (caminho: string, mapa: string, obj: unknown) => respostas.push([caminho, mapa, obj]);
    ctx.Utilities = { formatDate: (d: Date) => d.toISOString().slice(0, 10) };
    ctx.SpreadsheetApp = {
      openById: (id: string) => {
        if (!abre || id !== 'PLAN1') throw new Error('Exception: Service Spreadsheets failed');
        return { getSheets: () => sheets };
      },
    };
    (ctx.processarMapaForca_ as () => void)();
    return { gravado, respostas };
  }
  const dia = (d: number) => new Date(Date.UTC(2026, 11, d, 3));
  const pedido = (numeros: Record<string, string>) => ({ status: 'pedido', planilha: 'https://docs.google.com/spreadsheets/d/PLAN1/edit', numeros });

  test('grava na linha 2 embaixo da data, em qualquer aba, sem mudar célula preenchida', () => {
    const r = motor(
      [
        [['', 'NOV', dia(1)], ['', 'Nº PROTOCOLO - MAPA FORÇA', 999]],
        [['', 'OPMPOP IMPACTO 24H', dia(1), dia(2), dia(3), '04/12/2026'], ['', 'Nº PROTOCOLO - MAPA FORÇA', '', 21628178, 5, '']],
      ],
      pedido({ '2026-12-04': '21628190', '2026-12-02': '21628178', '2026-12-03': '21654734', '2026-12-09': '1', '2026-11-30': '2' }),
    );
    // 01/12 está na 1ª aba (com outro nº): o 1º lugar da data é o que vale, nada é gravado nele.
    expect(r.gravado).toEqual([{ aba: 1, l: 2, c: 6, v: 21628190 }]);
    const p = pedido({ '2026-12-04': '21628190', '2026-12-02': '21628178', '2026-12-03': '21654734', '2026-12-09': '1', '2026-11-30': '2' });
    // Só o envio pedido muda (o da outra operação já foi gravado), e o resto dele fica.
    expect(r.respostas).toEqual([
      ['config/mapaForca', 'envios', { IMPACTO: { ...p, status: 'gravado', resultado: '1 nº(s) gravado(s). Já estavam: 02/12. Com outro nº (não mudei): 03/12. Sem a data na linha 1: 30/11, 09/12.' } }],
    ]);
    expect(motor([[['', '', dia(1)], ['', '', 999]]], pedido({ '2026-12-01': '1' })).gravado).toEqual([]);
  });

  test('planilha que não abre (.xlsx ou sem acesso) vira erro para a P/3; sem pedido não faz nada', () => {
    const r = motor([], pedido({ '2026-12-01': '1' }), false);
    expect(r.gravado).toEqual([]);
    expect(r.respostas).toEqual([['config/mapaForca', 'envios', { IMPACTO: expect.objectContaining({ status: 'erro', resultado: expect.stringMatching(/Planilhas Google \(não \.xlsx\)/) }) }]]);
    expect(motor([], { ...pedido({}), status: 'gravado' }).respostas).toEqual([]);
    expect(motor([], undefined).respostas).toEqual([]);
  });
});
