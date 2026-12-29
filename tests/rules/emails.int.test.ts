import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { obterDemanda } from '../../src/data/demandas';
import {
  enviarEmailAtalho,
  enviarEmailDemanda,
  observarModelosEmail,
  reenviarEmail,
  salvarAssinatura,
  salvarModelosEmail,
  alterarModelosEmail,
  alterarContatosEmail,
  alterarDestinatarios,
  alterarEmailsBloqueados,
  observarContatosEmail,
  ultimosEnderecos,
} from '../../src/data/emails';
import { criarDemandaNumerada } from '../../src/data/demandas';
import { modelosPadrao, type ModeloEmail } from '../../src/domain/modeloEmail';
import { hojeISO } from '../../src/domain/datas';
import { demandaVazia } from '../../src/domain/demanda';
import type { DadosEmail } from '../../src/domain/email';
import { TIPOS_ANEXO_EMAIL } from '../../src/domain/anexoEmail';

// Atalho de e-mail (EAP): código real no emulador, com as regras ligadas.
let env: RulesTestEnvironment;
let p3: Firestore;
let admin: Firestore;
const como = (uid: string, claims: Record<string, string>) => env.authenticatedContext(uid, claims).firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-portal-p3', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  p3 = como('conta-p3', { perfil: 'p3' });
  admin = como('conta-admin', { perfil: 'admin' });
});

const email = (extra: Partial<DadosEmail> = {}): DadosEmail => ({
  para: 'cpam11secop@policiamilitar.sp.gov.br',
  cc: '8bpmmp3@policiamilitar.sp.gov.br',
  ao: 'Ao Sr. Cmt CPA M-11',
  assunto: 'EAP - EAD novembro com Presencial em dezembro',
  corpo: 'Encaminho a V.S ª expediente anexo.',
  transmissor: 'Sd Priscila',
  anexarPlanilha: true,
  ...extra,
});

async function enviar() {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'contadores/demandas'), { ultimo: 2100 }));
  return enviarEmailAtalho(p3, {
    atalho: 'eap',
    refId: 'eap1',
    email: email(),
    demanda: {
      ...demandaVazia('2026-11-17'),
      tipoSaida: 'MSG ELETRÔNICA',
      saida: 'EAP - EAD novembro com Presencial em dezembro',
      meioSaida: 'E-mail',
      destinos: ['secop'],
      categoria: 'Aperfeiçoamento',
      responsavel: 'Sd Priscila',
    },
    anexos: [{ tipo: 'planilha', id: 'planilha1', nome: 'EAP 2026' }],
    imagens: { chefe: 'data:image/png;base64,AAAA', transmissor: 'data:image/png;base64,BBBB' },
  });
}

describe('Atalho de e-mail', () => {
  test('enviar lança a MSG ELETRÔNICA no Numerador e põe o e-mail na fila com o nº dela', async () => {
    const numero = await enviar();
    expect(numero).toBe(2101);
    expect(await obterDemanda(p3, '2101')).toMatchObject({ tipoSaida: 'MSG ELETRÔNICA', destinos: ['secop'], status: 'em_aberto' });

    const fila = (await getDocs(collection(p3, 'emails'))).docs.map((d) => d.data());
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({
      status: 'pedido',
      numeroMensagem: '8BPMM-2101/03/26',
      demandaNumero: 2101,
      para: ['cpam11secop@policiamilitar.sp.gov.br'],
      transmissor: 'sd-priscila',
      assunto: 'MENSAGEM ELETRÔNICA Nº 8BPMM-2101/03/26 - EAP - EAD novembro com Presencial em dezembro',
      anexos: [{ tipo: 'planilha', id: 'planilha1', nome: 'EAP 2026' }],
      imagens: { chefe: 'data:image/png;base64,AAAA', transmissor: 'data:image/png;base64,BBBB' },
    });
    expect(fila[0].html).toContain('MENSAGEM ELETRÔNICA Nº 8BPMM-2101/03/26');
    expect(fila[0].html).toContain('cid:assinaturaChefe');
    // Para/Cc ficam guardados para a próxima vez.
    expect(await ultimosEnderecos(p3, 'eap')).toEqual({ para: 'cpam11secop@policiamilitar.sp.gov.br', cc: '8bpmmp3@policiamilitar.sp.gov.br' });
  });

  test('e-mail com erro: a P/3 só pode pedir de novo (não muda o conteúdo)', async () => {
    await enviar();
    const id = (await getDocs(collection(p3, 'emails'))).docs[0].id;
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore() as unknown as Firestore, 'emails', id), { status: 'erro', erro: 'x' }));

    await assertFails(updateDoc(doc(p3, 'emails', id), { para: ['outro@x.com'], status: 'pedido' }));
    await assertFails(updateDoc(doc(p3, 'emails', id), { status: 'enviado' }));
    await reenviarEmail(p3, id);
    expect((await getDoc(doc(p3, 'emails', id))).data()).toMatchObject({ status: 'pedido', erro: '' });
  });

  test('assinaturas: o Administrador grava; a P/3 só lê; a Cia nem lê', async () => {
    const filipi = { nome: 'Cap Filipi', re: '123456', nomeCompleto: 'Filipi da Silva Cassavara', posto: 'Cap PM' };
    await assertSucceeds(salvarAssinatura(admin, 'cap-filipi', filipi));
    expect((await getDoc(doc(p3, 'assinaturas', 'cap-filipi'))).data()).toMatchObject(filipi);
    await assertFails(salvarAssinatura(p3, 'sd-priscila', { nome: 'Sd Priscila', re: '', nomeCompleto: 'Priscila Santos', posto: 'SD PM - 1C' }));
    const cia = como('conta-1cia', { perfil: 'unidade', unidade: '1cia' });
    await assertFails(getDoc(doc(cia, 'assinaturas', 'cap-filipi')));
    await assertFails(getDocs(collection(cia, 'emails')));
  });
});

