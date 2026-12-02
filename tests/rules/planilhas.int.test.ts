import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import {
  adicionarPlanilha,
  COLECAO_PLANILHAS,
  editarPlanilha,
  mudarDestinos,
  observarDoDono,
  observarRecebidas,
  removerPlanilha,
} from '../../src/data/planilhas';
import type { DestinoPlanilha, DonoPlanilha, Planilha } from '../../src/domain/planilhas';

// Código real das Planilhas Compartilhadas, no emulador, com as regras ligadas.
let env: RulesTestEnvironment;
const como = (uid: string, claims: Record<string, string>) => env.authenticatedContext(uid, claims).firestore() as unknown as Firestore;
const p3 = () => como('p3', { perfil: 'p3' });
const cia = (u: string) => como(`cia-${u}`, { perfil: 'unidade', unidade: u });
const salaCia = (u: string) => como(`sala-${u}`, { perfil: 'salaCia', unidade: u });
const sala = () => como('sala', { perfil: 'sala' });
const cfp = () => como('cfp', { perfil: 'cfp' });
const LINK = 'https://docs.google.com/spreadsheets/d/1cY1jbA7AGNLN66tTqH0CyuwHe9X-Xz_DVdcv0xWjado/edit?gid=5#gid=5';

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-portal-p3', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
});

function primeira(assinar: (ok: (l: Planilha[]) => void, erro: (e: Error) => void) => () => void): Promise<Planilha[]> {
  return new Promise((ok, falha) => {
    const parar = assinar((l) => {
      parar();
      ok(l);
    }, falha);
  });
}
const doDono = (db: Firestore, dono: DonoPlanilha) => primeira((ok, erro) => observarDoDono(db, dono, ok, erro));
const recebidas = (db: Firestore, d: DestinoPlanilha) => primeira((ok, erro) => observarRecebidas(db, d, ok, erro));
const novaDaP3 = (destinos: DestinoPlanilha[]) => adicionarPlanilha(p3(), { dono: 'p3', nome: 'Viaturas', link: LINK, destinos, criadoPor: 'P/3' });

describe('P/3', () => {
  test('cadastra (link limpo), compartilha, edita e remove', async () => {
    const id = await novaDaP3(['1cia', 'sala']);
    const [pl] = await doDono(p3(), 'p3');
    expect(pl).toMatchObject({ id, nome: 'Viaturas', dono: 'p3', destinos: ['1cia', 'sala'] });
    expect(pl.url).toBe('https://docs.google.com/spreadsheets/d/1cY1jbA7AGNLN66tTqH0CyuwHe9X-Xz_DVdcv0xWjado/edit#gid=5');
    await mudarDestinos(p3(), id, ['2cia', 'ft']);
    await editarPlanilha(p3(), id, 'Viaturas 2026', LINK);
    expect((await doDono(p3(), 'p3'))[0]).toMatchObject({ nome: 'Viaturas 2026', destinos: ['2cia', 'ft'] });
    await removerPlanilha(p3(), id);
    expect(await doDono(p3(), 'p3')).toEqual([]);
  });

  test('não grava link que não é planilha do Google nem destino inventado', async () => {
    const base = { nome: 'X', dono: 'p3', destinos: [], criadoPor: 'P/3', criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() };
    await assertFails(setDoc(doc(p3(), COLECAO_PLANILHAS, 'a'), { ...base, url: 'https://exemplo.com/d/abc' }));
    await assertFails(setDoc(doc(p3(), COLECAO_PLANILHAS, 'b'), { ...base, url: LINK, destinos: ['cfp'] }));
    await assertFails(setDoc(doc(p3(), COLECAO_PLANILHAS, 'c'), { ...base, url: LINK, dono: '1cia' }));
    await assertSucceeds(setDoc(doc(p3(), COLECAO_PLANILHAS, 'd'), { ...base, url: LINK }));
  });
});

