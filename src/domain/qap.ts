// QAP - Quadro de Atividades do Policiamento (planilha diária do CPC/CPA-M11, uma aba por dia + Total).
//
// - Os itens que a produção já tinha (abordagens, prisões, drogas, AIT...) entram direto. Os que o QAP pede e a
//   produção não tinha (telefonemas, efetivo, acidentes, naturezas de ocorrência, disparos...) a Sala de Operações
//   da Cia lança no mesmo formulário, por pelotão, e ficam no documento `producaoQap/{mesmo id da produção}`.
//   Ficam num documento à parte porque as regras do banco avaliam no máximo 1000 expressões por gravação e o
//   lançamento da produção já está perto do limite.
// - O dia do QAP é o dia de serviço (o turno da noite conta no dia em que começou), como em toda a produção.
// - A Sala de Operações do batalhão confere quem lançou, compila, ajusta se precisar, escreve a mensagem e pede o
//   envio (`qapEnvios/{dia}`); o motor (Apps Script) preenche a aba do dia na planilha do mês e manda por e-mail.
import { formatarData, somarDias } from './datas';
import { pendencias, somarItens, totalDrogasKg, type Itens, type Producao, type Talao } from './producao';
import { UNIDADES, type UnidadeId } from './unidades';

export const EMAILS_QAP = ['8bpmmp3@policiamilitar.sp.gov.br', 'cpam11secop@policiamilitar.sp.gov.br'] as const;
export const BATALHAO_QAP = '8º BPM/M';

export const GRUPOS_QAP = [
  { id: 'atendimento', rotulo: 'QAP · Atendimento e efetivo' },
  { id: 'transito', rotulo: 'QAP · Trânsito' },
  { id: 'ocorrencias', rotulo: 'QAP · Ocorrências' },
  { id: 'crimes', rotulo: 'QAP · Crimes (nº de ocorrências)' },
  { id: 'disparos', rotulo: 'QAP · Disparos realizados por PM' },
] as const;
export type GrupoQap = (typeof GRUPOS_QAP)[number]['id'];

