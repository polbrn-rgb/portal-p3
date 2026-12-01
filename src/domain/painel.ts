import { diasEntre, somarDias } from './datas';
import type { Demanda } from './demanda';
import { situacaoDaDemanda } from './situacao';

export type Prazo = { demandaId: string; numero: number; saida: string; data: string; tipo: 'CPA' | 'Cia'; dias: number };

export type Painel = {
  atrasadas: number;
  venceHoje: number;
  proximos3: number;
  proximosPrazos: Prazo[];
};

/** Resumo para o painel da P/3, a partir das demandas abertas (a P/3 não espera resposta das Cias). */
export function montarPainel(abertas: readonly Demanda[], hoje: string): Painel {
  const daqui3 = somarDias(hoje, 3);
  const p: Painel = { atrasadas: 0, venceHoje: 0, proximos3: 0, proximosPrazos: [] };

  for (const d of abertas) {
    const s = situacaoDaDemanda(d, hoje);
    if (s === 'atrasado') p.atrasadas++;
    if (s === 'vence_hoje') p.venceHoje++;
    if (d.prazoCPA > hoje && d.prazoCPA <= daqui3) p.proximos3++;
    // Próximos prazos: o do CPA e o da Cia, de hoje em diante.
    if (d.prazoCPA && d.prazoCPA >= hoje) {
      p.proximosPrazos.push({ demandaId: d.id, numero: d.numero, saida: d.saida, data: d.prazoCPA, tipo: 'CPA', dias: diasEntre(hoje, d.prazoCPA) });
    }
    if (d.prazoCia && d.prazoCia >= hoje) {
      p.proximosPrazos.push({ demandaId: d.id, numero: d.numero, saida: d.saida, data: d.prazoCia, tipo: 'Cia', dias: diasEntre(hoje, d.prazoCia) });
    }
  }
  p.proximosPrazos.sort((a, b) => a.data.localeCompare(b.data) || a.numero - b.numero);
  p.proximosPrazos = p.proximosPrazos.slice(0, 10);

  return p;
}
