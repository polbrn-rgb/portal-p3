import { doc, FieldPath, onSnapshot, setDoc, type Firestore } from 'firebase/firestore';
import { chaveMapa, type DadosMapa } from '../domain/mapaForca';

// config/mapaForca (a P/3 lê e grava: regras de config/{id}): padrão de cada operação, link da planilha de
// resultado de cada operação e o último envio de números de cada operação (envios[chaveMapa(operação)]: o motor
// grava na linha 2 e responde no status).
const REF = 'config/mapaForca';

export type EnvioNumeros = { status: 'pedido' | 'gravado' | 'erro'; planilha: string; numeros: Record<string, string>; resultado?: string };
export type ConfigMapa = { modelos: Record<string, DadosMapa>; planilhas: Record<string, string>; envios: Record<string, EnvioNumeros> };

export function observarConfigMapa(db: Firestore, ok: (m: ConfigMapa) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(doc(db, REF), (s) => ok({ modelos: {}, planilhas: {}, envios: {}, ...s.data() }), erro);
}

/** Guarda o padrão da operação (a próxima vez já vem preenchido). */
export const salvarModeloMapa = (db: Firestore, d: DadosMapa) =>
  setDoc(doc(db, REF), { modelos: { [d.operacao.trim().toUpperCase()]: { ...d, operacao: d.operacao.trim().toUpperCase() } } }, { merge: true });

/** Pede ao motor os números na planilha (troca o envio da operação inteiro) e guarda o link da operação. */
export const pedirNumerosNaPlanilha = (db: Firestore, operacao: string, planilha: string, numeros: Record<string, string>) =>
  setDoc(
    doc(db, REF),
    { envios: { [chaveMapa(operacao)]: { status: 'pedido', planilha, numeros, resultado: '' } }, planilhas: { [operacao]: planilha } },
    { mergeFields: [new FieldPath('envios', chaveMapa(operacao)), new FieldPath('planilhas', operacao)] },
  );