/** Itens do QAP que a produção não tinha. Todos inteiros. A ordem dos ids é a mesma das regras do banco. */
export const ITENS_QAP = [
  { id: 'telefonemas', rotulo: 'Telefonemas atendidos', grupo: 'atendimento' },
  { id: 'efetivo', rotulo: 'Efetivo empregado', grupo: 'atendimento' },
  { id: 'conducaoDp', rotulo: 'Condução a órgãos policiais', grupo: 'atendimento' },
  { id: 'auxilioPublico', rotulo: 'Ocorrências de auxílio ao público', grupo: 'atendimento' },
  { id: 'partos', rotulo: 'Partos realizados por PM', grupo: 'atendimento' },
  { id: 'auxilioGestante', rotulo: 'Auxílio a gestante', grupo: 'atendimento' },
  { id: 'conducaoHospital', rotulo: 'Condução a PS / hospital', grupo: 'atendimento' },
  { id: 'atropelamentos', rotulo: 'Atropelamentos', grupo: 'transito' },
  { id: 'vitimasAcidente', rotulo: 'Vítimas em acidentes de trânsito', grupo: 'transito' },
  { id: 'acidComVitima', rotulo: 'Acidentes de trânsito com vítimas', grupo: 'transito' },
  { id: 'acidSemVitima', rotulo: 'Acidentes de trânsito sem vítimas', grupo: 'transito' },
  { id: 'veiculosAutuados', rotulo: 'Veículos autuados', grupo: 'transito' },
  { id: 'condutoresFiscalizados', rotulo: 'Condutores fiscalizados', grupo: 'transito' },
  { id: 'condutoresAutuados', rotulo: 'Condutores autuados', grupo: 'transito' },
  { id: 'cnhRecolhidas', rotulo: 'CNH recolhidas', grupo: 'transito' },
  { id: 'bafometro', rotulo: 'Condutores submetidos ao bafômetro', grupo: 'transito' },
  { id: 'recusaBafometro', rotulo: 'Condutores que recusaram o bafômetro', grupo: 'transito' },
  { id: 'ai165', rotulo: 'AI confeccionados (art. 165 CTB)', grupo: 'transito' },
  { id: 'aiAmbiental', rotulo: 'Autos de infração ambiental', grupo: 'transito' },
  { id: 'incendio', rotulo: 'Incêndio', grupo: 'ocorrencias' },
  { id: 'salvamento', rotulo: 'Salvamento', grupo: 'ocorrencias' },
  { id: 'resgate', rotulo: 'Resgate', grupo: 'ocorrencias' },
  { id: 'lesao', rotulo: 'Lesão corporal', grupo: 'ocorrencias' },
  { id: 'embriaguez', rotulo: 'Embriaguez', grupo: 'ocorrencias' },
  { id: 'desinteligencia', rotulo: 'Desinteligências', grupo: 'ocorrencias' },
  { id: 'menoresSindicados', rotulo: 'Menores sindicados', grupo: 'ocorrencias' },
  { id: 'homicidios', rotulo: 'Homicídios dolosos (nº de vítimas)', grupo: 'crimes' },
  { id: 'traficoExCrack', rotulo: 'Tráfico de entorpecentes (exceto crack)', grupo: 'crimes' },
  { id: 'traficoCrack', rotulo: 'Tráfico de crack', grupo: 'crimes' },
  { id: 'porteExCrack', rotulo: 'Porte/uso de entorpecentes (exceto crack)', grupo: 'crimes' },
  { id: 'porteCrack', rotulo: 'Porte/uso de crack', grupo: 'crimes' },
  { id: 'estupros', rotulo: 'Estupros', grupo: 'crimes' },
  { id: 'furtoVeiculo', rotulo: 'Furto de veículos', grupo: 'crimes' },
  { id: 'furto', rotulo: 'Furto (exceto veículo)', grupo: 'crimes' },
  { id: 'rouboVeiculo', rotulo: 'Roubo de veículos', grupo: 'crimes' },
  { id: 'roubo', rotulo: 'Roubo (exceto veículo)', grupo: 'crimes' },
  { id: 'dispRevolver', rotulo: 'Revólver', grupo: 'disparos' },
  { id: 'dispPistola', rotulo: 'Pistola', grupo: 'disparos' },
  { id: 'dispCarabina', rotulo: 'Carabina', grupo: 'disparos' },
  { id: 'dispEspingarda', rotulo: 'Espingarda', grupo: 'disparos' },
  { id: 'dispFuzil', rotulo: 'Fuzil', grupo: 'disparos' },
  { id: 'dispMetralhadora', rotulo: 'Metralhadora', grupo: 'disparos' },
  { id: 'dispElastomero', rotulo: 'Arma com elastômero', grupo: 'disparos' },
  { id: 'dispTaser', rotulo: 'Taser', grupo: 'disparos' },
] as const satisfies readonly { id: string; rotulo: string; grupo: GrupoQap }[];

export type ItemQap = (typeof ITENS_QAP)[number]['id'];
export type ValoresQap = Record<ItemQap, number>;
export const IDS_QAP = ITENS_QAP.map((i) => i.id) as ItemQap[];

