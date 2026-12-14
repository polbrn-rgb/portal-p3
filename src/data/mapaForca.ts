import { doc, onSnapshot, setDoc, type Firestore } from 'firebase/firestore';
import type { DadosMapa } from '../domain/mapaForca';

// Padrão de cada operação do Mapa Força (config/mapaForca): a P/3 lê e grava (regras de config/{id}).
const REF = 'config/mapaForca';

export type ModelosMapa = Record<string, DadosMapa>;

export function observarModelosMapa(db: Firestore, ok: (m: ModelosMapa) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(doc(db, REF), (s) => ok((s.data()?.modelos as ModelosMapa) ?? {}), erro);
}

/** Guarda o padrão da operação (a próxima vez já vem preenchido). */
export const salvarModeloMapa = (db: Firestore, d: DadosMapa) =>
  setDoc(doc(db, REF), { modelos: { [d.operacao.trim().toUpperCase()]: { ...d, operacao: d.operacao.trim().toUpperCase() } } }, { merge: true });
