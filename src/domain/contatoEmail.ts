import { emailValido, listaEmails } from './email';

// E-mails cadastrados (pré-validados) pelo Administrador: aparecem para escolher no Para / Cc dos e-mails do portal.
// Escrever o endereço à mão continua valendo. Ficam em config/contatosEmail.

export type ContatoEmail = { id: string; nome: string; email: string };

export const LIMITE_NOME_CONTATO = 80;

/** O que está salvo, em ordem alfabética do nome. Ignora item quebrado. */
export function contatosDe(dados: unknown): ContatoEmail[] {
  const itens = (dados as { itens?: unknown } | undefined)?.itens;
  if (!Array.isArray(itens)) return [];
  return itens
    .filter((c): c is ContatoEmail => Boolean(c) && typeof c.id === 'string' && typeof c.nome === 'string' && typeof c.email === 'string')
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export type ErrosContato = Partial<Record<'nome' | 'email', string>>;

/** Os endereços de um cadastro: um ou vários, separados por ";" (vírgula e espaço também valem). */
export function emailsDoContato(c: Pick<ContatoEmail, 'email'>): string[] {
  return listaEmails(c.email);
}

/**
 * Confere o cadastro. O mesmo e-mail pode estar em mais de um cadastro (grupos diferentes com os mesmos endereços);
 * dentro de um mesmo cadastro, o repetido é só tirado ao gravar.
 */
export function validarContato(c: Pick<ContatoEmail, 'nome' | 'email'>): ErrosContato {
  const e: ErrosContato = {};
  const nome = c.nome.trim();
  const emails = emailsDoContato(c);
  if (!nome) e.nome = 'Informe o nome (ex.: CPA M-11 - Seção Operacional).';
  else if (nome.length > LIMITE_NOME_CONTATO) e.nome = `Até ${LIMITE_NOME_CONTATO} caracteres.`;
  const invalido = emails.find((x) => !emailValido(x));
  if (!emails.length) e.email = 'Informe o e-mail.';
  else if (invalido) e.email = emails.length > 1 ? `E-mail inválido: ${invalido} (confira o @ e o domínio).` : 'E-mail inválido (confira o @ e o domínio).';
  return e;
}

/** Limpa para gravar: nome sem espaços sobrando, e-mails em minúsculas, sem repetir, separados por "; ". */
export function normalizarContato(c: ContatoEmail): ContatoEmail {
  return { id: c.id, nome: c.nome.trim(), email: emailsDoContato(c).join('; ') };
}

/** Põe o(s) endereço(s) escolhido(s) no campo (separados por vírgula), sem repetir o que já está lá. */
export function adicionarEndereco(texto: string, email: string): string {
  let atual = texto.trim().replace(/[,;\s]+$/, '');
  for (const novo of listaEmails(email)) {
    if (listaEmails(atual).includes(novo)) continue;
    atual = atual ? `${atual}, ${novo}` : novo;
  }
  return atual;
}
