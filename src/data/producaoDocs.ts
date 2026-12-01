import { doc, onSnapshot, setDoc, type Firestore } from 'firebase/firestore';

// config/producaoDocs: a partir de que mês os documentos mensais vêm pré-preenchidos pela produção dos pelotões.
// Todos os logados leem; só o Administrador grava (regras). Sem início = desligado.
const REF = 'config/producaoDocs';

export function observarInicioProducao(db: Firestore, ok: (inicio: string | null) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(doc(db, REF), (s) => ok((s.data()?.inicio as string | undefined) || null), erro);
}

export function salvarInicioProducao(db: Firestore, inicio: string | null): Promise<void> {
  return setDoc(doc(db, REF), { inicio: inicio ?? '' });
}