describe('E-mail pelo Numerador', () => {
  const imagens = { chefe: 'data:image/png;base64,AAAA', transmissor: 'data:image/png;base64,BBBB' };
  async function demanda(extra: Partial<ReturnType<typeof demandaVazia>> = {}) {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, 'contadores/demandas'), { ultimo: 2218 }));
    const dados = { ...demandaVazia('2026-03-10'), tipoSaida: 'OFÍCIO' as const, saida: 'Policiamento do evento X', numeroOrigem: 'CPA-55', destinos: [], ...extra };
    const gerado = await criarDemandaNumerada(p3, dados);
    return { ...dados, ...gerado };
  }

  test('novo e-mail: cabeçalho com o tipo de saída e o nº da demanda; não lança outra demanda nem conclui', async () => {
    const d = await demanda();
    await enviarEmailDemanda(p3, {
      demanda: d,
      modo: 'novo',
      email: email({ assunto: '', corpo: 'Ref. {demanda}, {tipo} {numero} (origem {origem}).' }),
      imagens,
    });
    const fila = (await getDocs(collection(p3, 'emails'))).docs.map((x) => x.data());
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({
      atalho: 'numerador',
      refId: '2219',
      modo: 'novo',
      status: 'pedido',
      numeroMensagem: '8BPMM-2219/03/26',
      demandaNumero: 2219,
      assunto: 'OFÍCIO Nº 8BPMM-2219/03/26 - Policiamento do evento X',
      anexos: [],
    });
    expect(fila[0]).not.toHaveProperty('gmailId');
    expect(fila[0].html).toContain('OFÍCIO Nº 8BPMM-2219/03/26');
    expect(fila[0].html).toContain('Ref. Policiamento do evento X, OFÍCIO 8BPMM-2219/03/26 (origem CPA-55).');
    expect(fila[0].html).not.toContain('Mensagem original');
    // A data do e-mail é a do envio.
    expect(fila[0].html).toContain(`São Paulo, ${hojeISO().slice(8, 10)} de`);
    // Nenhuma demanda a mais e a demanda continua em aberto.
    expect((await getDocs(collection(p3, 'demandas'))).size).toBe(1);
    expect(await obterDemanda(p3, '2219')).toMatchObject({ status: 'em_aberto' });
    // Para/Cc do "novo" ficam para a próxima; o do EAP não muda.
    expect(await ultimosEnderecos(p3, 'numerador')).toEqual({ para: 'cpam11secop@policiamilitar.sp.gov.br', cc: '8bpmmp3@policiamilitar.sp.gov.br' });
    expect(await ultimosEnderecos(p3, 'eap')).toBeNull();
  });

  test('texto já pronto (como o usuário viu): o nº provisório vira o nº da demanda', async () => {
    const d = await demanda();
    await enviarEmailDemanda(p3, {
      demanda: d,
      modo: 'novo',
      email: email({ ao: 'Ao Sr. Cmt (8BPMM-____/03/26)', corpo: 'Ref. Policiamento do evento X, OFÍCIO 8BPMM-____/03/26.' }),
      imagens,
    });
    const [e] = (await getDocs(collection(p3, 'emails'))).docs.map((x) => x.data());
    expect(e.html).toContain('Ref. Policiamento do evento X, OFÍCIO 8BPMM-2219/03/26.');
    expect(e.html).toContain('Ao Sr. Cmt (8BPMM-2219/03/26)');
    expect(e.html).not.toContain('____');
  });

  test('MSG ELETRÔNICA mantém o cabeçalho "MENSAGEM ELETRÔNICA"', async () => {
    const d = await demanda({ tipoSaida: 'MSG ELETRÔNICA' });
    await enviarEmailDemanda(p3, { demanda: d, modo: 'novo', email: email(), imagens });
    const [e] = (await getDocs(collection(p3, 'emails'))).docs.map((x) => x.data());
    expect(e.assunto).toBe('MENSAGEM ELETRÔNICA Nº 8BPMM-2219/03/26 - Policiamento do evento X');
  });

  test('encaminhar: cita o original e leva o id do Gmail (anexos); responder cita sem o id', async () => {
    const d = await demanda();
    const original = { remetente: 'CPA <cpa@pm.sp.gov.br>', assunto: 'Pedido de policiamento', texto: 'Solicito apoio.' };
    await enviarEmailDemanda(p3, { demanda: d, modo: 'encaminhar', email: email(), original, gmailId: '18f00abc', imagens });
    await enviarEmailDemanda(p3, { demanda: d, modo: 'responder', email: email(), original, gmailId: '18f00abc', imagens });
    const fila = (await getDocs(collection(p3, 'emails'))).docs.map((x) => x.data());
    const enc = fila.find((x) => x.modo === 'encaminhar')!;
    const resp = fila.find((x) => x.modo === 'responder')!;
    expect(enc.gmailId).toBe('18f00abc');
    expect(enc.html).toContain('Mensagem original');
    expect(enc.html).toContain('Solicito apoio.');
    expect(resp).not.toHaveProperty('gmailId');
    expect(resp.html).toContain('Solicito apoio.');
    // Responder/encaminhar não mexem nos endereços guardados do "novo".
    expect(await ultimosEnderecos(p3, 'numerador')).toBeNull();
  });

  test('modelos: sem nada salvo vêm os padrões; o Administrador grava; a P/3 só lê; a Cia nem lê', async () => {
    // Cada leitura numa conexão nova (sem o cache da anterior).
    let n = 0;
    const lidos = () =>
      new Promise<ModeloEmail[]>((ok, erro) => {
        const parar = observarModelosEmail(como(`conta-p3-${n++}`, { perfil: 'p3' }), (l) => (parar(), ok(l)), erro);
      });
    expect(await lidos()).toEqual(modelosPadrao());

    const meus: ModeloEmail[] = [{ id: 'novo-1', nome: 'Convocação', modo: 'novo', ao: 'Aos Srs. Cmts de Cia', corpo: 'Convoco para {demanda}.' }];
    await assertSucceeds(salvarModelosEmail(admin, meus));
    expect(await lidos()).toEqual(meus);
    await assertFails(salvarModelosEmail(p3, modelosPadrao()));
    await assertFails(setDoc(doc(p3, 'config', 'modelosEmail'), { itens: [] }));
    await assertFails(alterarModelosEmail(p3, () => []));
    // Dois Administradores ao mesmo tempo: nenhum apaga o modelo do outro.
    const outro = como('conta-admin-2', { perfil: 'admin' });
    const modelo = (id: string): ModeloEmail => ({ id, nome: id, modo: 'novo', ao: '', corpo: 'x' });
    await Promise.all([alterarModelosEmail(admin, (l) => [...l, modelo('a')]), alterarModelosEmail(outro, (l) => [...l, modelo('b')])]);
    expect((await lidos()).map((m) => m.id).sort()).toEqual(['a', 'b', 'novo-1']);
    const cia = como('conta-1cia', { perfil: 'unidade', unidade: '1cia' });
    await assertFails(getDoc(doc(cia, 'config', 'modelosEmail')));
    // A P/3 continua gravando os endereços da última vez (config/emails).
    await assertSucceeds(setDoc(doc(p3, 'config', 'emails'), { numerador: { para: 'a@b.com', cc: '' } }, { merge: true }));
  });
});

