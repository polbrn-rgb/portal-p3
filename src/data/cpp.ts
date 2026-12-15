import { doc, FieldPath, onSnapshot, setDoc, type Firestore } from 'firebase/firestore';
import { modeloDoForm, type FormCpp, type PedidoCpp } from '../domain/cpp';

// config/geradorCpp (só a P/3: regras de config/{id}): os dados salvos de cada operação (locais e horários, para
// a próxima vez) e o último pedido de geração. O motor (apps-script/Cpp.gs) cria a pasta e os PDFs e responde no
// pedido: status 'gerando' → 'gerado' (com o link da pasta) ou 'erro'. Depois de gerado, o pedido fica sem os CPPs.
const REF = 'config/geradorCpp';

export type ModeloCpp = ReturnType<typeof modeloDoForm>;
export type StatusCpp = { status: 'pedido' | 'gerando' | 'gerado' | 'erro'; pasta: string; pastaCriada?: string; link?: string; resultado?: string };
export type ConfigCpp = { modelos: Record<string, ModeloCpp>; pedido?: StatusCpp };

export function observarConfigCpp(db: Firestore, ok: (c: ConfigCpp) => void, erro: (e: Error) => void): () => void {
  return onSnapshot(doc(db, REF), (s) => ok({ modelos: {}, ...s.data() } as ConfigCpp), erro);
}

/** Pede a geração ao motor (troca o pedido anterior inteiro) e guarda os dados da operação para a próxima vez. */
export function pedirCpps(db: Firestore, f: FormCpp, pedido: PedidoCpp) {
  const modelo = modeloDoForm(f);
  return setDoc(
    doc(db, REF),
    { pedido: { ...pedido, status: 'pedido', pedidoEm: new Date().toISOString() }, modelos: { [modelo.operacao]: modelo } },
    { mergeFields: ['pedido', new FieldPath('modelos', modelo.operacao)] },
  );
}
