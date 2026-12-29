import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  where,
  type Firestore,
} from 'firebase/firestore';
import type { DadosDemanda } from '../domain/demanda';
import { hojeISO } from '../domain/datas';
import { contatosDe, normalizarContato, type ContatoEmail } from '../domain/contatoEmail';
import { destinatariosDe } from '../domain/destinatario';
import { bloqueadosDe, liberadosDepois } from '../domain/emailBloqueado';
import { aplicarModelo, assuntoDoEmail, limitarAssunto, modelosDe, trocarNumeroProvisorio, type ModeloEmail, type ModoEmail } from '../domain/modeloEmail';
import {
  CID_CHEFE,
  CID_TRANSMISSOR,
  idAssinatura,
  listaEmails,
  montarHtmlEmail,
  numeroMensagem,
  type AnexoEmail,
  type Assinatura,
  type DadosAssinatura,
  type AtalhoEmail,
  type DadosEmail,
  type EmailEnviado,
  type PedidoEmail,
  type ConteudoEmail,
  type EmailExtra,
  tituloDoTipo,
} from '../domain/email';
import { apagarArquivo, enviarArquivo } from './arquivos';
import { tipoDoAnexo } from '../domain/anexoEmail';
import { criarDemandaNumerada } from './demandas';

// Atalho de e-mail: o portal grava o pedido em emails/{id} (status "pedido") e o motor (Apps Script)
// envia pelo Gmail da P/3, com as assinaturas (assinaturas/{id}) como imagens no corpo e os anexos.
// Os últimos Para/Cc de cada atalho ficam em config/emails para virem preenchidos da próxima vez.

export function observarAssinaturas(db: Firestore, ok: (l: Assinatura[]) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(
    collection(db, 'assinaturas'),
    (s) => ok(s.docs.map((d) => ({ ...(d.data() as Omit<Assinatura, 'id'>), id: d.id }))),
    erro,
  );
}

/** Grava os dados da assinatura de um Responsável (a imagem é desenhada pelo portal na hora do e-mail). */
export async function salvarAssinatura(db: Firestore, id: string, d: DadosAssinatura): Promise<void> {
  await setDoc(doc(db, 'assinaturas', id), {
    nome: d.nome,
    re: d.re.trim(),
    nomeCompleto: d.nomeCompleto.trim(),
    posto: d.posto.trim(),
    cargo: (d.cargo ?? '').trim(),
    atualizadoEm: serverTimestamp(),
  });
}

/** Grava a assinatura de um comandante (substituto do Capitão), sem mexer em qual está em uso. */
export async function salvarComandante(db: Firestore, id: string, d: DadosAssinatura): Promise<void> {
  await setDoc(
    doc(db, 'assinaturas', id),
    { nome: d.nome.trim(), re: d.re.trim(), nomeCompleto: d.nomeCompleto.trim(), posto: d.posto.trim(), cargo: (d.cargo ?? '').trim(), comandante: true, atualizadoEm: serverTimestamp() },
    { merge: true },
  );
}

export async function excluirComandante(db: Firestore, id: string): Promise<void> {
  await deleteDoc(doc(db, 'assinaturas', id));
}

/** Marca qual assinatura vai em todos os e-mails (id vazio = volta para a do Capitão). */
export async function usarAssinaturaChefe(db: Firestore, lista: Assinatura[], id: string): Promise<void> {
  const lote = writeBatch(db);
  for (const a of lista) if (!!a.emUso !== (a.id === id)) lote.update(doc(db, 'assinaturas', a.id), { emUso: a.id === id });
  await lote.commit();
}

export const assinaturaDe = (lista: Assinatura[], nome: string) => lista.find((a) => a.id === idAssinatura(nome));

export type UltimosEnderecos = { para: string; cc: string };

export async function ultimosEnderecos(db: Firestore, atalho: AtalhoEmail): Promise<UltimosEnderecos | null> {
  const s = await getDoc(doc(db, 'config', 'emails'));
  const v = s.exists() ? (s.data() as Record<string, UltimosEnderecos>)[atalho] : undefined;
  return v ?? null;
}

export function observarEmails(
  db: Firestore,
  atalho: AtalhoEmail,
  refId: string,
  ok: (l: EmailEnviado[]) => void,
  erro: (e: Error) => void,
): () => void {
  return onSnapshot(
    query(collection(db, 'emails'), where('atalho', '==', atalho), where('refId', '==', refId)),
    (s) => {
      const lista = s.docs.map((d) => ({ ...(d.data() as PedidoEmail), id: d.id }) as EmailEnviado);
      lista.sort((a, b) => b.demandaNumero - a.demandaNumero);
      ok(lista);
    },
    erro,
  );
}

export type PedidoAtalho = {
  atalho: AtalhoEmail;
  refId: string;
  email: DadosEmail;
  /** Linha que entra no Numerador (dá o nº da mensagem). */
  demanda: DadosDemanda;
  anexos: AnexoEmail[];
  /** Assinaturas já desenhadas (data URL PNG). */
  imagens: { chefe: string; transmissor: string };
  arquivos?: readonly File[];
};

