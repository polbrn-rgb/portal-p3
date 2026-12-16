import { doc, onSnapshot, updateDoc, type Firestore } from 'firebase/firestore';
import { limparNomePasta, type PastasExistentes, type PedidoPasta } from '../domain/pastaServidor';

// Pasta no servidor local: o portal grava o pedido na demanda e o vigia (scripts/pastas.ts) cria.

/** Marca a demanda para ganhar pasta. O vigia vê o status 'pendente', cria e troca para 'criada'. */
export async function pedirPastaServidor(db: Firestore, demandaId: string, p: PedidoPasta): Promise<void> {
  await updateDoc(doc(db, 'demandas', demandaId), {
    pastaServidor: {
      modo: p.modo,
      pasta: p.modo === 'mes' ? '' : p.modo === 'existente' ? p.pasta : limparNomePasta(p.pasta),
      subpasta: limparNomePasta(p.subpasta),
      status: 'pendente',
    },
  });
}

/** Pastas que já existem no servidor em cada raiz, no ano (publicadas pelo vigia). */
export function observarPastasExistentes(
  db: Firestore,
  ano: string,
  ok: (p: PastasExistentes | null) => void,
  erro: (e: Error) => void,
): () => void {
  return onSnapshot(
    doc(db, 'pastasServidor', ano),
    (s) => ok(s.exists() ? ((s.data().raizes ?? {}) as PastasExistentes) : null),
    erro,
  );
}
