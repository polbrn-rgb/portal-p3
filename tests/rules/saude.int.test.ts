import { readFileSync } from 'node:fs';
import { assertFails, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { observarSaude } from '../../src/data/saude';
import type { SaudeMotor } from '../../src/domain/saude';

// Administrador → Saúde do portal: só o Administrador lê o que o motor grava em saude/motor.
let env: RulesTestEnvironment;
let n = 0;
const como = (claims: Record<string, unknown>) => env.authenticatedContext(`u${n++}`, claims).firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-portal-p3', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
afterAll(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore() as unknown as Firestore, 'saude/motor'), { versao: '2026-12-15', pedidosNaHora: 3 });
  });
});

test('Administrador (conta própria ou P/3 com admin) lê ao vivo', async () => {
  for (const db of [como({ perfil: 'admin' }), como({ perfil: 'p3', admin: true })]) {
    const s = await new Promise<SaudeMotor | null>((ok, falha) => {
      const parar = observarSaude(db, (v) => {
        setTimeout(() => parar());
        ok(v);
      }, falha);
    });
    expect(s).toMatchObject({ versao: '2026-12-15', pedidosNaHora: 3 });
  }
});

test('P/3 sem admin, outras contas e quem não entrou não leem nem gravam', async () => {
  const outros = [como({ perfil: 'p3' }), como({ perfil: 'unidade', unidade: '1cia' }), como({ perfil: 'sala' }), env.unauthenticatedContext().firestore() as unknown as Firestore];
  for (const db of outros) {
    await assertFails(getDoc(doc(db, 'saude/motor')));
    await assertFails(setDoc(doc(db, 'saude/motor'), { versao: 'x' }));
  }
});
