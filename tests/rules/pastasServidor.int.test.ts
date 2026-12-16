import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { criarDemanda } from '../../src/data/demandas';
import { observarPastasExistentes, pedirPastaServidor } from '../../src/data/pastasServidor';
import { demandaVazia } from '../../src/domain/demanda';

let env: RulesTestEnvironment;
let p3: Firestore;
const como = (perfil: string, extra: object = {}) =>
  env.authenticatedContext(`conta-${perfil}`, { perfil, ...extra }).firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-portal-p3', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  p3 = como('p3');
});

describe('pasta no servidor', () => {
  test('P/3 pede a pasta: grava o pedido limpo e pendente', async () => {
    const n = await criarDemanda(p3, { ...demandaVazia('2026-12-16'), saida: 'Impacto', categoria: 'Operações Policiais', destinos: ['1cia'] });
    await pedirPastaServidor(p3, String(n), { modo: 'nova', pasta: 'NATAL: SEGURO ', subpasta: 'Natal/26' });
    expect((await getDoc(doc(p3, 'demandas', String(n)))).data()?.pastaServidor).toEqual({
      modo: 'nova', pasta: 'NATAL SEGURO', subpasta: 'Natal 26', status: 'pendente',
    });
  });

  test('lista das pastas: P/3 lê, Cia não; ninguém do portal grava', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore() as unknown as Firestore, 'pastasServidor/2026'), { raizes: { 'OPERAÇÕES': ['IMPACTO'] } }));
    const lida = await new Promise((ok, erro) => { const parar = observarPastasExistentes(p3, '2026', (v) => { parar(); ok(v); }, erro); });
    expect(lida).toEqual({ 'OPERAÇÕES': ['IMPACTO'] });
    await assertFails(getDoc(doc(como('unidade', { unidade: '1cia' }), 'pastasServidor/2026')));
    await assertFails(setDoc(doc(p3, 'pastasServidor/2026'), { raizes: {} }));
    await assertSucceeds(getDoc(doc(p3, 'pastasServidor/2026')));
  });
});
