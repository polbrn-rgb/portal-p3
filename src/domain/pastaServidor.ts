// Pasta da demanda no servidor local da P/3 (C:\ServidorP3). O portal só grava o pedido na demanda;
// quem cria a pasta é o vigia (scripts/pastas.ts), que roda no computador do servidor.
//
//   {ano}\{RAIZ}\[{PASTA}\]{mês}\{nº} - {subpasta}
//
// Ano e mês saem da data de entrada. O nº entra sozinho na frente da subpasta.

/** Categorias que podem ter pasta no servidor, e a pasta de cada uma dentro do ano. */
export const RAIZ_DA_CATEGORIA: Record<string, string> = {
  'Operações Policiais': 'OPERAÇÕES',
  'Pedidos de Policiamento': 'PEDIDOS DE POLICIAMENTO',
};

/** 'mes': direto na pasta do mês da raiz (só Pedidos). 'nova'/'existente': dentro de uma pasta com nome. */
export type ModoPasta = 'mes' | 'nova' | 'existente';
export type StatusPasta = 'pendente' | 'criada' | 'erro';

export type PedidoPasta = {
  modo: ModoPasta;
  /** Nome da pasta (operação, evento…). Vazio no modo 'mes'. */
  pasta: string;
  /** Nome da subpasta, sem o nº (o vigia põe o nº na frente). */
  subpasta: string;
};

export type PastaServidor = PedidoPasta & {
  status: StatusPasta;
  /** Caminho completo, gravado pelo vigia quando cria. */
  caminho?: string;
  erro?: string;
};

/** Lista publicada pelo vigia em pastasServidor/{ano}: pastas que já existem em cada raiz. */
export type PastasExistentes = Record<string, string[]>;

export const MESES = [
  'JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO',
  'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO',
] as const;

const TAMANHO_MAXIMO = 100;

export function temPastaServidor(categoria: string): boolean {
  return categoria in RAIZ_DA_CATEGORIA;
}

/** Modos que a categoria oferece (Operações não tem "só o mês"). */
export function modosDaCategoria(categoria: string): ModoPasta[] {
  if (categoria === 'Pedidos de Policiamento') return ['mes', 'nova', 'existente'];
  if (categoria === 'Operações Policiais') return ['nova', 'existente'];
  return [];
}

/** Tira o que o Windows não aceita em nome de pasta: \ / : * ? " < > |, controles, ponto/espaço no fim. */
export function limparNomePasta(nome: string): string {
  return nome
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, TAMANHO_MAXIMO)
    .replace(/[. ]+$/, '');
}

/** Sugestões a partir do assunto (campo "Demanda"): pasta em maiúsculas, como as do servidor. */
export function sugerirPedido(categoria: string, saida: string): PedidoPasta {
  const assunto = limparNomePasta(saida);
  return {
    modo: modosDaCategoria(categoria)[0] ?? 'nova',
    pasta: assunto.toLocaleUpperCase('pt-BR'),
    subpasta: assunto,
  };
}

/** Pasta de mês nova (quando ainda não existe): "12 - DEZEMBRO", como em OPERAÇÕES. */
export function nomeNovoDoMes(mes: number): string {
  return `${mes} - ${MESES[mes - 1]}`;
}

/** Número do mês de um nome de pasta ("1-JANEIRO", "10 - OUTUBRO", "11- NOVEMBRO"); null se não for mês. */
export function mesDaPasta(nome: string): number | null {
  const m = /^\s*0?(\d{1,2})\s*[-.]\s*([A-ZÇÃ]+)\s*$/i.exec(nome);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 12 ? n : null;
}

/** Reaproveita a pasta do mês que já existe (qualquer escrita); senão, o nome novo. */
export function pastaDoMes(existentes: string[], mes: number): string {
  return existentes.find((n) => mesDaPasta(n) === mes) ?? nomeNovoDoMes(mes);
}

/** Pastas com nome dentro da raiz: tudo que não é pasta de mês. */
export function pastasComNome(existentes: string[]): string[] {
  return existentes.filter((n) => mesDaPasta(n) === null).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export type ErrosPasta = { pasta?: string; subpasta?: string };

export function validarPedido(p: PedidoPasta, existentes: string[] = []): ErrosPasta {
  const erros: ErrosPasta = {};
  if (!limparNomePasta(p.subpasta)) erros.subpasta = 'Informe o nome da subpasta.';
  if (p.modo !== 'mes') {
    const pasta = limparNomePasta(p.pasta);
    if (!pasta) erros.pasta = p.modo === 'existente' ? 'Escolha a pasta.' : 'Informe o nome da pasta.';
    else if (mesDaPasta(pasta) !== null) erros.pasta = 'Esse nome parece uma pasta de mês.';
    else if (p.modo === 'existente' && existentes.length > 0 && !existentes.includes(p.pasta)) erros.pasta = 'Escolha uma pasta da lista.';
  }
  return erros;
}

/** Partes do caminho a partir da pasta base. `mesesExistentes`: pastas que já há onde fica o mês. */
export function partesDoCaminho(
  d: { categoria: string; dataEntrada: string; numero: number | string },
  p: PedidoPasta,
  mesesExistentes: string[] = [],
): string[] {
  const raiz = RAIZ_DA_CATEGORIA[d.categoria];
  if (!raiz) throw new Error(`A categoria "${d.categoria}" não cria pasta no servidor.`);
  const [ano, mes] = d.dataEntrada.split('-').map(Number);
  if (!ano || !mes) throw new Error('Data de entrada inválida.');
  const partes = [String(ano), raiz];
  // Existente: o nome exato que está no servidor (limpar poderia criar outra pasta).
  if (p.modo !== 'mes') partes.push(p.modo === 'existente' ? p.pasta : limparNomePasta(p.pasta));
  partes.push(pastaDoMes(mesesExistentes, mes), `${d.numero} - ${limparNomePasta(p.subpasta)}`);
  return partes;
}

/** Prévia para a tela, antes de saber o nº e as pastas de mês do servidor. */
export function previaDoCaminho(d: { categoria: string; dataEntrada: string; numero?: number }, p: PedidoPasta): string {
  try {
    return partesDoCaminho({ ...d, numero: d.numero ?? 'Nº' }, p).join('\\');
  } catch {
    return '';
  }
}
