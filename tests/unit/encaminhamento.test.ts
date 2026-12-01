import { describe, expect, test } from 'vitest';
import { demandaVazia, type Demanda } from '../../src/domain/demanda';
import {
  abaDoEncaminhamento,
  abaDoPedido,
  novoEncaminhamento,
  planejarEncaminhamentos,
  resumoDaDemanda,
  saiDaTelaDaCia,
  venceHojeNaCia,
  type Encaminhamento,
  type StatusEnc,
} from '../../src/domain/encaminhamento';
import type { UnidadeId } from '../../src/domain/unidades';
import { situacaoDaDemanda } from '../../src/domain/situacao';

const HOJE = '2026-11-13';

function demanda(extra: Partial<Demanda> = {}): Demanda {
  return {
    ...demandaVazia(HOJE),
    saida: 'Escolta',
    categoria: 'Escoltas',
    id: '10',
    numero: 10,
    status: 'em_aberto',
    ...extra,
  };
}

function enc(unidadeId: UnidadeId, status: StatusEnc = 'novo', d: Demanda = demanda()): Encaminhamento {
  return { ...novoEncaminhamento(d.id, unidadeId, resumoDaDemanda(d)), id: `${d.id}_${unidadeId}`, status };
}

describe('resumoDaDemanda', () => {
  test('sem prazo da Cia, usa o prazo do CPA', () => {
    expect(resumoDaDemanda(demanda({ prazoCPA: '2026-11-20' })).prazoCia).toBe('2026-11-20');
    expect(resumoDaDemanda(demanda({ prazoCPA: '2026-11-20', prazoCia: '2026-11-18' })).prazoCia).toBe('2026-11-18');
  });

  test('PDF da demanda vai para a Cia; sem PDF, nada', () => {
    expect(resumoDaDemanda(demanda({ arquivoId: 'a1', arquivoNome: 'Ofício.pdf' }))).toMatchObject({ arquivoId: 'a1', arquivoNome: 'Ofício.pdf' });
    expect(resumoDaDemanda(demanda({}))).not.toHaveProperty('arquivoId');
  });

  test('demanda com PDF: editar sem mudar o resumo não reenvia para as Cias', () => {
    const d = demanda({ destinos: ['1cia'], arquivoId: 'a1', arquivoNome: 'Ofício.pdf' });
    const existentes = [enc('1cia', 'novo', d)];
    expect(planejarEncaminhamentos(d, existentes).atualizarResumo).toEqual([]);
  });
});

describe('planejarEncaminhamentos', () => {
  test('demanda nova: cria um por Cia, ignorando destinos só de registro', () => {
    const plano = planejarEncaminhamentos(demanda({ destinos: ['1cia', 'ft', 'p2'] }), []);
    expect(plano).toEqual({ criar: ['1cia', 'ft'], cancelar: [], reativar: [], atualizarResumo: [] });
  });

  test('TODAS cria para as 7', () => {
    expect(planejarEncaminhamentos(demanda({ destinos: ['TODAS'] }), []).criar).toHaveLength(7);
  });

  test('troca de Cia: a que saiu é cancelada e a que entrou é criada', () => {
    const plano = planejarEncaminhamentos(demanda({ destinos: ['3cia'] }), [enc('1cia')]);
    expect(plano.criar).toEqual(['3cia']);
    expect(plano.cancelar).toEqual(['10_1cia']);
  });

  test('Cia que volta é reativada, e cancelada não é cancelada de novo', () => {
    const plano = planejarEncaminhamentos(demanda({ destinos: ['1cia'] }), [enc('1cia', 'cancelado'), enc('2cia', 'cancelado')]);
    expect(plano.reativar).toEqual(['10_1cia']);
    expect(plano.cancelar).toEqual([]);
    expect(plano.criar).toEqual([]);
  });

  test('mudança de assunto ou prazo é copiada para quem continua', () => {
    const existentes = [enc('1cia', 'respondido'), enc('2cia')];
    const nova = demanda({ destinos: ['1cia', '2cia'], saida: 'Escolta alterada' });
    expect(planejarEncaminhamentos(nova, existentes).atualizarResumo).toEqual(['10_1cia', '10_2cia']);
    expect(planejarEncaminhamentos(demanda({ destinos: ['1cia', '2cia'] }), existentes).atualizarResumo).toEqual([]);
  });
});

