import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, updateDoc, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { alterarStatus, atualizarDemanda, criarDemanda, encaminhamentosDaDemanda, obterDemanda } from '../../src/data/demandas';
import { marcarVisualizado, observarDaUnidade } from '../../src/data/encaminhamentos';
import { dadosDe, demandaVazia, type DadosDemanda } from '../../src/domain/demanda';
import type { Encaminhamento, StatusEnc } from '../../src/domain/encaminhamento';

// Fluxo real P/3 -> Cia no emulador, com as regras de segurança ligadas.
let env: RulesTestEnvironment;
let p3: Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-portal-p3',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  p3 = env.authenticatedContext('conta-p3', { perfil: 'p3' }).firestore() as unknown as Firestore;
});

const cia = (unidade: string) =>
  env.authenticatedContext(`conta-${unidade}`, { perfil: 'unidade', unidade }).firestore() as unknown as Firestore;

function dados(destinos: DadosDemanda['destinos'], extra: Partial<DadosDemanda> = {}): DadosDemanda {
  return { ...demandaVazia('2026-11-13'), saida: 'Escolta', categoria: 'Escoltas', prazoCPA: '2026-11-20', destinos, ...extra };
}

async function statusPorUnidade(id: string): Promise<Record<string, StatusEnc>> {
  const encs = await encaminhamentosDaDemanda(p3, id);
  return Object.fromEntries(encs.map((e) => [e.unidadeId, e.status]));
}

/** Lista da Cia como a tela dela vê (mesma consulta da tela). */
function listaDaCia(unidade: '1cia' | '2cia' | '3cia'): Promise<Encaminhamento[]> {
  return new Promise((ok, erro) => {
    const parar = observarDaUnidade(cia(unidade), unidade, (lista) => {
      parar();
      ok(lista);
    }, erro);
  });
}

describe('encaminhamento automático', () => {
  test('ao criar, cada Cia marcada recebe o seu; registro e TODAS tratados', async () => {
    const n1 = await criarDemanda(p3, dados(['1cia', 'ft', 'p2']));
    expect(await statusPorUnidade(String(n1))).toEqual({ '1cia': 'novo', ft: 'novo' });

    const n2 = await criarDemanda(p3, dados(['TODAS']));
    expect(Object.keys(await statusPorUnidade(String(n2)))).toHaveLength(7);
  });

  test('o encaminhamento leva o resumo, com o prazo do CPA quando não há prazo da Cia', async () => {
    const n = await criarDemanda(p3, dados(['2cia'], { numeroOrigem: '006.0001/2026' }));
    const [e] = await listaDaCia('2cia');
    expect(e).toMatchObject({ numero: n, saida: 'Escolta', prazoCia: '2026-11-20', numeroOrigem: '006.0001/2026', status: 'novo' });
  });

  test('editar destinos cancela, cria e reativa; editar assunto chega na Cia', async () => {
    const id = String(await criarDemanda(p3, dados(['1cia', '2cia'])));
    let antes = dadosDe((await obterDemanda(p3, id))!);

    await atualizarDemanda(p3, id, antes, { ...antes, destinos: ['2cia', '3cia'], saida: 'Escolta remarcada' });
    expect(await statusPorUnidade(id)).toEqual({ '1cia': 'cancelado', '2cia': 'novo', '3cia': 'novo' });
    expect((await listaDaCia('3cia'))[0].saida).toBe('Escolta remarcada');

    antes = dadosDe((await obterDemanda(p3, id))!);
    await atualizarDemanda(p3, id, antes, { ...antes, destinos: ['1cia', '2cia', '3cia'] });
    expect((await statusPorUnidade(id))['1cia']).toBe('novo');
  });

  test('cada Cia só enxerga o que é dela', async () => {
    await criarDemanda(p3, dados(['1cia']));
    await criarDemanda(p3, dados(['2cia']));
    expect((await listaDaCia('1cia')).map((e) => e.unidadeId)).toEqual(['1cia']);
    expect(await listaDaCia('3cia')).toEqual([]);
  });
});

