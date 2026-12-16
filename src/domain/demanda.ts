import type { Automacao } from './automacao';
import type { PastaServidor } from './pastaServidor';
import { ehDataISO } from './datas';
import { conhecidos, listasPadrao, type Listas } from './listasConfig';
import {
  RESPOSTAS,
  type Categoria,
  type MeioSaida,
  type Origem,
  type Responsavel,
  type RespostaSN,
  type TipoSaida,
} from './listas';
import { ORDEM_DESTINOS, UNIDADES, type DestinoId } from './unidades';

// 'excluido': some de todas as listas; o documento fica só para o número não se perder (e o motor limpar as agendas).
export type StatusDemanda = 'em_aberto' | 'concluido' | 'excluido';

// Campos que a P/3 preenche (as colunas do numerador). Datas no formato AAAA-MM-DD.
// `saida` guarda a coluna "Demanda" (o resumo do assunto); `meioSaida` é a coluna "Saída" (SEI/E-mail/Físico).
export type DadosDemanda = {
  dataEntrada: string;
  origem: Origem | '';
  numeroOrigem: string;
  /** Origem "Ordem Verbal": quem deu a ordem (obrigatório). */
  quemOrdenou: string;
  tipoSaida: TipoSaida | '';
  saida: string;
  meioSaida: MeioSaida | '';
  numeroSaida: string;
  destinos: DestinoId[];
  inicioBtl: string;
  terminoBtl: string;
  prazoCPA: string;
  prazoCia: string;
  adicionarCFP: boolean;
  agendaCPA: boolean;
  agendaCia: boolean;
  responsavel: Responsavel | '';
  resposta: RespostaSN;
  categoria: Categoria | '';
  observacao: string;
  linkEvento: boolean;
};

export type Demanda = DadosDemanda & {
  id: string;
  numero: number;
  /** De 2027 em diante: nº do documento por tipo de saída (ex.: "OFÍCIO 8BPMM-001/03/27"). */
  numeroDocumento?: string;
  status: StatusDemanda;
  /** Pasta no servidor local da P/3 (pedida no portal, criada pelo vigia). */
  pastaServidor?: PastaServidor;
  /** Preenchido pelo Apps Script da P/3 (agenda, pasta CFP). */
  automacao?: Automacao;
  automacaoPendente?: boolean;
  /** Só operações: espelha o "concluída" do checklist (o portal busca só as com false). */
  operacaoEncerrada?: boolean;
  /** PDF que veio da pendente (SEI / Ordem Verbal); some quando a demanda é finalizada. */
  arquivoId?: string;
  arquivoNome?: string;
  /** Veio de uma pendente (e-mail: "email_" + id da mensagem no Gmail). */
  pendenteId?: string;
};

export type ErrosDemanda = Partial<Record<keyof DadosDemanda, string>>;

export const ORIGEM_ORDEM_VERBAL = 'Ordem Verbal';
export const LIMITE_QUEM_ORDENOU = 120;

export function demandaVazia(hoje: string): DadosDemanda {
  return {
    dataEntrada: hoje,
    origem: '',
    numeroOrigem: '',
    quemOrdenou: '',
    tipoSaida: 'OFÍCIO',
    saida: '',
    meioSaida: 'SEI',
    numeroSaida: '',
    destinos: [],
    inicioBtl: '',
    terminoBtl: '',
    prazoCPA: '',
    prazoCia: '',
    adicionarCFP: false,
    agendaCPA: false,
    agendaCia: false,
    responsavel: '',
    resposta: 'Não',
    categoria: 'Outras Demandas',
    observacao: '',
    linkEvento: false,
  };
}

/** Só os campos do formulário, sem id/número/status (para comparar e gravar). */
export function dadosDe(d: Demanda): DadosDemanda {
  const base = demandaVazia('');
  const dados = { ...base };
  for (const campo of Object.keys(base) as (keyof DadosDemanda)[]) {
    (dados as Record<string, unknown>)[campo] = d[campo] ?? base[campo];
  }
  return dados;
}

const IDS_UNIDADE = new Set<string>(UNIDADES.map((u) => u.id));

/** Tira espaços e organiza os destinos: sem repetidos, na ordem oficial; com TODAS, as Cias saem. */
export function normalizarDemanda(d: DadosDemanda): DadosDemanda {
  const marcados = new Set<string>(d.destinos);
  const todas = marcados.has('TODAS');
  const destinos = ORDEM_DESTINOS.filter((id) => marcados.has(id) && !(todas && IDS_UNIDADE.has(id)));
  return {
    ...d,
    numeroOrigem: d.numeroOrigem.trim(),
    // Só a Ordem Verbal tem "quem deu a ordem".
    quemOrdenou: d.origem === ORIGEM_ORDEM_VERBAL ? (d.quemOrdenou ?? '').trim() : '',
    saida: d.saida.trim(),
    numeroSaida: d.numeroSaida.trim(),
    observacao: d.observacao.trim(),
    destinos,
  };
}

