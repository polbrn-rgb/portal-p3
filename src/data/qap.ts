import { collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, where, type Firestore } from 'firebase/firestore';
import { EMAILS_QAP, lerRelatos, lerValoresQap, type EnvioQap, type LancamentoQap, type QapCompilado, type StatusEnvioQap } from '../domain/qap';
import type { UnidadeId } from '../domain/unidades';
import { COLECAO_PRODUCAO_QAP } from './producao';

// QAP (ver domain/qap.ts): itens do QAP de cada lançamento (producaoQap) e os pedidos de envio (qapEnvios/{dia}).
export const COLECAO_ENVIOS_QAP = 'qapEnvios';

const paraLancamentoQap = (id: string, x: Record<string, unknown>): LancamentoQap => ({
  id,
  unidadeId: x.unidadeId as UnidadeId,
  data: String(x.data ?? ''),
  valores: lerValoresQap(x.valores),
  relatos: lerRelatos(x.relatos),
});

/** O QAP de um lançamento (formulário da Cia). null = ainda não tem. Uma leitura. */
export async function buscarQapDoLancamento(db: Firestore, id: string): Promise<LancamentoQap | null> {
  const s = await getDoc(doc(db, COLECAO_PRODUCAO_QAP, id));
  return s.exists() ? paraLancamentoQap(s.id, s.data()) : null;
}

/** Sala do batalhão: o QAP de todas as unidades no dia de serviço. ~1 leitura por pelotão que lançou. */
export async function buscarQapDoDia(db: Firestore, dia: string): Promise<LancamentoQap[]> {
  const s = await getDocs(query(collection(db, COLECAO_PRODUCAO_QAP), where('data', '==', dia)));
  return s.docs.map((d) => paraLancamentoQap(d.id, d.data()));
}

/** Acompanha o pedido de envio do dia (status que o motor grava). */
export function observarEnvioQap(db: Firestore, dia: string, ok: (e: EnvioQap | null) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(
    doc(db, COLECAO_ENVIOS_QAP, dia),
    (s) => ok(s.exists() ? ({ ...(s.data() as EnvioQap), dia: s.id } as EnvioQap) : null),
    erro,
  );
}

/** Pede ao motor: preencher a aba do dia na planilha do mês e enviar aos e-mails do QAP. */
export async function pedirEnvioQap(
  db: Firestore,
  p: QapCompilado & { dia: string; assunto: string; corpo: string; por: string },
): Promise<void> {
  const status: StatusEnvioQap = 'pedido';
  await setDoc(doc(db, COLECAO_ENVIOS_QAP, p.dia), {
    dia: p.dia,
    para: [...EMAILS_QAP],
    assunto: p.assunto.trim(),
    corpo: p.corpo.trim(),
    valores: p.valores,
    textos: p.textos,
    ocorrencias: p.ocorrencias.map((o) => ({ linha: o })),
    elaborado: p.por,
    pedidoPor: p.por,
    pedidoEm: serverTimestamp(),
    status,
  });
}