/** Relatos que o QAP pede por extenso (linhas 74 a 78 da aba do dia), cada um ligado aos itens que o exigem. */
export const RELATOS_QAP = [
  { id: 'parto', linha: 74, rotulo: 'Parto realizado por PM', quando: ['partos'], modelo: 'BOPM; BOPC; DP; PM (posto, nome, RE); parturiente (nome, RG); hospital.' },
  { id: 'revolver', linha: 75, rotulo: 'Disparo de revólver', quando: ['dispRevolver'], modelo: 'BOPM; BOPC; DP; PM (posto, nome, RE); quantidade de disparos; modelo e nº de série; arma da corporação/particular; de serviço/folga.' },
  { id: 'pistola', linha: 76, rotulo: 'Disparo de pistola', quando: ['dispPistola'], modelo: 'BOPM; BOPC; DP; PM (posto, nome, RE); quantidade de disparos; modelo e nº de série; arma da corporação/particular; de serviço/folga.' },
  { id: 'taser', linha: 77, rotulo: 'Disparo de taser', quando: ['dispTaser'], modelo: 'BOPM; BOPC; DP; PM (posto, nome, RE); quantidade de disparos; nº de série do taser.' },
  { id: 'trafico', linha: 78, rotulo: 'Tráfico de entorpecentes', quando: ['traficoExCrack', 'traficoCrack'], modelo: 'BOPM; BOPC; DP; quantidade (kg) e porções de cada droga.' },
] as const satisfies readonly { id: string; linha: number; rotulo: string; quando: readonly ItemQap[]; modelo: string }[];
export type RelatoId = (typeof RELATOS_QAP)[number]['id'];
export type RelatosQap = Record<RelatoId, string>;
export const LIMITE_RELATO = 1500;

export const valoresQapZerados = (): ValoresQap => Object.fromEntries(IDS_QAP.map((id) => [id, 0])) as ValoresQap;
export const relatosVazios = (): RelatosQap => Object.fromEntries(RELATOS_QAP.map((r) => [r.id, ''])) as RelatosQap;

/** O que veio do banco, com o que faltar zerado (item novo não quebra lançamento antigo). */
export function lerValoresQap(bruto: unknown): ValoresQap {
  const x = (bruto ?? {}) as Record<string, unknown>;
  const r = valoresQapZerados();
  for (const id of IDS_QAP) {
    const v = Number(x[id]);
    r[id] = Number.isInteger(v) && v >= 0 ? v : 0;
  }
  return r;
}

export function lerRelatos(bruto: unknown): RelatosQap {
  const x = (bruto ?? {}) as Record<string, unknown>;
  const r = relatosVazios();
  for (const k of RELATOS_QAP) r[k.id] = typeof x[k.id] === 'string' ? (x[k.id] as string).slice(0, LIMITE_RELATO) : '';
  return r;
}

/** O relato aparece no formulário quando algum item ligado a ele tem valor (ou já foi escrito). */
export function relatosPedidos(v: ValoresQap, relatos: RelatosQap): RelatoId[] {
  return RELATOS_QAP.filter((r) => r.quando.some((id) => v[id] > 0) || relatos[r.id].trim()).map((r) => r.id);
}

/** Conferências que não impedem salvar. */
export function avisosQap(v: ValoresQap, relatos: RelatosQap): string[] {
  const avisos: string[] = [];
  for (const r of RELATOS_QAP) {
    if (r.quando.some((id) => v[id] > 0) && !relatos[r.id].trim()) avisos.push(`Houve ${r.rotulo.toLowerCase()}: descreva no campo do relato.`);
  }
  if (v.vitimasAcidente > 0 && v.acidComVitima === 0 && v.atropelamentos === 0) avisos.push('Há vítimas de acidente: informe os acidentes com vítimas.');
  if (v.recusaBafometro > v.condutoresFiscalizados && v.condutoresFiscalizados > 0) avisos.push('Mais recusas do bafômetro do que condutores fiscalizados.');
  if (v.condutoresAutuados > v.condutoresFiscalizados && v.condutoresFiscalizados > 0) avisos.push('Mais condutores autuados do que fiscalizados.');
  return avisos;
}

/** Itens do QAP + relatos de um lançamento (o que fica em producaoQap). */
export type LancamentoQap = { id: string; unidadeId: UnidadeId; data: string; valores: ValoresQap; relatos: RelatosQap };

export function somarQap(lista: readonly { valores: ValoresQap }[]): ValoresQap {
  const r = valoresQapZerados();
  for (const l of lista) for (const id of IDS_QAP) r[id] += l.valores[id] ?? 0;
  return r;
}