describe('visão da Cia', () => {
  test('"vence hoje" só para demanda ainda ativa na Cia com prazo hoje', () => {
    expect(venceHojeNaCia({ status: 'visualizado', prazoCia: HOJE }, HOJE)).toBe(true);
    expect(venceHojeNaCia({ status: 'novo', prazoCia: '2026-11-14' }, HOJE)).toBe(false);
    expect(venceHojeNaCia({ status: 'aceito', prazoCia: HOJE }, HOJE)).toBe(false);
    expect(venceHojeNaCia({ status: 'novo', prazoCia: '' }, HOJE)).toBe(false);
  });

  test('aba de cada status na tela da Cia', () => {
    // Demanda recebida fica em Pendentes (a Cia cumpre até o prazo), inclusive as antigas já respondidas.
    for (const s of ['novo', 'visualizado', 'em_andamento', 'respondido', 'devolvido'] as const) {
      expect(abaDoEncaminhamento(s)).toBe('pendentes');
    }
    // Solicitação de efetivo e EAP seguem a mesma ideia (sem Finalizadas).
    expect(abaDoPedido(false)).toBe('pendentes');
    expect(abaDoPedido(true)).toBe('respondidas');
    expect(abaDoEncaminhamento('aceito')).toBe('finalizadas');
    expect(abaDoEncaminhamento('cancelado')).toBe(null);
  });
});

describe('situação não depende das Cias (a P/3 não espera resposta)', () => {
  test('Cia com prazo vencido e sem resposta não muda a situação: só o prazo do CPA conta', () => {
    const d = demanda({ destinos: ['1cia', '2cia'], prazoCPA: '2026-11-20', prazoCia: '2026-11-12' });
    expect(situacaoDaDemanda(d, HOJE)).toBe('em_aberto');
    expect(situacaoDaDemanda({ ...d, prazoCPA: HOJE }, HOJE)).toBe('vence_hoje');
    expect(situacaoDaDemanda({ ...d, prazoCPA: '2026-11-12' }, HOJE)).toBe('atrasado');
    expect(situacaoDaDemanda({ ...d, status: 'concluido', prazoCPA: '2026-11-12' }, HOJE)).toBe('concluido');
  });
});

describe('saiDaTelaDaCia (limpeza automática da tela da Cia)', () => {
  const HOJE = '2026-11-14';
  const em = (iso: string) => ({ toDate: () => new Date(`${iso}T15:00:00`) });

  test('com prazo: sai um dia depois do prazo, qualquer que seja o status', () => {
    for (const status of ['novo', 'visualizado', 'respondido', 'aceito', 'cancelado'] as const) {
      expect(saiDaTelaDaCia({ status, prazoCia: '2026-11-13' }, HOJE)).toBe(true);
      expect(saiDaTelaDaCia({ status, prazoCia: '2026-11-14' }, HOJE)).toBe(false);
      expect(saiDaTelaDaCia({ status, prazoCia: '2026-11-20' }, HOJE)).toBe(false);
    }
  });

  test('sem prazo: fica até a P/3 finalizar e sai no dia seguinte', () => {
    expect(saiDaTelaDaCia({ status: 'visualizado', prazoCia: '', atualizadoEm: em('2026-10-01') }, HOJE)).toBe(false);
    expect(saiDaTelaDaCia({ status: 'aceito', prazoCia: '', atualizadoEm: em('2026-11-13') }, HOJE)).toBe(true);
    expect(saiDaTelaDaCia({ status: 'aceito', prazoCia: '', atualizadoEm: em('2026-11-14') }, HOJE)).toBe(false);
    expect(saiDaTelaDaCia({ status: 'aceito', prazoCia: '', atualizadoEm: null }, HOJE)).toBe(false);
  });
});
