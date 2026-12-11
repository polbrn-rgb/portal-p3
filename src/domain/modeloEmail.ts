import { listaEmails, tituloDoTipo } from './email';
import { NUMERO_SECAO, PREFIXO_DOCUMENTO } from './numeracao';
import type { Pendente } from './pendente';
import { ehRico, escaparHtml } from './textoRico';

// E-mail pelo Numerador: a P/3 escolhe responder, encaminhar ou escrever um novo e um modelo com o texto pronto.
// Os modelos ficam em config/modelosEmail (o Administrador mantém). Sem nada salvo, valem os padrões abaixo.
// No texto, {demanda}, {numero}, {tipo} e {origem} viram os dados da demanda na hora.

export type ModoEmail = 'responder' | 'encaminhar' | 'novo';

export const MODOS_EMAIL: readonly ModoEmail[] = ['responder', 'encaminhar', 'novo'];

export const ROTULO_MODO: Record<ModoEmail, string> = {
  responder: 'Responder e-mail',
  encaminhar: 'Encaminhar e-mail',
  novo: 'Novo e-mail',
};

export type ModeloEmail = { id: string; nome: string; modo: ModoEmail; ao: string; corpo: string };

export const VARIAVEIS_MODELO = [
  { chave: '{demanda}', descricao: 'Demanda (resumo)' },
  { chave: '{numero}', descricao: 'Nº gerado (ex.: 8BPMM-2219/03/26)' },
  { chave: '{tipo}', descricao: 'Tipo de saída (ex.: OFÍCIO)' },
  { chave: '{origem}', descricao: 'Nº da origem' },
] as const;

export const LIMITE_NOME_MODELO = 60;
export const LIMITE_CORPO_MODELO = 5000;

export function modelosPadrao(): ModeloEmail[] {
  return [
    {
      id: 'responder-padrao',
      nome: 'Resposta padrão',
      modo: 'responder',
      ao: '',
      corpo: 'Em atenção à mensagem referente a {demanda}, informo a V.S ª que o assunto foi recebido e está sendo tratado por esta Seção Operacional.',
    },
    {
      id: 'encaminhar-padrao',
      nome: 'Encaminhamento padrão',
      modo: 'encaminhar',
      ao: '',
      corpo: 'Encaminho a V.S ª expediente anexo, referente a {demanda}, para conhecimento e possíveis providências.',
    },
    {
      id: 'novo-padrao',
      nome: 'Mensagem padrão',
      modo: 'novo',
      ao: '',
      corpo: 'Encaminho a V.S ª expediente referente a {demanda}, para conhecimento e possíveis providências.',
    },
  ];
}

/** O que está salvo (ou os padrões, se nunca salvaram). Ignora item quebrado. */
export function modelosDe(dados: unknown): ModeloEmail[] {
  const itens = (dados as { itens?: unknown } | undefined)?.itens;
  if (!Array.isArray(itens)) return modelosPadrao();
  return itens.filter(
    (m): m is ModeloEmail =>
      Boolean(m) &&
      typeof m.id === 'string' &&
      typeof m.nome === 'string' &&
      MODOS_EMAIL.includes(m.modo) &&
      typeof m.ao === 'string' &&
      typeof m.corpo === 'string',
  );
}

export function modelosDoModo(lista: readonly ModeloEmail[], modo: ModoEmail): ModeloEmail[] {
  return lista.filter((m) => m.modo === modo);
}

export type ErrosModelo = Partial<Record<'nome' | 'corpo', string>>;

export function validarModelo(m: Pick<ModeloEmail, 'nome' | 'corpo'>, outros: readonly ModeloEmail[] = []): ErrosModelo {
  const e: ErrosModelo = {};
  const nome = m.nome.trim();
  if (!nome) e.nome = 'Dê um nome ao modelo.';
  else if (nome.length > LIMITE_NOME_MODELO) e.nome = `Até ${LIMITE_NOME_MODELO} caracteres.`;
  else if (outros.some((o) => o.nome.trim().toLowerCase() === nome.toLowerCase())) e.nome = 'Já existe um modelo com esse nome.';
  if (!m.corpo.trim()) e.corpo = 'Escreva o texto do e-mail.';
  else if (m.corpo.length > LIMITE_CORPO_MODELO) e.corpo = `Até ${LIMITE_CORPO_MODELO} caracteres.`;
  return e;
}

export type DadosModelo = { demanda: string; numero: string; tipo: string; origem: string };

