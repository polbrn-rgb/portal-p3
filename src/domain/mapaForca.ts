import { diasEntre, ehDataISO, somarDias } from './datas';

// Operações → Mapa Força: o que a P/3 lança no SICOORDOP (Mapa Força → Inserção), preenchido uma vez para vários dias.
// Cada dia usa o padrão, menos os dias marcados como diferentes. O favorito do SICOORDOP recebe o lançamento copiado.

export const GRUPOS_MAPA = [
  { titulo: 'Oficiais', itens: ['CEL PM', 'TEN CEL PM', 'MAJ PM', 'CAP PM', 'TEN PM', 'ASP OF PM'] },
  { titulo: 'Praças / Alunos', itens: ['SUBTEN/SGT PM', 'CB/SD PM', 'AL OF PM', 'AL CSTA PM', 'AL SGT PM', 'AL SD PM'] },
  {
    titulo: 'Meios utilizados',
    itens: ['VTR 4 RODAS LEVE', 'VTR 2 RODAS (MOTO)', 'VTR FT/ROTA/TOR', 'BCM', 'ÔNIBUS/CENTURION/GUARDIÃO', 'CAMINHÃO/GUINCHO', 'UAS (DRONE)', 'BIKE', 'QUADRICICLO', 'EMBARCAÇÃO', 'AERONAVE', 'CÃES', 'CAVALOS'],
  },
] as const;

/** Até um mês por lançamento. */
export const MAX_DIAS_MAPA = 31;

/** Quantidades como digitadas ('' = em branco); locais: um logradouro por linha. */
export type DadosMapa = {
  operacao: string;
  cia: string;
  gp: string;
  municipio: string;
  inicio: string;
  termino: string;
  qtd: Record<string, string>;
  cop: boolean;
  qtdCop: string;
  locais: string;
};
export type ErrosMapa = Partial<Record<'operacao' | 'municipio' | 'horario' | 'qtd' | 'qtdCop' | 'locais', string>>;
export type Lancamento = { de: string; ate: string; padrao: DadosMapa; diferentes: Record<string, DadosMapa> };
export type DiaMapa = Omit<DadosMapa, 'qtd' | 'qtdCop' | 'locais'> & { data: string; qtd: Record<string, number>; qtdCop: number; locais: string[] };

export const mapaVazio = (): DadosMapa => ({ operacao: '', cia: 'N/A', gp: 'N/A', municipio: 'SAO PAULO', inicio: '00:00', termino: '23:59', qtd: {}, cop: true, qtdCop: '', locais: '' });

const ehHora = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
const ehQtd = (v: string) => v.trim() === '' || /^\d{1,5}$/.test(v.trim());

/** O SICOORDOP não grava acento, Ç, ponto nem caractere especial no logradouro. */
export const limparLogradouro = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

export const locaisDe = (d: Pick<DadosMapa, 'locais'>) => d.locais.split('\n').map(limparLogradouro).filter(Boolean);

export function validarMapa(d: DadosMapa): ErrosMapa {
  const e: ErrosMapa = {};
  if (!d.operacao.trim()) e.operacao = 'Informe a operação (igual à lista do SICOORDOP).';
  if (!d.municipio.trim()) e.municipio = 'Informe o município.';
  if (!ehHora(d.inicio) || !ehHora(d.termino) || d.inicio >= d.termino) e.horario = 'Horário inválido: o término precisa ser depois do início, no mesmo dia.';
  if (!Object.values(d.qtd).every(ehQtd)) e.qtd = 'As quantidades são números inteiros (ou em branco).';
  if (d.cop && !/^[1-9]\d{0,4}$/.test(d.qtdCop.trim())) e.qtdCop = 'Informe quantas COP foram usadas.';
  if (!locaisDe(d).length) e.locais = 'Informe ao menos um local.';
  return e;
}

/** Dias do período, em ordem ([] se o período for inválido). */
export function diasDoPeriodo(de: string, ate: string): string[] {
  if (!ehDataISO(de) || !ehDataISO(ate) || ate < de) return [];
  return Array.from({ length: Math.min(diasEntre(de, ate) + 1, MAX_DIAS_MAPA + 1) }, (_, i) => somarDias(de, i));
}

export function erroDoPeriodo(de: string, ate: string): string {
  const n = diasDoPeriodo(de, ate).length;
  if (!n) return 'Escolha a data inicial e a final (a final não pode ser antes da inicial).';
  return n > MAX_DIAS_MAPA ? `No máximo ${MAX_DIAS_MAPA} dias por lançamento.` : '';
}

/** Os dados de um dia: os dele, se foi marcado como diferente, ou o padrão. */
export const dadosDoDia = (l: Lancamento, data: string) => l.diferentes[data] ?? l.padrao;

/** Dias (do período) com algum erro, para avisar antes de copiar. */
export const diasComErro = (l: Lancamento) => diasDoPeriodo(l.de, l.ate).filter((d) => Object.keys(validarMapa(dadosDoDia(l, d))).length > 0);

/** O que o favorito do SICOORDOP recebe: um item por dia, já limpo (quantidade em branco não vai). */
export function montarLancamento(l: Lancamento): DiaMapa[] {
  return diasDoPeriodo(l.de, l.ate).map((data) => {
    const d = dadosDoDia(l, data);
    const qtd = Object.fromEntries(Object.entries(d.qtd).filter(([, v]) => v.trim()).map(([k, v]) => [k, Number(v)]));
    return { ...d, data, operacao: d.operacao.trim().toUpperCase(), municipio: d.municipio.trim().toUpperCase(), qtd, qtdCop: d.cop ? Number(d.qtdCop) : 0, locais: locaisDe(d) };
  });
}

export const textoDoLancamento = (l: Lancamento) => JSON.stringify({ mapaForca: 1, dias: montarLancamento(l) });
