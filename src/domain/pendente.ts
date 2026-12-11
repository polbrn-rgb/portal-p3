import { ehDataISO, formatarData } from './datas';
import type { DadosDemanda } from './demanda';
import { TAMANHO_MAXIMO_PDF, type ArquivoRef } from './icc';
import type { Origem } from './listas';

// Aba "Demandas Pendentes": o que chegou para a P/3 e ainda não ganhou número no Numerador.
// E-mail: o Apps Script traz os recebidos no Gmail do portal (menos os bloqueados). SEI e Ordem Verbal: a P/3 lança.

export type TipoPendente = 'email' | 'sei' | 'ordem_verbal';
export type StatusPendente = 'pendente' | 'destinada' | 'descartada';

/** arquivoId: cópia do PDF no banco (o motor guarda os PDFs de e-mails de escolta para o portal poder ler o ofício). */
export type Anexo = { nome: string; url: string; arquivoId?: string };

export type Pendente = {
  id: string;
  tipo: TipoPendente;
  status: StatusPendente;
  dataEntrada: string;
  /** ISO; ordena a lista (o mais novo em cima). */
  recebidoEm: string;
  assunto: string;
  texto: string;
  /** E-mail: quem mandou o original. */
  remetente?: string;
  linkGmail?: string;
  anexos?: Anexo[];
  /** Escolta com mais de um ofício: posições (em anexos) que já viraram demanda. A pendente só sai da lista com o último. */
  anexosUsados?: number[];
  /** E-mail que responde a um e-mail enviado pelo portal: nº da demanda (e da mensagem) que o gerou. */
  respostaA?: { demanda: number; mensagem?: string };
  /** SEI */
  numeroSei?: string;
  /** Ordem Verbal */
  quemOrdenou?: string;
  /** SEI / Ordem Verbal: PDF do ofício ou da demanda (guardado no banco; apagado ao finalizar a demanda). */
  arquivo?: ArquivoRef;
  /** Preenchido ao dar destino. */
  numeroDemanda?: number;
  motivoDescarte?: string;
};

/** O tipo da pendente é a "Origem" da demanda no Numerador. */
export const ORIGEM_DO_TIPO: Record<TipoPendente, Origem> = {
  email: 'E-mail',
  sei: 'SEI',
  ordem_verbal: 'Ordem Verbal',
};

export type TipoManual = Exclude<TipoPendente, 'email'>;

export type DadosPendenteManual = {
  tipo: TipoManual;
  dataEntrada: string;
  texto: string;
  numeroSei: string;
  quemOrdenou: string;
};

export type ErrosPendente = Partial<Record<keyof DadosPendenteManual, string>>;

export function pendenteManualVazia(tipo: TipoManual, hoje: string): DadosPendenteManual {
  return { tipo, dataEntrada: hoje, texto: '', numeroSei: '', quemOrdenou: '' };
}

export function validarPendente(d: DadosPendenteManual): ErrosPendente {
  const erros: ErrosPendente = {};
  if (!ehDataISO(d.dataEntrada)) erros.dataEntrada = 'Informe a data de entrada.';
  if (!d.texto.trim()) erros.texto = d.tipo === 'sei' ? 'Cole o texto da demanda.' : 'Escreva qual é a ordem.';
  if (d.tipo === 'ordem_verbal' && !d.quemOrdenou.trim()) erros.quemOrdenou = 'Informe quem deu a ordem.';
  return erros;
}

/** PDF opcional da pendente: só PDF, até 10 MB. Sem arquivo, sem erro. */
export function erroDoPdf(arquivo?: { name: string; size: number; type: string } | null): string {
  if (!arquivo) return '';
  if (arquivo.type !== 'application/pdf' && !arquivo.name.toLowerCase().endsWith('.pdf')) return 'O arquivo precisa ser PDF.';
  if (arquivo.size > TAMANHO_MAXIMO_PDF) return 'O PDF pode ter no máximo 10 MB.';
  return '';
}

const LIMITE_ASSUNTO = 120;

/** Primeira linha com texto, cortada: vira o assunto da pendente e o resumo da demanda. */
export function resumoDoTexto(texto: string): string {
  const linha = texto.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  return linha.length > LIMITE_ASSUNTO ? `${linha.slice(0, LIMITE_ASSUNTO - 1).trimEnd()}…` : linha;
}

/** O que é gravado no banco para SEI / Ordem Verbal (sem status e datas do servidor). */
export function montarPendenteManual(
  d: DadosPendenteManual,
  agora: Date,
  arquivo?: ArquivoRef,
): Omit<Pendente, 'id' | 'status'> {
  const texto = d.texto.trim();
  return {
    tipo: d.tipo,
    dataEntrada: d.dataEntrada,
    recebidoEm: agora.toISOString(),
    assunto: resumoDoTexto(texto),
    texto,
    ...(d.tipo === 'sei' ? { numeroSei: d.numeroSei.trim() } : { quemOrdenou: d.quemOrdenou.trim() }),
    ...(arquivo ? { arquivo } : {}),
  };
}