describe('E-mails cadastrados', () => {
  test('o Administrador cadastra; a P/3 só lê; a Cia nem lê; dois ao mesmo tempo não se apagam', async () => {
    const p3Admin = como('conta-admin-2', { perfil: 'admin' });
    await Promise.all([
      alterarContatosEmail(admin, (l) => [...l, { id: 'a', nome: 'CPA M-11', email: ' CPAM11@policiamilitar.sp.gov.br ' }]),
      alterarContatosEmail(p3Admin, (l) => [...l, { id: 'b', nome: 'Batalhão', email: 'btl@policiamilitar.sp.gov.br' }]),
    ]);
    const lidos = await new Promise<unknown>((ok, erro) => {
      const parar = observarContatosEmail(como('conta-p3-leitura', { perfil: 'p3' }), (l) => (parar(), ok(l)), erro);
    });
    expect(lidos).toEqual([
      { id: 'b', nome: 'Batalhão', email: 'btl@policiamilitar.sp.gov.br' },
      { id: 'a', nome: 'CPA M-11', email: 'cpam11@policiamilitar.sp.gov.br' },
    ]);
    // Destinatários do "Ao" no mesmo documento: uma lista não apaga a outra; a P/3 não muda.
    await alterarDestinatarios(admin, (l) => [...l, 'Ao Sr. Cmt do CPA M-11 (Via GT)']);
    await alterarContatosEmail(admin, (l) => l.filter((x) => x.id !== 'b'));
    const salvo = (await getDoc(doc(admin, 'config', 'contatosEmail'))).data();
    expect(salvo?.destinatarios).toEqual(['Ao Sr. Cmt do CPA M-11 (Via GT)']);
    expect(salvo?.itens).toHaveLength(1);
    await assertFails(alterarDestinatarios(p3, () => []));
    await assertFails(alterarContatosEmail(p3, () => []));
    await assertFails(setDoc(doc(p3, 'config', 'contatosEmail'), { itens: [] }));
    const cia = como('conta-1cia', { perfil: 'unidade', unidade: '1cia' });
    await assertFails(getDoc(doc(cia, 'config', 'contatosEmail')));
  });
});