describe('Cia só recebe a demanda (a P/3 não espera resposta)', () => {
  test('Cia marca que visualizou; não consegue responder nem mudar o status por conta própria', async () => {
    const id = String(await criarDemanda(p3, dados(['1cia'])));
    const db1 = cia('1cia');
    let [e] = await listaDaCia('1cia');
    await marcarVisualizado(db1, e);
    [e] = await listaDaCia('1cia');
    expect(e.status).toBe('visualizado');

    const ref = doc(db1, 'encaminhamentos', e.id);
    await expect(updateDoc(ref, { status: 'respondido', resposta: 'Feito.', respondidoPor: 'Sd Silva' })).rejects.toThrow();
    await expect(updateDoc(ref, { status: 'em_andamento' })).rejects.toThrow();
    await expect(updateDoc(ref, { status: 'aceito' })).rejects.toThrow();
    // Ver de novo não volta a gravar (já está visualizado).
    await expect(updateDoc(ref, { status: 'visualizado', lidoEm: new Date() })).rejects.toThrow();
    expect(await statusPorUnidade(id)).toEqual({ '1cia': 'visualizado' });
  });

  test('concluir a demanda finaliza todas as Cias ativas; Cia retirada continua cancelada', async () => {
    const id = String(await criarDemanda(p3, dados(['1cia', '2cia', '3cia'])));
    const [e1] = await listaDaCia('1cia');
    await marcarVisualizado(cia('1cia'), e1);
    const antes = dadosDe((await obterDemanda(p3, id))!);
    await atualizarDemanda(p3, id, antes, { ...antes, destinos: ['1cia', '2cia'] });

    await alterarStatus(p3, id, 'concluido');
    expect(await statusPorUnidade(id)).toEqual({ '1cia': 'aceito', '2cia': 'aceito', '3cia': 'cancelado' });
  });
});

describe('demanda apagada fora da lixeira', () => {
  test('encaminhamento de demanda apagada: a P/3 pode tirar da tela da Cia, a Cia não', async () => {
    const viva = await criarDemanda(p3, dados(['1cia', '2cia']));
    const apagada = await criarDemanda(p3, dados(['1cia']));
    const excluida = await criarDemanda(p3, dados(['1cia']));
    const respondida = await criarDemanda(p3, dados(['2cia']));
    const [r] = await encaminhamentosDaDemanda(p3, String(respondida));
    await marcarVisualizado(cia('2cia'), r);
    await env.withSecurityRulesDisabled(async (ctx) => {
      const admin = ctx.firestore() as unknown as Firestore;
      await deleteDoc(doc(admin, 'demandas', String(apagada))); // ex.: apagada direto no Firebase
      await updateDoc(doc(admin, 'demandas', String(excluida)), { status: 'excluido' });
      await deleteDoc(doc(admin, 'demandas', String(respondida)));
    });
    expect((await listaDaCia('1cia')).map((e) => e.numero).sort()).toEqual([viva, apagada, excluida].sort());

    // A limpeza diária do motor (Logica.gs → encaminhamentosOrfaos) apaga com a conta de serviço;
    // aqui fica a regra: a P/3 pode apagar encaminhamento, a Cia não.
    const [daApagada] = (await listaDaCia('1cia')).filter((e) => e.numero === apagada);
    await expect(deleteDoc(doc(cia('1cia'), 'encaminhamentos', daApagada.id))).rejects.toThrow();
    await deleteDoc(doc(p3, 'encaminhamentos', daApagada.id));
    expect((await listaDaCia('1cia')).map((e) => e.numero).sort()).toEqual([viva, excluida].sort());
  });
});

describe('observação é só da P/3', () => {
  test('não vai para o encaminhamento da Cia (nem ao criar, nem ao editar, e sai dos antigos)', async () => {
    const n = await criarDemanda(p3, dados(['1cia'], { observacao: 'Só nossa' }));
    const id = String(n);
    expect((await encaminhamentosDaDemanda(p3, id))[0]).not.toHaveProperty('observacao');

    // Encaminhamento antigo, gravado antes da mudança, ainda com a observação: some na próxima edição.
    await env.withSecurityRulesDisabled(async (c) => {
      await updateDoc(doc(c.firestore(), 'encaminhamentos', `${id}_1cia`), { observacao: 'Só nossa' });
    });
    const aberta = dadosDe((await obterDemanda(p3, id))!);
    await atualizarDemanda(p3, id, aberta, { ...aberta, observacao: 'Outra coisa' });
    expect((await encaminhamentosDaDemanda(p3, id))[0]).not.toHaveProperty('observacao');
    expect((await listaDaCia('1cia'))[0]).not.toHaveProperty('observacao');
  });
});
