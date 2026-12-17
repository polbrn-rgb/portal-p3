import { collection, doc, onSnapshot, serverTimestamp, setDoc, type Firestore } from 'firebase/firestore';
import { validarEdicaoCfp, type DadosEdicaoCfp, type PedidoCfp } from '../domain/agenda';
import { cutucarMotor } from '../lib/motor';

// Eventos da agenda do CFP, copiados pelo motor (Apps Script) para agendaCfp/eventos.
export type MissaoCfp = { id: string; titulo: string; inicio: string; fim: string; pastaUrl: string; numero: number };
export type AgendaCfp = { eventos: MissaoCfp[]; conferidoEm: string };

/** null = o motor ainda não leu a agenda. */
export function observarAgendaCfp(
  db: Firestore,
  aoMudar: (agenda: AgendaCfp | null) => void,
  aoFalhar: (erro: Error) => void,
): () => void {
  return onSnapshot(
    doc(db, 'agendaCfp', 'eventos'),
    (s) => {
      if (!s.exists()) return aoMudar(null);
      const d = s.data() as Partial<AgendaCfp>;
      aoMudar({ eventos: d.eventos ?? [], conferidoEm: d.conferidoEm ?? '' });
    },
    aoFalhar,
  );
}

// Pedidos de mudança na agenda do CFP (só a P/3). O motor aplica no Google, relê a agenda e apaga o pedido.
export const COLECAO_EDICOES_CFP = 'edicoesAgendaCfp';

/** Um pedido por evento (id = id do evento): pedir de novo substitui o anterior. */
export async function pedirEdicaoCfp(db: Firestore, eventoId: string, dados: DadosEdicaoCfp | 'excluir', por: string): Promise<void> {
  const excluir = dados === 'excluir';
  const d = excluir ? { titulo: '', inicio: '', fim: '' } : { ...dados, titulo: dados.titulo.trim() };
  if (!excluir) {
    const erros = Object.values(validarEdicaoCfp(d));
    if (erros.length) throw new Error(erros[0]);
  }
  await setDoc(doc(db, COLECAO_EDICOES_CFP, idDoPedido(eventoId)), { eventoId, excluir, ...d, status: 'pedido', pedidoPor: por, pedidoEm: serverTimestamp() });
  cutucarMotor();
}

/** O id do Google tem "@google.com": vira um id de documento válido. */
export const idDoPedido = (eventoId: string) => eventoId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 300);

export function observarEdicoesCfp(db: Firestore, aoMudar: (lista: PedidoCfp[]) => void, aoFalhar: (erro: Error) => void): () => void {
  return onSnapshot(
    collection(db, COLECAO_EDICOES_CFP),
    (s) =>
      aoMudar(
        s.docs.map((x) => {
          const d = x.data();
          return { id: x.id, eventoId: d.eventoId, excluir: !!d.excluir, titulo: d.titulo ?? '', inicio: d.inicio ?? '', fim: d.fim ?? '', status: d.status === 'erro' ? 'erro' : 'pedido', erro: d.erro };
        }),
      ),
    aoFalhar,
  );
}
