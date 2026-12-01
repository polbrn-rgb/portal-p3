import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Firestore,
  type QuerySnapshot,
} from 'firebase/firestore';
import type { Encaminhamento } from '../domain/encaminhamento';
import type { UnidadeId } from '../domain/unidades';

// Recebe o Firestore por parâmetro para poder ser testado no emulador.

function lista(s: QuerySnapshot): Encaminhamento[] {
  return s.docs.map((d) => ({ ...(d.data() as Omit<Encaminhamento, 'id'>), id: d.id }));
}

type Ouvinte = (lista: Encaminhamento[]) => void;
type Falha = (erro: Error) => void;

// ---------- P/3 ----------

/** Os encaminhamentos de uma demanda (a P/3 vê se cada Cia já visualizou). */
export function observarDaDemanda(db: Firestore, demandaId: string, aoMudar: Ouvinte, aoFalhar: Falha): () => void {
  const q = query(collection(db, 'encaminhamentos'), where('demandaId', '==', demandaId));
  return onSnapshot(q, (s) => aoMudar(lista(s)), aoFalhar);
}

// ---------- Cia ----------

/** Os 100 encaminhamentos mais recentes da Cia, em tempo real. */
export function observarDaUnidade(db: Firestore, unidade: UnidadeId, aoMudar: Ouvinte, aoFalhar: Falha): () => void {
  const q = query(
    collection(db, 'encaminhamentos'),
    where('unidadeId', '==', unidade),
    orderBy('numero', 'desc'),
    limit(100),
  );
  return onSnapshot(q, (s) => aoMudar(lista(s)), aoFalhar);
}

export async function marcarVisualizado(db: Firestore, e: Encaminhamento): Promise<void> {
  if (e.status !== 'novo') return;
  await updateDoc(doc(db, 'encaminhamentos', e.id), { status: 'visualizado', lidoEm: serverTimestamp() });
}
