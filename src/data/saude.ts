import { doc, onSnapshot, type Firestore } from 'firebase/firestore';
import type { SaudeMotor } from '../domain/saude';

// saude/motor: resumo que o motor (Apps Script) grava no fim de cada rodada. Só o Administrador lê (regras).
export function observarSaude(db: Firestore, ok: (s: SaudeMotor | null) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(doc(db, 'saude/motor'), (s) => ok((s.data() as SaudeMotor | undefined) ?? null), erro);
}