// ---------- a planilha ----------

type Contexto = { itens: Itens; qap: ValoresQap; taloes: readonly Talao[] };
const FOGO: readonly ItemQap[] = ['dispRevolver', 'dispPistola', 'dispCarabina', 'dispEspingarda', 'dispFuzil', 'dispMetralhadora'];
const de = (id: ItemQap) => (c: Contexto) => c.qap[id];

/**
 * Cada linha da coluna "8M" da aba do dia e de onde vem o número. As linhas 17, 42 e 63 são separadores.
 * A planilha modelo foi conferida: as 31 abas e a Total têm o mesmo desenho.
 */
export const LINHAS_QAP: readonly { linha: number; rotulo: string; valor: (c: Contexto) => number; decimal?: boolean; origem: string }[] = [
  { linha: 8, rotulo: 'Quantidade de ocorrências atendidas', valor: (c) => c.itens.ocorrencias, origem: 'Ocorrências atendidas' },
  { linha: 9, rotulo: 'Quantidade de telefonemas atendidos', valor: de('telefonemas'), origem: 'QAP' },
  { linha: 10, rotulo: 'Efetivo empregado', valor: de('efetivo'), origem: 'QAP' },
  { linha: 11, rotulo: 'Condução a órgãos policiais', valor: de('conducaoDp'), origem: 'QAP' },
  { linha: 12, rotulo: 'Busca pessoal', valor: (c) => c.itens.pessoasAbordadas, origem: 'Pessoas abordadas' },
  { linha: 13, rotulo: 'Total de ocorrências de Auxílio ao Público', valor: de('auxilioPublico'), origem: 'QAP' },
  { linha: 14, rotulo: 'Partos realizados por PM', valor: de('partos'), origem: 'QAP' },
  { linha: 15, rotulo: 'Auxílio a gestante', valor: de('auxilioGestante'), origem: 'QAP' },
  { linha: 16, rotulo: 'Condução a PS / Hospital', valor: de('conducaoHospital'), origem: 'QAP' },
  { linha: 18, rotulo: 'Atropelamentos', valor: de('atropelamentos'), origem: 'QAP' },
  { linha: 19, rotulo: 'Vítimas em acidentes de trânsito', valor: de('vitimasAcidente'), origem: 'QAP' },
  { linha: 20, rotulo: 'Acid. trâns. com vítimas', valor: de('acidComVitima'), origem: 'QAP' },
  { linha: 21, rotulo: 'Acid. trâns. sem vítimas', valor: de('acidSemVitima'), origem: 'QAP' },
  { linha: 22, rotulo: 'Veículos autuados', valor: de('veiculosAutuados'), origem: 'QAP' },
  {
    linha: 23,
    rotulo: 'Veículos recolhidos',
    valor: (c) => c.itens.carrosRemovidos + c.itens.motosRemovidas + c.itens.caminhoesRemovidos + c.itens.bikeRem + c.itens.cicloRem + c.itens.autoRem,
    origem: 'Carros, motos, caminhões, bicicletas elétricas, ciclomotores e autopropelidos removidos',
  },
  { linha: 24, rotulo: 'Condutores fiscalizados', valor: de('condutoresFiscalizados'), origem: 'QAP' },
  { linha: 25, rotulo: 'Condutores autuados', valor: de('condutoresAutuados'), origem: 'QAP' },
  { linha: 26, rotulo: 'CNH recolhidas', valor: de('cnhRecolhidas'), origem: 'QAP' },
  { linha: 27, rotulo: 'Condutores submetidos ao teste BAFÔMETRO', valor: de('bafometro'), origem: 'QAP' },
  { linha: 28, rotulo: 'Condutores que recusaram ao teste BAFÔMETRO', valor: de('recusaBafometro'), origem: 'QAP' },
  {
    linha: 29,
    rotulo: 'Quantidade de flagrantes (art. 306 CTB)',
    valor: (c) => c.taloes.filter((t) => t.natureza === 'embriaguez').length,
    origem: 'Flagrantes com natureza "Embriaguez ao volante"',
  },
  { linha: 30, rotulo: 'Nº de AI confeccionados (art. 165 CTB)', valor: de('ai165'), origem: 'QAP' },
  { linha: 31, rotulo: 'Autos de infração de trânsito urbano', valor: (c) => c.itens.ait + c.itens.ai, origem: 'AIT (CET) + AI (DETRAN)' },
  { linha: 32, rotulo: 'Autos de infração de trânsito rodoviário', valor: () => 0, origem: 'Sempre 0 (área urbana); ajuste aqui se houver' },
  { linha: 33, rotulo: 'Autos de infração ambiental', valor: de('aiAmbiental'), origem: 'QAP' },
  { linha: 34, rotulo: 'Incêndio', valor: de('incendio'), origem: 'QAP' },
  { linha: 35, rotulo: 'Salvamento', valor: de('salvamento'), origem: 'QAP' },
  { linha: 36, rotulo: 'Resgate', valor: de('resgate'), origem: 'QAP' },
  { linha: 37, rotulo: 'Lesão corporal', valor: de('lesao'), origem: 'QAP' },
  { linha: 38, rotulo: 'Embriaguez', valor: de('embriaguez'), origem: 'QAP' },
  { linha: 39, rotulo: 'Desinteligências', valor: de('desinteligencia'), origem: 'QAP' },
  { linha: 40, rotulo: 'Atos infracionais', valor: (c) => c.itens.atosInfracionais, origem: 'Atos infracionais' },
  { linha: 41, rotulo: 'Menores Sindicados', valor: de('menoresSindicados'), origem: 'QAP' },
  { linha: 43, rotulo: 'Homicídios dolosos (vítimas)', valor: de('homicidios'), origem: 'QAP' },
  { linha: 44, rotulo: 'Tráfico de entorpecentes (exceto crack)', valor: de('traficoExCrack'), origem: 'QAP' },
  { linha: 45, rotulo: 'Tráfico de crack', valor: de('traficoCrack'), origem: 'QAP' },
  { linha: 46, rotulo: 'Porte/Uso de entorpecentes (exceto crack)', valor: de('porteExCrack'), origem: 'QAP' },
  { linha: 47, rotulo: 'Porte/Uso de crack', valor: de('porteCrack'), origem: 'QAP' },
  { linha: 48, rotulo: 'Estupros', valor: de('estupros'), origem: 'QAP' },
  { linha: 49, rotulo: 'Furto de veículos', valor: de('furtoVeiculo'), origem: 'QAP' },
  { linha: 50, rotulo: 'Furto (exceto vcl)', valor: de('furto'), origem: 'QAP' },
  { linha: 51, rotulo: 'Roubo de veículos', valor: de('rouboVeiculo'), origem: 'QAP' },
  { linha: 52, rotulo: 'Roubo (exceto vcl)', valor: de('roubo'), origem: 'QAP' },
  { linha: 53, rotulo: 'Flagrante', valor: (c) => c.taloes.length, origem: 'Nº de flagrantes anotados (talões)' },
  { linha: 54, rotulo: 'Pessoas presas em flagrante', valor: (c) => c.itens.flagrante, origem: 'Pessoas presas em flagrante' },
  { linha: 55, rotulo: 'Procurados capturados (mandados)', valor: (c) => c.itens.procurados, origem: 'Procurados capturados' },
  { linha: 56, rotulo: 'Armas de fogo apreendidas', valor: (c) => c.itens.armas, origem: 'Armas de fogo apreendidas' },
  { linha: 57, rotulo: 'Armas brancas apreendidas', valor: (c) => c.itens.armasBrancas, origem: 'Armas brancas apreendidas' },
  { linha: 58, rotulo: 'Veículos recuperados', valor: (c) => c.itens.veiculosRecuperados, origem: 'Veículos recuperados (L01)' },
  { linha: 59, rotulo: 'Cocaína apreendida (em Kg)', valor: (c) => c.itens.cocainaKg, decimal: true, origem: 'Cocaína (kg)' },
  { linha: 60, rotulo: 'Crack apreendido (em Kg)', valor: (c) => c.itens.crackKg, decimal: true, origem: 'Crack (kg)' },
  { linha: 61, rotulo: 'Maconha apreendida (em Kg)', valor: (c) => c.itens.maconhaKg, decimal: true, origem: 'Maconha (kg)' },
  { linha: 62, rotulo: 'Outros entorpecentes (em Kg)', valor: (c) => c.itens.outrasDrogasKg, decimal: true, origem: 'Outras drogas (kg)' },
  { linha: 64, rotulo: 'Disparo de revólver', valor: de('dispRevolver'), origem: 'QAP' },
  { linha: 65, rotulo: 'Disparo de pistola', valor: de('dispPistola'), origem: 'QAP' },
  { linha: 66, rotulo: 'Disparo de carabina', valor: de('dispCarabina'), origem: 'QAP' },
  { linha: 67, rotulo: 'Disparo de espingarda', valor: de('dispEspingarda'), origem: 'QAP' },
  { linha: 68, rotulo: 'Disparo de fuzil', valor: de('dispFuzil'), origem: 'QAP' },
  { linha: 69, rotulo: 'Disparo de metralhadora', valor: de('dispMetralhadora'), origem: 'QAP' },
  { linha: 70, rotulo: 'Disparo de arma com elastômero', valor: de('dispElastomero'), origem: 'QAP' },
  { linha: 71, rotulo: 'Disparo de taser', valor: de('dispTaser'), origem: 'QAP' },
  { linha: 72, rotulo: 'Total de disparos de arma de fogo', valor: (c) => FOGO.reduce((s, id) => s + c.qap[id], 0), origem: 'Revólver a metralhadora (sem elastômero e taser)' },
];