/** Linha de detalhe do cartão: quem mandou / nº SEI / quem ordenou. */
export function detalheDaPendente(p: Pendente): string {
  if (p.tipo === 'email') return p.remetente ? `De: ${p.remetente}` : '';
  if (p.tipo === 'sei') return p.numeroSei ? `SEI nº ${p.numeroSei}` : '';
  return p.quemOrdenou ? `Ordem de: ${p.quemOrdenou}` : '';
}

/**
 * Nº da mensagem do CPA/M-11 no corpo do e-mail, ex.: "MENSAGEM Nº CPAM11-1364/30/26, de 12NOV26".
 * Pega a primeira (a mais recente, num encaminhamento) e devolve nesse formato; sem mensagem, ''.
 */
export function numeroMensagemCpa(texto: string): string {
  const m = /MENSAGEM\s+N\s*\.?\s*[º°o]?\s*\.?[\s*:]*(CPA\s*\/?\s*M\s*-?\s*11\s*-\s*[A-Z0-9]+(?:[/.-][A-Z0-9]+)*)(?:[\s*]*,?[\s*]*de\s+(\d{1,2}\s*[A-Z]{3}\s*\d{2,4}))?/i.exec(
    texto ?? '',
  );
  if (!m) return '';
  const numero = m[1].replace(/\s+/g, '').toUpperCase();
  const data = m[2] ? `, de ${m[2].replace(/\s+/g, '').toUpperCase()}` : '';
  return `MENSAGEM Nº ${numero}${data}`;
}

/** Nº da origem de um e-mail: a mensagem do CPA/M-11 (se vier no corpo) ou quem mandou. */
export function numeroOrigemDoEmail(p: Pick<Pendente, 'texto' | 'remetente'>): string {
  return numeroMensagemCpa(p.texto) || (p.remetente ?? '').trim();
}

/** "Criar demanda": a demanda nova já vem com a entrada preenchida a partir da pendente. */
export function demandaDaPendente(p: Pendente, base: DadosDemanda): DadosDemanda {
  const numeroOrigem =
    p.tipo === 'sei' ? (p.numeroSei ?? '') : p.tipo === 'email' ? numeroOrigemDoEmail(p) || base.numeroOrigem : base.numeroOrigem;
  return {
    ...base,
    dataEntrada: ehDataISO(p.dataEntrada) ? p.dataEntrada : base.dataEntrada,
    origem: ORIGEM_DO_TIPO[p.tipo],
    numeroOrigem,
    quemOrdenou: p.tipo === 'ordem_verbal' ? (p.quemOrdenou ?? '').trim() : '',
    saida: p.assunto === '(sem assunto)' ? '' : p.assunto,
  };
}

/** Mais nova em cima. */
export function ordenarPendentes<T extends Pick<Pendente, 'recebidoEm'>>(lista: T[]): T[] {
  return [...lista].sort((a, b) => String(b.recebidoEm).localeCompare(String(a.recebidoEm)));
}

export function filtrarPendentes<T extends Pendente>(lista: T[], texto: string): T[] {
  const busca = texto.trim().toLowerCase();
  if (!busca) return lista;
  return lista.filter((p) =>
    [p.assunto, p.texto, p.remetente, p.numeroSei, p.quemOrdenou, ORIGEM_DO_TIPO[p.tipo]]
      .filter(Boolean)
      .some((c) => String(c).toLowerCase().includes(busca)),
  );
}

const FUSO = 'America/Sao_Paulo';

/**
 * Data e hora que aparecem na pendente. A hora é a gravada sozinha pelo sistema: a da chegada do e-mail
 * ou a do cadastro (SEI / Ordem Verbal), no horário de São Paulo. Se a data de entrada digitada for outro dia,
 * mostra quando foi cadastrada. Sem hora válida (registro antigo), só a data.
 */
export function quandoChegou(p: Pick<Pendente, 'tipo' | 'dataEntrada' | 'recebidoEm'>): string {
  const data = formatarData(p.dataEntrada);
  const quando = new Date(p.recebidoEm);
  if (!p.recebidoEm || Number.isNaN(quando.getTime())) return data;
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hour12: false }).format(quando);
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(quando);
  if (dia === p.dataEntrada) return `${data} às ${hora}`;
  return `${data} · ${p.tipo === 'email' ? 'chegou' : 'cadastrada'} em ${formatarData(dia)} às ${hora}`;
}

export type OficioDaPendente = { posicao: number; nome: string; arquivoId: string; usado: boolean };

/** PDFs do e-mail que o portal consegue ler (têm cópia no banco), na ordem em que vieram. */
export function oficiosDaPendente(p: Pick<Pendente, 'anexos' | 'anexosUsados'>): OficioDaPendente[] {
  const usados = p.anexosUsados ?? [];
  const lista: OficioDaPendente[] = [];
  (p.anexos ?? []).forEach((a, posicao) => {
    if (a.arquivoId) lista.push({ posicao, nome: a.nome, arquivoId: a.arquivoId, usado: usados.includes(posicao) });
  });
  return lista;
}
