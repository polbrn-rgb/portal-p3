import { UNIDADES, type UnidadeId } from './unidades';

// Planilhas Compartilhadas: links de planilhas do Google guardados com um nome, sem mostrar o link na tela.
// A P/3 compartilha com as Cias/FT e com a Sala de Operações do batalhão; cada Cia compartilha com a Sala dela.

/** Quem cadastrou a planilha. */
export type DonoPlanilha = 'p3' | UnidadeId;

/**
 * Quem vê, além do dono: a id da Cia ('1cia'… 'ft'), 'sala' (Sala de Operações do batalhão)
 * ou 'sala-<cia>' (Sala de Operações daquela Cia).
 */
export type DestinoPlanilha = UnidadeId | 'sala' | `sala-${UnidadeId}`;

export type Planilha = {
  id: string;
  nome: string;
  url: string;
  dono: DonoPlanilha;
  destinos: DestinoPlanilha[];
  criadoPor: string;
};

export const LIMITE_NOME_PLANILHA = 120;

export function salaDaCia(u: UnidadeId): `sala-${UnidadeId}` {
  return `sala-${u}`;
}

/** Com quem a P/3 pode compartilhar (na ordem da tela). */
export const DESTINOS_DA_P3: readonly { id: DestinoPlanilha; rotulo: string }[] = [
  ...UNIDADES.map((u) => ({ id: u.id as DestinoPlanilha, rotulo: u.sigla })),
  { id: 'sala', rotulo: 'Sala de Operações do Batalhão' },
];

/**
 * Link colado -> link limpo da planilha (só o necessário para abrir), ou null se não for planilha do Google.
 * Aceita planilhas do Google (docs.google.com/spreadsheets/d/…) e arquivos do Drive (drive.google.com/file/d/…, ex.: .xlsx).
 */
export function normalizarLinkPlanilha(texto: string): string | null {
  let u: URL;
  try {
    u = new URL(texto.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  const id = /\/d\/([\w-]{10,})/.exec(u.pathname)?.[1];
  if (!id) return null;
  if (u.hostname === 'docs.google.com' && u.pathname.startsWith('/spreadsheets/')) {
    const gid = /(?:^|[#&?])gid=(\d+)/.exec(u.hash + '&' + u.search)?.[1];
    return `https://docs.google.com/spreadsheets/d/${id}/edit${gid ? `#gid=${gid}` : ''}`;
  }
  if (u.hostname === 'drive.google.com' && u.pathname.startsWith('/file/')) return `https://drive.google.com/file/d/${id}/view`;
  return null;
}

export type ErrosPlanilha = { nome?: string; link?: string };

export function validarPlanilha(nome: string, link: string): ErrosPlanilha {
  const erros: ErrosPlanilha = {};
  const n = nome.trim();
  if (!n) erros.nome = 'Informe o nome da planilha.';
  else if (n.length > LIMITE_NOME_PLANILHA) erros.nome = `Use no máximo ${LIMITE_NOME_PLANILHA} caracteres.`;
  if (!link.trim()) erros.link = 'Cole o link da planilha.';
  else if (!normalizarLinkPlanilha(link)) erros.link = 'Cole o link de uma planilha do Google (docs.google.com/spreadsheets/…) ou de um arquivo do Drive.';
  return erros;
}

/** P/3 tirou uma Cia: a Sala daquela Cia também deixa de ver (ela via porque a Cia repassou). */
export function destinosDaP3(marcados: readonly DestinoPlanilha[], atuais: readonly DestinoPlanilha[] = []): DestinoPlanilha[] {
  const cias = new Set(marcados.filter((d) => UNIDADES.some((u) => u.id === d)));
  const salasMantidas = atuais.filter((d) => d.startsWith('sala-') && cias.has(d.slice(5) as UnidadeId));
  const ordem = DESTINOS_DA_P3.map((d) => d.id).filter((d) => marcados.includes(d));
  return [...ordem, ...salasMantidas];
}

/** A Cia liga ou desliga a Sala dela, sem mexer no resto. */
export function alternarSalaDaCia(destinos: readonly DestinoPlanilha[], u: UnidadeId, ligar: boolean): DestinoPlanilha[] {
  const sala = salaDaCia(u);
  const sem = destinos.filter((d) => d !== sala);
  return ligar ? [...sem, sala] : sem;
}

/** Rótulos de com quem está compartilhada (para os selos do cartão). */
export function rotulosDestinos(destinos: readonly DestinoPlanilha[]): string[] {
  return destinos.map((d) => {
    if (d === 'sala') return 'Sala de Operações do Batalhão';
    if (d.startsWith('sala-')) return `Sala de Operações ${UNIDADES.find((u) => u.id === d.slice(5))?.sigla ?? ''}`.trim();
    return UNIDADES.find((u) => u.id === d)?.sigla ?? d;
  });
}

/** Ordem alfabética e filtro por nome (sem diferenciar acento e maiúscula). */
export function filtrarPlanilhas(lista: readonly Planilha[], busca: string): Planilha[] {
  const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const b = sem(busca.trim());
  return lista.filter((p) => !b || sem(p.nome).includes(b)).sort((a, c) => a.nome.localeCompare(c.nome, 'pt-BR'));
}