/** Linha da tabela "Ocorrências/Indiciado/Sindicado": Ocorrência, CIA, DP, BOPM, BOPC, QTR, Data, Batalhão. */
export type LinhaOcorrencia = [string, string, string, string, string, string, string, string];

export type QapCompilado = {
  valores: Record<string, number>;
  textos: Record<string, string>;
  ocorrencias: LinhaOcorrencia[];
};

const siglaDe = (u: string) => UNIDADES.find((x) => x.id === u)?.sigla ?? u;
const ordemUnidade = (u: string) => UNIDADES.findIndex((x) => x.id === u);

/**
 * Junta o dia: soma a produção e os itens do QAP de todas as unidades, junta os relatos (com a Cia na frente) e
 * monta a tabela de flagrantes. `rotuloNatureza` vem de fora para o domínio não depender da tela.
 */
export function compilarQap(
  lancamentos: readonly Pick<Producao, 'unidadeId' | 'pelotao' | 'itens' | 'taloes'>[],
  qaps: readonly LancamentoQap[],
  rotuloNatureza: (n: string) => string,
): QapCompilado {
  const itens = somarItens(lancamentos);
  const taloes = lancamentos.flatMap((l) => l.taloes);
  const c: Contexto = { itens, qap: somarQap(qaps), taloes };
  const valores: Record<string, number> = {};
  for (const l of LINHAS_QAP) valores[String(l.linha)] = arred(l.valor(c));

  const ordenados = [...qaps].sort((a, b) => ordemUnidade(a.unidadeId) - ordemUnidade(b.unidadeId) || a.id.localeCompare(b.id));
  const textos: Record<string, string> = {};
  for (const r of RELATOS_QAP) {
    const partes = ordenados.filter((q) => q.relatos[r.id].trim()).map((q) => `${siglaDe(q.unidadeId)}: ${q.relatos[r.id].trim()}`);
    if (partes.length) textos[String(r.linha)] = `${r.rotulo.toUpperCase()} - ${partes.join(' | ')}`;
  }

  const ocorrencias: LinhaOcorrencia[] = [...lancamentos]
    .sort((a, b) => ordemUnidade(a.unidadeId) - ordemUnidade(b.unidadeId) || a.pelotao.localeCompare(b.pelotao))
    .flatMap((l) =>
      l.taloes.map(
        (t): LinhaOcorrencia => [
          t.natureza ? rotuloNatureza(t.natureza) : 'Flagrante',
          siglaDe(l.unidadeId),
          t.dp ?? '',
          t.bopm ?? '',
          t.bopc,
          t.hora ?? '',
          t.data ? formatarData(t.data) : '',
          BATALHAO_QAP,
        ],
      ),
    );
  return { valores, textos, ocorrencias };
}

