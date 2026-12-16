import { describe, expect, test } from 'vitest';
import { etapasLentas, haQuanto, medidores, nivelGeral, nivelPorPct, type SaudeMotor } from '../../src/domain/saude';
import { hojeISO } from '../../src/domain/datas';

const MIN = 60 * 1000;
const agora = new Date(2026, 11, 15, 12, 0).getTime();
const hoje = hojeISO(new Date(agora));
const base = (extra: Partial<SaudeMotor> = {}): SaudeMotor => ({
  versao: '2026-12-15',
  ultimaRodada: { em: new Date(agora - 3 * MIN).toISOString(), origem: 'gatilho', ms: 30 * 1000, etapas: { 'E-mails': 12000, Demandas: 3000, QAP: 8000 } },
  erros: {},
  dia: { dia: hoje, ms: 40 * MIN, msGatilho: 30 * MIN, rodadas: 70, portal: 10 },
  pedidosNaHora: 12,
  limitePedidosHora: 120,
  emailsRestantes: 80,
  drive: { usado: 6e9, limite: 15e9, lidoEm: agora - 20 * MIN },
  ...extra,
});
const por = (s: SaudeMotor, a = agora) => Object.fromEntries(medidores(s, a).map((m) => [m.id, m]));

describe('saúde do portal', () => {
  test('níveis: até 70% verde, até 90% amarelo, acima vermelho', () => {
    expect([0, 69, 70, 89, 90, 100].map(nivelPorPct)).toEqual(['ok', 'ok', 'atencao', 'atencao', 'critico', 'critico']);
  });

  test('tudo normal: 7 medidores, cota pelos gatilhos (sem as rodadas do portal)', () => {
    const m = por(base());
    expect(Object.keys(m)).toEqual(['ultima', 'tempo', 'duracao', 'pedidos', 'emails', 'drive', 'erros']);
    expect(m.tempo).toMatchObject({ pct: 33, nivel: 'ok', valor: '30,0 min de 90 min' });
    expect(m.tempo.detalhe).toContain('40,0 min');
    expect(m.duracao).toMatchObject({ pct: 8, nivel: 'ok' });
    expect(m.duracao.detalhe).toContain('E-mails (12,0 s)');
    expect(m.emails).toMatchObject({ valor: '80 de 100', pct: 20 });
    expect(m.drive).toMatchObject({ valor: '6,0 GB de 15,0 GB', pct: 40 });
    expect(m.ultima).toMatchObject({ valor: 'há 3 min', nivel: 'ok' });
    expect(nivelGeral(medidores(base(), agora))).toBe('ok');
  });

  test('perto e acima dos limites; erro de etapa fica vermelho', () => {
    const m = por(base({ dia: { dia: hoje, ms: 85 * MIN, msGatilho: 85 * MIN, rodadas: 150, portal: 0 }, drive: { usado: 11e9, limite: 15e9, lidoEm: agora }, erros: { Escoltas: 'cota' } }));
    expect(m.tempo.nivel).toBe('critico');
    expect(m.drive.nivel).toBe('atencao');
    expect(m.erros).toMatchObject({ nivel: 'critico', valor: '1 etapa(s)', detalhe: 'Escoltas: cota' });
  });

  test('motor parado: amarelo depois de 15 min e vermelho depois de 30 min sem rodada', () => {
    expect(por(base(), agora + 13 * MIN).ultima.nivel).toBe('atencao');
    expect(por(base(), agora + 28 * MIN).ultima.nivel).toBe('critico');
    expect(nivelGeral(medidores(base(), agora + 28 * MIN))).toBe('critico');
  });

  test('madrugada: gatilho a cada 1h30 não é motor parado', () => {
    const tres = new Date(2026, 11, 15, 3, 0).getTime();
    const b = base({ ultimaRodada: { em: new Date(tres - 80 * MIN).toISOString(), origem: 'gatilho', ms: 1000 } });
    expect(por(b, tres).ultima).toMatchObject({ nivel: 'ok', detalhe: expect.stringContaining('1h30') });
    expect(por(b, tres + 30 * MIN).ultima.nivel).toBe('atencao');
    expect(por(b, tres + 50 * MIN).ultima.nivel).toBe('critico');
  });

  test('dia novo sem rodada conta zero; dados que faltam aparecem sem nível', () => {
    expect(por(base({ dia: { dia: '2000-01-01', ms: 99 * MIN, rodadas: 1, portal: 0 } })).tempo).toMatchObject({ pct: 0, nivel: 'ok' });
    const vazio = por({});
    expect(vazio.ultima.nivel).toBe('sem-dado');
    expect(vazio.drive.nivel).toBe('sem-dado');
    expect(vazio.emails.nivel).toBe('sem-dado');
    expect(vazio.erros.nivel).toBe('sem-dado');
    // conta com cota maior que 100 (Workspace): o limite acompanha
    expect(por(base({ emailsRestantes: 1500 })).emails).toMatchObject({ valor: '1500 de 1500', pct: 0 });
  });

  test('etapas mais lentas e "há quanto"', () => {
    expect(etapasLentas(base(), 2).map((e) => e.nome)).toEqual(['E-mails', 'QAP']);
    expect([30 * 1000, 5 * MIN, 125 * MIN, 50 * 60 * MIN].map(haQuanto)).toEqual(['agora há pouco', 'há 5 min', 'há 2 h 5 min', 'há 2 dia(s)']);
  });
});
