import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Firestore,
  type Query,
} from 'firebase/firestore';
import {
  normalizarLinkPlanilha,
  validarPlanilha,
  type DestinoPlanilha,
  type DonoPlanilha,
  type Planilha,
} from '../domain/planilhas';

// Planilhas Compartilhadas (coleção "planilhasCompartilhadas"). As regras do Firestore conferem quem vê e quem mexe.
export const COLECAO_PLANILHAS = 'planilhasCompartilhadas';

function conferir(nome: string, link: string): { nome: string; url: string } {
  const erros = validarPlanilha(nome, link);
  const primeiro = erros.nome ?? erros.link;
  if (primeiro) throw new Error(primeiro);
  return { nome: nome.trim(), url: normalizarLinkPlanilha(link) as string };
}

export async function adicionarPlanilha(
  db: Firestore,
  p: { dono: DonoPlanilha; nome: string; link: string; destinos: DestinoPlanilha[]; criadoPor: string },
): Promise<string> {
  const ref = await addDoc(collection(db, COLECAO_PLANILHAS), {
    ...conferir(p.nome, p.link),
    dono: p.dono,
    destinos: p.destinos,
    criadoPor: p.criadoPor.trim().slice(0, 120),
    criadoEm: serverTimestamp(),
    atualizadoEm: serverTimestamp(),
  });
  return ref.id;
}

export async function editarPlanilha(db: Firestore, id: string, nome: string, link: string): Promise<void> {
  await updateDoc(doc(db, COLECAO_PLANILHAS, id), { ...conferir(nome, link), atualizadoEm: serverTimestamp() });
}

export async function mudarDestinos(db: Firestore, id: string, destinos: DestinoPlanilha[]): Promise<void> {
  await updateDoc(doc(db, COLECAO_PLANILHAS, id), { destinos, atualizadoEm: serverTimestamp() });
}

export async function removerPlanilha(db: Firestore, id: string): Promise<void> {
  await deleteDoc(doc(db, COLECAO_PLANILHAS, id));
}

function ler(dados: Record<string, unknown>, id: string): Planilha {
  return {
    id,
    nome: String(dados.nome ?? ''),
    url: String(dados.url ?? ''),
    dono: dados.dono as DonoPlanilha,
    destinos: Array.isArray(dados.destinos) ? (dados.destinos as DestinoPlanilha[]) : [],
    criadoPor: String(dados.criadoPor ?? ''),
  };
}

/** Junta várias consultas numa lista só (sem repetir), em tempo real. */
function observarVarias(consultas: Query[], aoMudar: (l: Planilha[]) => void, aoFalhar: (e: Error) => void): () => void {
  const partes: (Planilha[] | undefined)[] = consultas.map(() => undefined);
  const paradas = consultas.map((q, i) =>
    onSnapshot(
      q,
      (s) => {
        partes[i] = s.docs.map((d) => ler(d.data(), d.id));
        if (partes.some((p) => p === undefined)) return;
        const porId = new Map<string, Planilha>();
        partes.flat().forEach((p) => p && porId.set(p.id, p));
        aoMudar([...porId.values()]);
      },
      aoFalhar,
    ),
  );
  return () => paradas.forEach((parar) => parar());
}

const colecao = (db: Firestore) => collection(db, COLECAO_PLANILHAS);

/** As que o dono cadastrou (P/3 ou a Cia). */
export function observarDoDono(db: Firestore, dono: DonoPlanilha, aoMudar: (l: Planilha[]) => void, aoFalhar: (e: Error) => void) {
  return observarVarias([query(colecao(db), where('dono', '==', dono))], aoMudar, aoFalhar);
}

/** As compartilhadas com um destino (Cia, Sala do batalhão ou Sala da Cia). */
export function observarRecebidas(db: Firestore, destino: DestinoPlanilha, aoMudar: (l: Planilha[]) => void, aoFalhar: (e: Error) => void) {
  return observarVarias([query(colecao(db), where('destinos', 'array-contains', destino))], aoMudar, aoFalhar);
}