const arred = (v: number) => Math.round(v * 1000) / 1000;

/** O total de drogas não é linha do QAP, mas aparece na conferência. */
export const totalDrogasDoDia = (lancamentos: readonly { itens: Itens }[]): number => totalDrogasKg(somarItens(lancamentos));

// ---------- conferência e envio ----------

export type SituacaoUnidade = { unidadeId: UnidadeId; sigla: string; lancamentos: number; faltaDia: boolean; faltaNoite: boolean };

/** Quem lançou o dia: cada Cia precisa do turno do dia e do da noite; a Força Tática, de um lançamento. */
export function situacaoDoDia(lancamentos: readonly Pick<Producao, 'unidadeId' | 'data' | 'pelotao' | 'turno'>[], dia: string): SituacaoUnidade[] {
  return UNIDADES.map((u) => {
    const doDia = lancamentos.filter((l) => l.unidadeId === u.id && l.data === dia);
    const [p] = pendencias(doDia, dia.slice(0, 7), somarDias(dia, 1), dia, u.id).filter((x) => x.data === dia);
    return { unidadeId: u.id, sigla: u.sigla, lancamentos: doDia.length, faltaDia: !!p?.faltaDia, faltaNoite: !!p?.faltaNoite };
  });
}

export const todasLancaram = (s: readonly SituacaoUnidade[]): boolean => s.every((x) => !x.faltaDia && !x.faltaNoite);

