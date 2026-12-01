import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, runTransaction, serverTimestamp, setDoc, where, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { excluirProducao, salvarProducao } from '../../src/data/producao';
import { buscarQapDoDia, buscarQapDoLancamento, pedirEnvioQap } from '../../src/data/qap';
import { itensZerados } from '../../src/domain/producao';
import { compilarQap, EMAILS_QAP, relatosVazios, valoresQapZerados } from '../../src/domain/qap';

let env: RulesTestEnvironment;
let n = 0;
const como = (claims: Record<string, string>) => env.authenticatedContext(`u${n++}`, claims).firestore() as unknown as Firestore;
const cia = (u: string) => como({ perfil: 'unidade', unidade: u });
const sala = () => como({ perfil: 'sala' });

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-portal-p3', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
afterAll(async () => env.cleanup());
beforeEach(async () => env.clearFirestore());

const ID = '1cia_2026-11-20_pelA';
const lancamento = (qap = { valores: { ...valoresQapZerados(), telefonemas: 4, dispTaser: 1 }, relatos: { ...relatosVazios(), taser: 'BOPM 1; Sd PM X' } }) => ({
  unidade: '1cia' as const,
  data: '2026-11-20',
  pelotao: 'pelA' as const,
  turno: 'dia' as const,
  itens: { ...itensZerados(), ocorrencias: 3 },
  taloes: [{ numero: '1', bopc: 'B1', data: '2026-11-20', natureza: 'roubo' as const, dp: '30º DP', bopm: 'A1', hora: '10:00' }],
  por: 'Sd PM SALA (RE 1)',
  qap,
});

/** Grava o lançamento direto, com um QAP qualquer (para testar o que as regras barram). */
function gravarCom(db: Firestore, qapDoc: Record<string, unknown>) {
  const ref = doc(db, 'producao', ID);
  return runTransaction(db, async (tx) => {
    await tx.get(ref);
    tx.set(doc(db, 'producaoQap', ID), qapDoc);
    tx.set(ref, {
      unidadeId: '1cia', data: '2026-11-20', mes: '2026-11', pelotao: 'pelA', turno: 'dia', itens: itensZerados(), taloes: [],
      lancadoPor: 'x', lancadoEm: serverTimestamp(), atualizadoPor: 'x', atualizadoEm: serverTimestamp(),
    });
  });
}
const qapDoc = (extra: Record<string, unknown> = {}) => ({
  unidadeId: '1cia', data: '2026-11-20', mes: '2026-11', valores: valoresQapZerados(), relatos: relatosVazios(), por: 'x', em: serverTimestamp(), ...extra,
});

describe('QAP: itens do lançamento (producaoQap)', () => {
  test('a Cia grava com a produção, corrige e lê; a Sala do batalhão lista o dia; outra Cia e o CFP não', async () => {
    await salvarProducao(cia('1cia'), lancamento());
    await salvarProducao(cia('1cia'), lancamento({ valores: { ...valoresQapZerados(), telefonemas: 9 }, relatos: relatosVazios() }));
    const q = await buscarQapDoLancamento(cia('1cia'), ID);
    expect(q?.valores.telefonemas).toBe(9);
    expect((await buscarQapDoDia(sala(), '2026-11-20')).map((x) => x.id)).toEqual([ID]);
    await assertFails(getDoc(doc(cia('2cia'), 'producaoQap', ID)));
    await assertFails(getDocs(query(collection(como({ perfil: 'cfp' }), 'producaoQap'), where('data', '==', '2026-11-20'))));
    await assertSucceeds(getDoc(doc(como({ perfil: 'p3' }), 'producaoQap', ID)));
  });

  test('o banco barra número inválido, item desconhecido, relato longo e QAP sem lançamento', async () => {
    const db = cia('1cia');
    await assertSucceeds(gravarCom(db, qapDoc()));
    await assertFails(gravarCom(db, qapDoc({ valores: { ...valoresQapZerados(), efetivo: -1 } })));
    await assertFails(gravarCom(db, qapDoc({ valores: { ...valoresQapZerados(), efetivo: '3' } })));
    await assertFails(gravarCom(db, qapDoc({ valores: { ...valoresQapZerados(), inventado: 1 } })));
    await assertFails(gravarCom(db, qapDoc({ relatos: { ...relatosVazios(), parto: 'x'.repeat(1501) } })));
    await assertFails(gravarCom(db, qapDoc({ unidadeId: '2cia' })));
    await env.clearFirestore();
    await assertFails(setDoc(doc(db, 'producaoQap', ID), qapDoc()));
  });

  test('apagar o lançamento apaga o QAP junto; o QAP sozinho não sai', async () => {
    await salvarProducao(cia('1cia'), lancamento());
    await assertFails(deleteDoc(doc(cia('1cia'), 'producaoQap', ID)));
    await excluirProducao(cia('1cia'), { id: ID, unidadeId: '1cia', mes: '2026-11', itens: lancamento().itens, taloes: lancamento().taloes }, 'x');
    expect(await buscarQapDoLancamento(como({ perfil: 'p3' }), ID)).toBeNull();
  });

  test('lançamento sem QAP continua valendo (formulários antigos)', async () => {
    const { qap: _semQap, ...semQap } = lancamento();
    await assertSucceeds(salvarProducao(cia('1cia'), semQap));
  });
});

describe('QAP: pedido de envio (qapEnvios)', () => {
  const pedido = { dia: '2026-11-20', assunto: 'QAP - 20/11/2026', corpo: 'Segue o QAP.', por: 'Sala', ...compilarQap([], [], (x) => x) };

  test('a Sala pede e lê; a Cia e o CFP não; destinatário diferente é barrado', async () => {
    await assertSucceeds(pedirEnvioQap(sala(), pedido));
    const lido = await getDoc(doc(sala(), 'qapEnvios', '2026-11-20'));
    expect(lido.data()?.para).toEqual([...EMAILS_QAP]);
    await assertFails(pedirEnvioQap(cia('1cia'), pedido));
    await assertFails(getDoc(doc(como({ perfil: 'cfp' }), 'qapEnvios', '2026-11-20')));
    await assertFails(
      setDoc(doc(sala(), 'qapEnvios', '2026-11-21'), {
        dia: '2026-11-21', para: ['outro@exemplo.com'], assunto: 'a', corpo: 'b', valores: {}, textos: {}, ocorrencias: [],
        elaborado: '', pedidoPor: 'Sala', pedidoEm: serverTimestamp(), status: 'pedido',
      }),
    );
    await assertFails(pedirEnvioQap(sala(), { ...pedido, corpo: '' }));
  });

  test('não pede de novo enquanto o motor está enviando; depois de enviado, pode', async () => {
    await pedirEnvioQap(sala(), pedido);
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'qapEnvios', '2026-11-20'), { status: 'enviando' }, { merge: true }));
    await assertFails(pedirEnvioQap(sala(), pedido));
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'qapEnvios', '2026-11-20'), { status: 'enviado' }, { merge: true }));
    await assertSucceeds(pedirEnvioQap(sala(), pedido));
  });
});