/**
 * Guarda os anexos no banco (só até o motor enviar; ele apaga depois). O progresso vai de 0 a 1 somando todos.
 * Se um falhar no meio, apaga os que já subiram para não sobrar nada no banco.
 */
async function enviarAnexos(db: Firestore, arquivos: readonly File[] = [], aoProgredir?: (feito: number) => void): Promise<AnexoEmail[]> {
  const total = arquivos.reduce((s, a) => s + a.size, 0) || 1;
  const feitos: AnexoEmail[] = [];
  let antes = 0;
  try {
    for (const arq of arquivos) {
      const a = await enviarArquivo(db, arq, (f) => aoProgredir?.((antes + f * arq.size) / total), tipoDoAnexo(arq.name));
      feitos.push({ tipo: 'arquivo', id: a.id, nome: a.nome });
      antes += arq.size;
    }
  } catch (e) {
    await Promise.all(feitos.map((f) => apagarArquivo(db, f.id).catch(() => undefined)));
    throw e;
  }
  return feitos;
}

/** Lança no Numerador, monta o e-mail com o nº e põe na fila do motor. Devolve o nº da demanda. */
export async function enviarEmailAtalho(db: Firestore, p: PedidoAtalho, aoProgredir?: (feito: number) => void): Promise<number> {
  const anexos = [...p.anexos, ...(await enviarAnexos(db, p.arquivos, aoProgredir))];
  const { numero, numeroDocumento } = await criarDemandaNumerada(db, p.demanda);
  const nMsg = numeroMensagem({ numero, numeroDocumento, dataEntrada: p.demanda.dataEntrada });
  const pedido: PedidoEmail = {
    atalho: p.atalho,
    refId: p.refId,
    para: listaEmails(p.email.para),
    cc: listaEmails(p.email.cc),
    assunto: limitarAssunto(`MENSAGEM ELETRÔNICA Nº ${nMsg} - ${p.email.assunto.trim()}`),
    numeroMensagem: nMsg,
    demandaNumero: numero,
    transmissor: idAssinatura(p.email.transmissor),
    html: montarHtmlEmail(
      { data: p.demanda.dataEntrada, numeroMensagem: nMsg, ao: p.email.ao.trim(), assunto: p.email.assunto.trim(), corpo: p.email.corpo },
      { chefe: `cid:${CID_CHEFE}`, transmissor: `cid:${CID_TRANSMISSOR}` },
    ),
    anexos,
    imagens: p.imagens,
    status: 'pedido',
  };
  await addDoc(collection(db, 'emails'), { ...pedido, criadoEm: serverTimestamp() });
  await setDoc(doc(db, 'config', 'emails'), { [p.atalho]: { para: p.email.para.trim(), cc: p.email.cc.trim() } }, { merge: true });
  return numero;
}

/** Deu erro no envio: põe de novo na fila (mesmo nº, sem lançar outra demanda). */
export async function reenviarEmail(db: Firestore, id: string): Promise<void> {
  await updateDoc(doc(db, 'emails', id), { status: 'pedido', erro: '' });
}

// ---------- E-mail pelo Numerador ----------
// Modelos de texto em config/modelosEmail (o Administrador grava; a P/3 só lê).

export function observarModelosEmail(db: Firestore, ok: (l: ModeloEmail[]) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(doc(db, 'config', 'modelosEmail'), (s) => ok(modelosDe(s.exists() ? s.data() : undefined)), erro);
}

const gravavel = (itens: readonly ModeloEmail[]) => ({
  itens: itens.map((m) => ({ id: m.id, nome: m.nome.trim(), modo: m.modo, ao: m.ao.trim(), corpo: m.corpo.trim() })),
  atualizadoEm: serverTimestamp(),
});

export async function salvarModelosEmail(db: Firestore, itens: readonly ModeloEmail[]): Promise<void> {
  await setDoc(doc(db, 'config', 'modelosEmail'), gravavel(itens));
}

/** Muda a lista a partir do que está no banco agora (dois Administradores ao mesmo tempo não se apagam). */
export async function alterarModelosEmail(db: Firestore, mudar: (atual: ModeloEmail[]) => ModeloEmail[]): Promise<void> {
  const ref = doc(db, 'config', 'modelosEmail');
  await runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    tx.set(ref, gravavel(mudar(modelosDe(s.exists() ? s.data() : undefined))));
  });
}

export type PedidoDemanda = {
  /** A demanda já gravada no Numerador (dá o nº). */
  demanda: { numero: number; numeroDocumento?: string; dataEntrada: string; tipoSaida: string; saida: string; numeroOrigem: string };
  modo: ModoEmail;
  email: DadosEmail;
  /** Responder/encaminhar: o e-mail que chegou (citado no fim). */
  original?: ConteudoEmail['original'];
  /** Encaminhar: id da mensagem no Gmail (o motor junta os anexos dela). */
  gmailId?: string;
  imagens: { chefe: string; transmissor: string };
  arquivos?: readonly File[];
  extra?: EmailExtra;
};