export const assuntoPadraoQap = (dia: string): string => `QAP - ${BATALHAO_QAP} - ${formatarData(dia)}`;

export type StatusEnvioQap = 'pedido' | 'enviando' | 'enviado' | 'erro';

/** O que a Sala pede (qapEnvios/{dia}); o motor preenche a planilha do mês e envia. */
export type EnvioQap = QapCompilado & {
  dia: string;
  para: string[];
  assunto: string;
  corpo: string;
  elaborado: string;
  pedidoPor: string;
  status: StatusEnvioQap;
  erro?: string;
  enviadoEm?: string;
  planilhaUrl?: string;
};

export const LIMITE_ASSUNTO = 200;
export const LIMITE_CORPO = 5000;
export const MAXIMO_OCORRENCIAS = 100;

/** Erros que impedem pedir o envio ('' = pode). */
export function erroEnvioQap(e: { dia: string; assunto: string; corpo: string; valores: Record<string, number>; hoje: string }): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.dia) || e.dia >= e.hoje) return 'Escolha um dia que já terminou (até ontem).';
  if (!e.assunto.trim()) return 'Escreva o assunto do e-mail.';
  if (e.assunto.length > LIMITE_ASSUNTO) return `Assunto com até ${LIMITE_ASSUNTO} caracteres.`;
  if (!e.corpo.trim()) return 'Escreva a mensagem do e-mail.';
  if (e.corpo.length > LIMITE_CORPO) return `Mensagem com até ${LIMITE_CORPO} caracteres.`;
  if (Object.values(e.valores).some((v) => !Number.isFinite(v) || v < 0)) return 'Há número inválido no quadro: use só números (kg com vírgula).';
  return '';
}