function dataInvalida(valor: string): boolean {
  return valor !== '' && !ehDataISO(valor);
}

/** Valida contra as listas do numerador (aceita também item já retirado, para as demandas antigas). */
export function validarDemanda(d: DadosDemanda, listas: Listas = listasPadrao()): ErrosDemanda {
  const erros: ErrosDemanda = {};
  const tem = (chave: keyof Listas, valor: string) => conhecidos(listas, chave).includes(valor);

  if (!ehDataISO(d.dataEntrada)) erros.dataEntrada = 'Informe a data de entrada.';
  if (d.origem && !tem('origens', d.origem)) erros.origem = 'Origem inválida.';
  if (d.origem === 'SEI' && !d.numeroOrigem.trim()) erros.numeroOrigem = 'Informe o número do processo SEI.';
  if (d.origem === ORIGEM_ORDEM_VERBAL) {
    const quem = (d.quemOrdenou ?? '').trim();
    if (!quem) erros.quemOrdenou = 'Informe quem deu a ordem.';
    else if (quem.length > LIMITE_QUEM_ORDENOU) erros.quemOrdenou = `Até ${LIMITE_QUEM_ORDENOU} caracteres.`;
  }
  if (!d.saida.trim()) erros.saida = 'Informe a demanda (resumo).';
  if (!d.categoria || !tem('categorias', d.categoria)) erros.categoria = 'Escolha a categoria.';
  if (!d.tipoSaida || !tem('tiposSaida', d.tipoSaida)) erros.tipoSaida = 'Escolha o tipo de saída.';
  if (d.meioSaida && !tem('meiosSaida', d.meioSaida)) erros.meioSaida = 'Meio de saída inválido.';
  if (!(RESPOSTAS as readonly string[]).includes(d.resposta)) erros.resposta = 'Escolha Sim ou Não.';
  if (d.responsavel && !tem('responsaveis', d.responsavel)) erros.responsavel = 'Responsável inválido.';

  for (const campo of ['inicioBtl', 'terminoBtl', 'prazoCPA', 'prazoCia'] as const) {
    if (dataInvalida(d[campo])) erros[campo] = 'Data inválida.';
  }
  if (!erros.prazoCia && d.prazoCia && d.prazoCPA && d.prazoCia > d.prazoCPA) {
    erros.prazoCia = 'O prazo da Cia não pode ser depois do prazo do CPA.';
  }
  if (!erros.terminoBtl && d.inicioBtl && d.terminoBtl && d.terminoBtl < d.inicioBtl) {
    erros.terminoBtl = 'O término não pode ser antes do início.';
  }
  // O evento do CFP vai do início ao término: sem as duas datas não dá para agendar.
  if (d.adicionarCFP && !erros.inicioBtl && !d.inicioBtl) erros.inicioBtl = 'Para o CFP, informe o início.';
  if (d.adicionarCFP && !erros.terminoBtl && !d.terminoBtl) erros.terminoBtl = 'Para o CFP, informe o término.';
  return erros;
}

/** Quais campos mudaram entre a versão salva e a editada (vai para o histórico). */
export function camposAlterados(antes: DadosDemanda, depois: DadosDemanda): (keyof DadosDemanda)[] {
  return (Object.keys(depois) as (keyof DadosDemanda)[]).filter(
    (campo) => JSON.stringify(antes[campo]) !== JSON.stringify(depois[campo]),
  );
}

/** Nome de cada campo como aparece na tela (para avisos e histórico). */
export const ROTULO_CAMPO: Record<keyof DadosDemanda, string> = {
  dataEntrada: 'Data de entrada',
  origem: 'Origem',
  numeroOrigem: 'Nº da origem',
  quemOrdenou: 'Quem deu a ordem',
  tipoSaida: 'Tipo de saída',
  saida: 'Demanda (resumo)',
  meioSaida: 'Meio de saída',
  numeroSaida: 'Nº da saída',
  destinos: 'Destinos',
  inicioBtl: 'Início Btl',
  terminoBtl: 'Término Btl',
  prazoCPA: 'Prazo CPA',
  prazoCia: 'Prazo Cia',
  adicionarCFP: 'Adicionar para o CFP',
  agendaCPA: 'Agenda CPA',
  agendaCia: 'Agenda Cia',
  responsavel: 'Responsável',
  resposta: 'Resposta?',
  categoria: 'Categoria',
  observacao: 'Observação',
  linkEvento: 'Link de evento / formulário',
};
