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

export function validarContato(c: Pick<ContatoEmail, 'nome' | 'email'>, outros: readonly ContatoEmail[] = []): ErrosContato {
  const e: ErrosContato = {};
  const nome = c.nome.trim();
  const email = c.email.trim().toLowerCase();
  if (!nome) e.nome = 'Informe o nome (ex.: CPA M-11 - Seção Operacional).';
  else if (nome.length > LIMITE_NOME_CONTATO) e.nome = `Até ${LIMITE_NOME_CONTATO} caracteres.`;
  if (!email) e.email = 'Informe o e-mail.';
  else if (!emailValido(email)) e.email = 'E-mail inválido (confira o @ e o domínio).';
  else if (outros.some((o) => o.email.toLowerCase() === email)) e.email = 'Este e-mail já está cadastrado.';
  return e;
}

/** Limpa para gravar: nome sem espaços sobrando, e-mail em minúsculas. */
export function normalizarContato(c: ContatoEmail): ContatoEmail {
  return { id: c.id, nome: c.nome.trim(), email: c.email.trim().toLowerCase() };
}

/** Põe o endereço escolhido no campo (separado por vírgula), sem repetir o que já está lá. */
export function adicionarEndereco(texto: string, email: string): string {
  const atual = texto.trim().replace(/[,;\s]+$/, '');
  if (listaEmails(atual).includes(email.toLowerCase())) return atual;
  return atual ? `${atual}, ${email}` : email;
}