describe('Cia/FT', () => {
  test('vê só as que a P/3 compartilhou com ela; não mexe nelas além da Sala dela', async () => {
    const id = await novaDaP3(['1cia', 'ft']);
    await novaDaP3(['2cia']);
    expect((await recebidas(cia('1cia'), '1cia')).map((p) => p.id)).toEqual([id]);
    expect(await recebidas(cia('3cia'), '3cia')).toEqual([]);
    await assertFails(getDoc(doc(cia('3cia'), COLECAO_PLANILHAS, id)));
    await assertFails(getDocs(query(collection(cia('3cia'), COLECAO_PLANILHAS), where('dono', '==', 'p3'))));

    await assertFails(editarPlanilha(cia('1cia'), id, 'Outro nome', LINK));
    await assertFails(mudarDestinos(cia('1cia'), id, ['1cia', 'ft', '2cia']));
    await assertFails(mudarDestinos(cia('1cia'), id, ['1cia', 'ft', 'sala-ft']));
    await assertFails(mudarDestinos(cia('1cia'), id, ['ft', 'sala-1cia']));
    await assertFails(removerPlanilha(cia('1cia'), id));
    await assertSucceeds(mudarDestinos(cia('1cia'), id, ['1cia', 'ft', 'sala-1cia']));
    await assertSucceeds(mudarDestinos(cia('ft'), id, ['1cia', 'ft', 'sala-1cia', 'sala-ft']));
    await assertSucceeds(mudarDestinos(cia('1cia'), id, ['1cia', 'ft', 'sala-ft']));
  });

  test('cadastra as dela, só compartilha com a Sala dela, e outra Cia não vê', async () => {
    const id = await adicionarPlanilha(cia('2cia'), { dono: '2cia', nome: 'Escala', link: LINK, destinos: ['sala-2cia'], criadoPor: '2ª CIA' });
    expect((await doDono(cia('2cia'), '2cia')).map((p) => p.id)).toEqual([id]);
    await assertFails(adicionarPlanilha(cia('2cia'), { dono: '2cia', nome: 'E', link: LINK, destinos: ['sala-1cia'], criadoPor: '2ª CIA' }));
    await assertFails(adicionarPlanilha(cia('2cia'), { dono: '2cia', nome: 'E', link: LINK, destinos: ['sala'], criadoPor: '2ª CIA' }));
    await assertFails(adicionarPlanilha(cia('2cia'), { dono: '1cia', nome: 'E', link: LINK, destinos: [], criadoPor: '2ª CIA' }));
    await assertFails(getDoc(doc(cia('1cia'), COLECAO_PLANILHAS, id)));
    await assertFails(mudarDestinos(cia('1cia'), id, []));
    await assertSucceeds(editarPlanilha(cia('2cia'), id, 'Escala 2026', LINK));
    await assertSucceeds(mudarDestinos(cia('2cia'), id, []));
    await assertSucceeds(removerPlanilha(cia('2cia'), id));
  });
});

describe('Salas de Operações', () => {
  test('Sala do batalhão vê as marcadas para ela; Sala da Cia vê as que a Cia repassou; ninguém grava', async () => {
    const paraSala = await novaDaP3(['sala']);
    const daP3 = await novaDaP3(['1cia', 'sala-1cia']);
    const daCia = await adicionarPlanilha(cia('1cia'), { dono: '1cia', nome: 'Escala', link: LINK, destinos: ['sala-1cia'], criadoPor: '1ª CIA' });
    await adicionarPlanilha(cia('1cia'), { dono: '1cia', nome: 'Interna', link: LINK, destinos: [], criadoPor: '1ª CIA' });

    expect((await recebidas(sala(), 'sala')).map((p) => p.id)).toEqual([paraSala]);
    expect((await recebidas(salaCia('1cia'), 'sala-1cia')).map((p) => p.id).sort()).toEqual([daP3, daCia].sort());
    expect(await recebidas(salaCia('2cia'), 'sala-2cia')).toEqual([]);
    await assertFails(getDoc(doc(salaCia('2cia'), COLECAO_PLANILHAS, daCia)));
    await assertFails(getDocs(query(collection(cfp(), COLECAO_PLANILHAS), where('destinos', 'array-contains', 'sala'))));
    await assertFails(updateDoc(doc(sala(), COLECAO_PLANILHAS, paraSala), { nome: 'X' }));
    await assertFails(removerPlanilha(salaCia('1cia'), daCia));
    await assertFails(adicionarPlanilha(sala(), { dono: 'p3', nome: 'X', link: LINK, destinos: ['sala'], criadoPor: 'Sala' }));
  });
});
