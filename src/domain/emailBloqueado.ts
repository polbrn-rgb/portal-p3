import { emailValido, listaEmails } from './email';

// E-mails bloqueados (config/emailsBloqueados): o Administrador escolhe remetentes que NÃO entram nas
// Demandas Pendentes. Vale o endereço inteiro (fulano@x.com) ou o domínio todo (@x.com).
// O motor (apps-script/Logica.gs, emailBloqueado) aplica a mesma regra.

export const LIMITE_BLOQUEADOS = 300;

/** O que está salvo, em ordem alfabética. Ignora item quebrado. */
export function bloqueadosDe(dados: unknown): string[] {
  const itens = (dados as { itens?: unknown } | undefined)?.itens;
  if (!Array.isArray(itens)) return [];
  return [...new Set(itens.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim().toLowerCase()))].sort();
}

/**
 * Desbloqueados que o motor ainda vai reler (os e-mails que chegaram durante o bloqueio): os que já esperavam mais os
 * que acabaram de sair da lista. Quem foi bloqueado de novo sai.
 */
export function liberadosDepois(dados: unknown, depois: readonly string[]): string[] {
  const esperando = bloqueadosDe({ itens: (dados as { liberados?: unknown } | undefined)?.liberados });
  return bloqueadosDe({ itens: [...esperando, ...bloqueadosDe(dados)] }).filter((x) => !depois.includes(x));
}

/** Endereço inteiro ou domínio começando com @ (ex.: @gmail.com). */
export function bloqueioValido(item: string): boolean {
  return item.startsWith('@') ? emailValido(`x${item}`) : emailValido(item);
}

/** Confere o que foi digitado (um ou vários, separados por ";") e devolve só o que ainda não está na lista. */
export function novosBloqueios(texto: string, atuais: readonly string[]): { novos: string[]; erro?: string } {
  const itens = listaEmails(texto);
  if (!itens.length) return { novos: [], erro: 'Informe o e-mail (ou o domínio, começando com @).' };
  const invalido = itens.find((x) => !bloqueioValido(x));
  if (invalido) return { novos: [], erro: `E-mail inválido: ${invalido} (confira o @ e o domínio).` };
  const novos = itens.filter((x) => !atuais.includes(x));
  if (!novos.length) return { novos, erro: itens.length > 1 ? 'Todos já estão bloqueados.' : 'Este e-mail já está bloqueado.' };
  if (atuais.length + novos.length > LIMITE_BLOQUEADOS) return { novos: [], erro: `A lista aceita até ${LIMITE_BLOQUEADOS} bloqueios.` };
  return { novos };
}
