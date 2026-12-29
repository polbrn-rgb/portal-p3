// Destinatários cadastrados pelo Administrador: o texto do campo "Ao" dos e-mails, para escolher com um toque
// (ex.: "Ao Sr. Cmt do CPA M-11 (Via GT)"). Escrever à mão continua valendo.
// Ficam em config/contatosEmail (campo "destinatarios"), junto com os e-mails cadastrados: mesmas regras de acesso.

export const LIMITE_DESTINATARIO = 120;

export const normalizarDestinatario = (texto: string): string => texto.trim().replace(/\s+/g, ' ');

/** O que está salvo, em ordem alfabética. Ignora item quebrado. */
export function destinatariosDe(dados: unknown): string[] {
  const itens = (dados as { destinatarios?: unknown } | undefined)?.destinatarios;
  if (!Array.isArray(itens)) return [];
  return itens.filter((d): d is string => typeof d === 'string' && d.trim() !== '').sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
}

/** '' = pode gravar. "anterior" é o texto que está sendo editado (não conta como repetido). */
export function erroDestinatario(texto: string, lista: readonly string[], anterior = ''): string {
  const novo = normalizarDestinatario(texto);
  if (!novo) return 'Escreva o destinatário (ex.: Ao Sr. Cmt do CPA M-11 (Via GT)).';
  if (novo.length > LIMITE_DESTINATARIO) return `Até ${LIMITE_DESTINATARIO} caracteres.`;
  const repetido = lista.some((d) => d !== anterior && d.toLocaleLowerCase('pt-BR') === novo.toLocaleLowerCase('pt-BR'));
  return repetido ? 'Esse destinatário já está na lista.' : '';
}

/** Inclui (sem "anterior") ou troca o texto de um que já existe, sem repetir. */
export function gravarDestinatario(lista: readonly string[], texto: string, anterior = ''): string[] {
  const novo = normalizarDestinatario(texto);
  return [...lista.filter((d) => d !== anterior && d !== novo), novo];
}