/** Põe na fila do motor o e-mail de uma demanda já numerada (não lança outra linha no Numerador). */
export async function enviarEmailDemanda(db: Firestore, p: PedidoDemanda, aoProgredir?: (feito: number) => void): Promise<void> {
  const anexos = await enviarAnexos(db, p.arquivos, aoProgredir);
  const d = p.demanda;
  const nMsg = numeroMensagem(d);
  const assunto = d.saida.replace(/\s+/g, ' ').trim();
  // O texto já vem pronto, com "8BPMM-____/03/AA" no lugar do nº (só aqui ele existe); {demanda}… escritos à mão também valem.
  const vars = { demanda: assunto, numero: nMsg, tipo: d.tipoSaida, origem: d.numeroOrigem };
  const pedido: PedidoEmail = {
    atalho: 'numerador',
    refId: String(d.numero),
    para: listaEmails(p.email.para),
    cc: listaEmails(p.email.cc),
    assunto: assuntoDoEmail(p.extra?.titulo ?? d.tipoSaida, nMsg, p.extra?.assunto ?? assunto),
    numeroMensagem: nMsg,
    demandaNumero: d.numero,
    transmissor: idAssinatura(p.email.transmissor),
    html: montarHtmlEmail(
      {
        data: hojeISO(),
        numeroMensagem: nMsg,
        titulo: tituloDoTipo(d.tipoSaida),
        ao: trocarNumeroProvisorio(aplicarModelo(p.email.ao, vars), nMsg).trim(),
        assunto,
        corpo: trocarNumeroProvisorio(aplicarModelo(p.email.corpo, vars), nMsg),
        ...(p.original && p.modo !== 'novo' ? { original: p.original } : {}),
        ...p.extra,
      },
      { chefe: `cid:${CID_CHEFE}`, transmissor: `cid:${CID_TRANSMISSOR}` },
    ),
    anexos,
    imagens: p.imagens,
    status: 'pedido',
    modo: p.modo,
    ...(p.modo === 'encaminhar' && p.gmailId ? { gmailId: p.gmailId } : {}),
  };
  await addDoc(collection(db, 'emails'), { ...pedido, criadoEm: serverTimestamp() });
  if (p.modo === 'novo') {
    await setDoc(doc(db, 'config', 'emails'), { numerador: { para: p.email.para.trim(), cc: p.email.cc.trim() } }, { merge: true });
  }
}

// ---------- E-mails cadastrados (config/contatosEmail): o Administrador grava; a P/3 só lê ----------

export function observarContatosEmail(db: Firestore, ok: (l: ContatoEmail[]) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(doc(db, 'config', 'contatosEmail'), (s) => ok(contatosDe(s.exists() ? s.data() : undefined)), erro);
}

/** Muda a lista a partir do que está no banco agora (dois Administradores ao mesmo tempo não se apagam). */
export async function alterarContatosEmail(db: Firestore, mudar: (atual: ContatoEmail[]) => ContatoEmail[]): Promise<void> {
  const ref = doc(db, 'config', 'contatosEmail');
  await runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    const itens = mudar(contatosDe(s.exists() ? s.data() : undefined)).map(normalizarContato);
    // merge: os destinatários do "Ao" ficam no mesmo documento.
    tx.set(ref, { itens, atualizadoEm: serverTimestamp() }, { merge: true });
  });
}

// ---------- Destinatários do "Ao" (config/contatosEmail, campo destinatarios): o Administrador grava; a P/3 só lê ----------

export function observarDestinatarios(db: Firestore, ok: (l: string[]) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(doc(db, 'config', 'contatosEmail'), (s) => ok(destinatariosDe(s.exists() ? s.data() : undefined)), erro);
}

/** Muda a lista a partir do que está no banco agora, sem mexer nos e-mails cadastrados. */
export async function alterarDestinatarios(db: Firestore, mudar: (atual: string[]) => string[]): Promise<void> {
  const ref = doc(db, 'config', 'contatosEmail');
  await runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    const destinatarios = mudar(destinatariosDe(s.exists() ? s.data() : undefined));
    tx.set(ref, { destinatarios, atualizadoEm: serverTimestamp() }, { merge: true });
  });
}

// ---------- E-mails bloqueados (config/emailsBloqueados): o Administrador grava; o motor lê ----------

export function observarEmailsBloqueados(db: Firestore, ok: (l: string[]) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(doc(db, 'config', 'emailsBloqueados'), (s) => ok(bloqueadosDe(s.exists() ? s.data() : undefined)), erro);
}

/** Muda a lista a partir do que está no banco agora (dois Administradores ao mesmo tempo não se apagam). */
export async function alterarEmailsBloqueados(db: Firestore, mudar: (atual: string[]) => string[]): Promise<void> {
  const ref = doc(db, 'config', 'emailsBloqueados');
  await runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    const dados = s.exists() ? s.data() : undefined;
    const itens = bloqueadosDe({ itens: mudar(bloqueadosDe(dados)) });
    tx.set(ref, { itens, liberados: liberadosDepois(dados, itens), atualizadoEm: serverTimestamp() });
  });
}
