import { describe, expect, test } from 'vitest';
import { diasEntre, somarDias } from '../../src/domain/datas';
import { demandaVazia, type Demanda } from '../../src/domain/demanda';
import { montarPainel } from '../../src/domain/painel';

const HOJE = '2026-11-13';

function demanda(numero: number, extra: Partial<Demanda> = {}): Demanda {
  return { ...demandaVazia(HOJE), saida: `D${numero}`, id: String(numero), numero, status: 'em_aberto', ...extra };
}

describe('datas do painel', () => {
  test('somar dias atravessa mês e ano; diferença em dias', () => {
    expect(somarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(diasEntre(HOJE, '2026-11-16')).toBe(3);
    expect(diasEntre(HOJE, '2026-11-12')).toBe(-1);
  });
});

describe('montarPainel', () => {
  const atrasada = demanda(1, { prazoCPA: '2026-11-10' });
  const hoje = demanda(2, { prazoCPA: HOJE });
  const em2dias = demanda(3, { prazoCPA: '2026-11-15', prazoCia: '2026-11-14', destinos: ['1cia', '2cia'] });
  const em10dias = demanda(4, { prazoCPA: '2026-11-23' });
  const ciaAtrasada = demanda(5, { prazoCPA: '2026-11-30', prazoCia: '2026-11-11', destinos: ['3cia'] });
  const p = montarPainel([atrasada, hoje, em2dias, em10dias, ciaAtrasada], HOJE);

  test('contadores do topo (Cia com prazo vencido não conta como atraso)', () => {
    expect(p).toEqual(expect.objectContaining({ atrasadas: 1, venceHoje: 1, proximos3: 1 }));
    expect(p).not.toHaveProperty('ciasAtrasadas');
  });

  test('próximos prazos em ordem de data, só de hoje em diante, com o prazo da Cia', () => {
    expect(p.proximosPrazos.map((x) => `${x.numero}-${x.tipo}-${x.dias}`)).toEqual([
      '2-CPA-0',
      '3-Cia-1',
      '3-CPA-2',
      '4-CPA-10',
      '5-CPA-17',
    ]);
  });
});