/** Troca {demanda}, {numero}, {tipo} e {origem} pelos dados; o que não tiver valor fica em branco. */
export function aplicarModelo(texto: string, d: DadosModelo): string {
  // Texto com formatação guarda HTML: os dados entram escapados.
  const v = ehRico(texto) ? escaparHtml : (x: string) => x;
  return texto
    .replace(/\{demanda\}/gi, () => v(d.demanda.trim()))
    .replace(/\{numero\}/gi, () => v(d.numero.trim()))
    .replace(/\{tipo\}/gi, () => v(tituloDoTipo(d.tipo)))
    .replace(/\{origem\}/gi, () => v(d.origem.trim()));
}

/** Id da mensagem no Gmail a partir da pendente (o motor grava "email_" + id da mensagem). */
export function gmailIdDaPendente(p?: Pick<Pendente, 'id' | 'tipo'> | null): string {
  if (!p || p.tipo !== 'email' || !p.id.startsWith('email_')) return '';
  return p.id.slice('email_'.length);
}

/** "Fulano <fulano@pm.sp.gov.br>" ou "Fulano [mailto:fulano@pm.sp.gov.br]" -> "fulano@pm.sp.gov.br" (vira o Para da resposta). */
export function enderecoDoRemetente(remetente?: string): string {
  const m = /[^\s<>"'(),;:[\]]+@[^\s<>"'(),;:[\]]+\.[^\s<>"'(),;:[\]]+/.exec(remetente ?? '');
  return m ? m[0].toLowerCase() : '';
}

/** Nome para comparar: sem acento, sem pontuação, minúsculo ("CPA/M-11 – SecOp" = "cpa m 11 secop"). */
function nomeComparavel(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Para da resposta. O Outlook da PM costuma escrever só o nome no "De:" (sem o endereço):
 * aí vale o e-mail cadastrado pelo Administrador com o mesmo nome. Sem nada, fica vazio para preencher à mão.
 */
export function paraDaResposta(remetente: string | undefined, contatos: readonly { nome: string; email: string }[]): string {
  const endereco = enderecoDoRemetente(remetente);
  if (endereco) return endereco;
  const nome = nomeComparavel(remetente ?? '');
  if (!nome) return '';
  // Cadastro com vários e-mails (separados por ";"): todos entram, separados por vírgula.
  return listaEmails(contatos.find((c) => nomeComparavel(c.nome) === nome)?.email ?? '').join(', ');
}

/** "OFÍCIO Nº 8BPMM-2219/03/26 - Policiamento do evento" */
export function assuntoDoEmail(tipo: string, numero: string, demanda: string): string {
  return limitarAssunto(`${tituloDoTipo(tipo)} Nº ${numero} - ${demanda.replace(/\s+/g, ' ').trim()}`);
}

/** O Gmail recusa assunto muito longo ("Argumento grande demais: subject"): corta com reticências. */
export const LIMITE_ASSUNTO_EMAIL = 200;
export function limitarAssunto(assunto: string): string {
  return assunto.length <= LIMITE_ASSUNTO_EMAIL ? assunto : `${assunto.slice(0, LIMITE_ASSUNTO_EMAIL - 1).trimEnd()}…`;
}

/** Prévia antes de salvar: o nº ainda não existe ("8BPMM-____/03/26"). */
export function numeroProvisorio(dataEntrada: string): string {
  return `${PREFIXO_DOCUMENTO}____/${NUMERO_SECAO}/${dataEntrada.slice(2, 4)}`;
}

const NUMERO_PROVISORIO = new RegExp(`${PREFIXO_DOCUMENTO}____/${NUMERO_SECAO}/\\d{2}`, 'g');

/** Ao enviar: o "8BPMM-____/03/26" que o usuário viu no texto vira o nº de verdade. */
export function trocarNumeroProvisorio(texto: string, numero: string): string {
  return texto.replace(NUMERO_PROVISORIO, numero);
}

export type TextoEmail = { ao: string; corpo: string };

/**
 * O usuário vê o texto do modelo já pronto (sem {demanda}, {numero}…). Quando a demanda muda, o texto
 * acompanha; o que a pessoa já editou à mão fica como ela deixou.
 * fonte = texto do modelo (com as variáveis); preenchido = o que o portal pôs no campo da última vez.
 */
export function preencherDoModelo(
  atual: TextoEmail,
  fonte: TextoEmail | null,
  preenchido: TextoEmail,
  d: DadosModelo,
): { texto: TextoEmail; preenchido: TextoEmail } {
  if (!fonte) return { texto: atual, preenchido };
  const novo = { ao: aplicarModelo(fonte.ao, d), corpo: aplicarModelo(fonte.corpo, d) };
  return {
    texto: {
      ao: atual.ao === preenchido.ao ? novo.ao : atual.ao,
      corpo: atual.corpo === preenchido.corpo ? novo.corpo : atual.corpo,
    },
    preenchido: novo,
  };
}
