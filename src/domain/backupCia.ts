// Backup da Cia/FT: o numerador inteiro e toda a produção dos pelotões, num Excel só, no computador da Cia.
import { formatarData } from './datas';
import { ROTULO_STATUS_CIA, type DemandaCia } from './numeradorCia';
import { abasDaProducao, type AbaPlanilha, type Producao } from './producao';
import { UNIDADES, type UnidadeId } from './unidades';

const siglaDe = (u: UnidadeId) => UNIDADES.find((x) => x.id === u)?.sigla ?? u;

/** Numerador em ordem de número (ano, tipo de saída, sequência) + abas da produção de todo o período. */
export function abasDoBackupCia(unidade: UnidadeId, demandas: readonly DemandaCia[], producao: readonly Producao[]): AbaPlanilha[] {
  const daCia = demandas
    .filter((d) => d.unidadeId === unidade)
    .sort((a, b) => a.ano - b.ano || a.tipoSaida.localeCompare(b.tipoSaida) || a.sequencia - b.sequencia);
  const numerador: AbaPlanilha = {
    nome: 'Numerador',
    linhas: [
      ['Nº do documento', 'Data de entrada', 'Tipo de saída', 'Assunto', 'Origem', 'Nº da origem', 'Quem deu a ordem', 'Prazo', 'Responsável', 'Situação', 'Observação', 'Criado por'],
      ...daCia.map((d) => [
        d.numeroDocumento,
        formatarData(d.dataEntrada),
        d.tipoSaida,
        d.saida,
        d.origem,
        d.numeroOrigem,
        d.quemOrdenou,
        d.prazo ? formatarData(d.prazo) : '',
        d.responsavel,
        ROTULO_STATUS_CIA[d.status],
        d.observacao,
        d.criadoPor,
      ]),
    ],
  };
  // Os "Totais do mês" não servem para um período de vários meses: ficam de fora.
  const producaoAbas = abasDaProducao(producao, [unidade])
    .filter((a) => a.nome !== 'Totais do mês')
    .map((a) => ({ ...a, nome: `Produção - ${a.nome}` }));
  return [numerador, ...producaoAbas];
}

/** "Backup 1ª CIA 2026-12-01.xlsx" */
export function nomeBackupCia(unidade: UnidadeId, hoje: string): string {
  return `Backup ${siglaDe(unidade)} ${hoje}.xlsx`;
}