describe('E-mails bloqueados', () => {
  test('só o Administrador grava; a P/3 não muda; a Cia nem lê', async () => {
    await alterarEmailsBloqueados(admin, (l) => [...l, ' Spam@Loja.com ', '@ofertas.com']);
    expect((await getDoc(doc(admin, 'config', 'emailsBloqueados'))).data()?.itens).toEqual(['@ofertas.com', 'spam@loja.com']);
    // Desbloqueado fica anotado para o motor reler; bloqueado de novo, sai.
    const liberados = async () => (await getDoc(doc(admin, 'config', 'emailsBloqueados'))).data()?.liberados;
    expect(await liberados()).toEqual([]);
    await alterarEmailsBloqueados(admin, (l) => l.filter((x) => x !== 'spam@loja.com'));
    expect(await liberados()).toEqual(['spam@loja.com']);
    await alterarEmailsBloqueados(admin, () => ['spam@loja.com']);
    expect(await liberados()).toEqual(['@ofertas.com']);
    await assertFails(alterarEmailsBloqueados(p3, () => []));
    await assertFails(setDoc(doc(p3, 'config', 'emailsBloqueados'), { itens: [] }));
    await assertFails(getDoc(doc(como('conta-1cia-b', { perfil: 'unidade', unidade: '1cia' }), 'config', 'emailsBloqueados')));
  });
});

describe('Anexos de e-mail (outros tipos além de PDF)', () => {
  const cab = (tipo: string, tamanho = 2000) => ({ nome: 'anexo', tipo, tamanho, partes: 1, criadoEm: new Date() });

  test('a P/3 guarda Word, Excel, PowerPoint, LibreOffice, imagem e TXT; o que não está na lista o banco barra', async () => {
    for (const tipo of new Set(Object.values(TIPOS_ANEXO_EMAIL))) {
      await assertSucceeds(setDoc(doc(p3, 'arquivos', `a-${tipo.replace(/\W/g, '')}`), cab(tipo)));
    }
    await assertFails(setDoc(doc(p3, 'arquivos', 'zip'), cab('application/zip')));
    await assertFails(setDoc(doc(p3, 'arquivos', 'exe'), cab('application/x-msdownload')));
    await assertFails(setDoc(doc(p3, 'arquivos', 'grande'), cab('application/pdf', 10 * 1024 * 1024 + 1)));
    const cia = como('conta-1cia', { perfil: 'unidade', unidade: '1cia' });
    await assertFails(setDoc(doc(cia, 'arquivos', 'cia'), cab('image/png')));
  });
});
