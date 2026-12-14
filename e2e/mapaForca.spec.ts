import { expect, test, type Page } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { entrar, irPara, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';
import { mapaVazio, textoDoLancamento } from '../src/domain/mapaForca';

const admin = () => getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-portal-p3' }));

// Operações → Mapa Força: preenche uma vez, escolhe o período, muda um dia e copia o lançamento para o SICOORDOP.
test('Mapa Força: padrão, dia diferente, conferência e lançamento copiado', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-write']);
  const operacao = info.project.name === 'celular' ? 'IMPACTO' : 'BLOQUEIO';
  await abrirMapaForca(page);
  // Guarda o que o portal copia (a cópia de verdade continua): ler a área de transferência trava no CI.
  await page.evaluate(() => {
    const copiar = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = (t) => copiar(t).then(() => void ((window as unknown as { copiado: string }).copiado = t));
  });

  const periodo = page.getByRole('group', { name: 'Período' });
  await periodo.getByLabel(/^De/).fill('2026-12-21');
  await periodo.getByLabel(/^Até/).fill('2026-12-23');
  const dias = page.getByRole('group', { name: 'Dias do período' });
  await expect(dias.getByRole('button')).toHaveText(['21/12', '22/12', '23/12']);

  // Sem os dados obrigatórios não copia.
  await page.getByRole('button', { name: /Copiar lançamento \(3 dias\)/ }).click();
  await expect(page.getByRole('alert')).toContainText('Corrija os dados de: 21/12, 22/12, 23/12');

  const padrao = page.getByRole('group', { name: 'Padrão (todos os dias)' });
  await padrao.getByLabel(/^Operação/).selectOption(operacao);
  await padrao.getByLabel('CB/SD PM').fill('145');
  await padrao.getByLabel(/^Quantidade de COP/).fill('100');
  await expect(padrao.getByLabel(/^Observação/)).toBeVisible();
  await padrao.getByLabel(/^Quantidade de COP/).fill('145');
  await expect(padrao.getByLabel(/^Observação/)).toHaveCount(0);
  await padrao.getByLabel(/^Locais/).fill('Área do Batalhão');
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  // 22/12 diferente; depois volta ao padrão e muda de novo.
  await dias.getByRole('button', { name: '22/12' }).click();
  const dia = page.getByRole('group', { name: 'Dia 22/12/2026' });
  await expect(dia.getByLabel('CB/SD PM')).toHaveValue('145');
  await dia.getByLabel('CB/SD PM').fill('80');
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  await dia.getByRole('button', { name: 'Voltar ao padrão' }).click();
  await expect(dia.getByLabel('CB/SD PM')).toHaveValue('145');
  await dia.getByLabel('CB/SD PM').fill('80');
  await dias.getByRole('button', { name: /22\/12/ }).click();
  await expect(dias.getByRole('button', { name: '22/12 ✏️' })).toBeVisible();
  await expect(page.getByText('3 dias, 1 diferente.', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: /Copiar lançamento \(3 dias\)/ }).click();
  await expect(page.getByRole('status')).toContainText('Lançamento de 3 dias copiado');
  const copiado = JSON.parse(await page.evaluate(() => (window as unknown as { copiado: string }).copiado));
  expect(copiado.dias.map((d: { data: string; campos: Record<string, string> }) => [d.data, d.campos.cbsd])).toEqual([
    ['2026-12-21', '145'],
    ['2026-12-22', '80'],
    ['2026-12-23', '145'],
  ]);
  expect(copiado.dias[0].campos).toMatchObject({ operacao, cop_qtd: '145' });
  expect(copiado.dias[0].locais).toEqual([{ logradouro: 'AREA DO BATALHAO', d1: '2026-12-21', h1: '00:00', d2: '2026-12-21', h2: '23:59' }]);

  // O padrão da operação fica salvo: na próxima vez, ao escolher a operação, os números já vêm.
  await expect.poll(async () => (await admin().doc('config/mapaForca').get()).data()?.modelos?.[operacao]?.qtd?.cbsd).toBe('145');
  await page.reload();
  const novo = page.getByRole('group', { name: 'Padrão (todos os dias)' });
  await novo.getByLabel(/^Operação/).selectOption(operacao);
  await expect(novo.getByLabel('CB/SD PM')).toHaveValue('145');
  await expect(novo.getByLabel(/^Locais/)).toHaveValue('Área do Batalhão');

});

// O favorito (do build publicado) num SICOORDOP falso: lança os 3 dias, mostra o nº de cada mapa e para no erro.
test('Mapa Força: o favorito lança dia por dia no SICOORDOP e para no primeiro erro', async ({ page }) => {
  const operacao = 'IMPACTO';
  const padrao = { ...mapaVazio(), operacao, qtd: { cbsd: '145' }, qtdCop: '145', locais: 'Área do Batalhão' };
  const copiado = JSON.parse(textoDoLancamento({ de: '2026-12-21', ate: '2026-12-23', padrao, diferentes: { '2026-12-22': { ...padrao, qtd: { cbsd: '80' }, qtdCop: '80' } } }));
  await abrirMapaForca(page);
  await page.getByText('Como lançar no SICOORDOP').click();
  const favorito = decodeURIComponent((await page.getByRole('link', { name: '🚓 Lançar Mapa Força' }).getAttribute('href'))!.replace(/^javascript:/, ''));
  const enviados = await sicoordopFalso(page);
  await page.evaluate(favorito);
  const caixa = page.getByRole('dialog', { name: 'Lançar Mapa Força' });
  await caixa.getByLabel('Lançamento').fill(JSON.stringify(copiado));
  page.once('dialog', (d) => d.accept());
  await caixa.getByRole('button', { name: 'Lançar' }).click();
  await expect(caixa.getByRole('log')).toContainText('Pronto: 3 dia(s) lançado(s).');
  await expect(caixa.getByRole('log')).toContainText('✅ 22/12/2026: mapa nº 1002');
  expect(enviados.map((e) => e.url)).toEqual([
    'inserir.php?usuario=123', 'inserir_local.php?id_mapa=1001&usuario=123&d1=2026-12-21&d2=2026-12-21', 'mapa_inserido.php?id_mapa=1001',
    'inserir.php?usuario=123', 'inserir_local.php?id_mapa=1002&usuario=123&d1=2026-12-22&d2=2026-12-22', 'mapa_inserido.php?id_mapa=1002',
    'inserir.php?usuario=123', 'inserir_local.php?id_mapa=1003&usuario=123&d1=2026-12-23&d2=2026-12-23', 'mapa_inserido.php?id_mapa=1003',
  ]);
  expect(enviados[3].campos).toMatchObject({ operacao, cbsd: '80', dt_inicio: '2026-12-22', cop_camera: 'SIM', "b'": 'Enviar' });
  expect(enviados[4].campos).toMatchObject({ logradouro: 'AREA DO BATALHAO', h2: '23:59', avancar: 'GRAVAR LOCAL' });

  // Erro no 2º dia: para ali e avisa que os seguintes não foram lançados.
  const comErro = await sicoordopFalso(page, 2);
  await page.evaluate(favorito);
  await caixa.getByLabel('Lançamento').fill(JSON.stringify(copiado));
  page.once('dialog', (d) => d.accept());
  await caixa.getByRole('button', { name: 'Lançar' }).click();
  await expect(caixa.getByRole('log')).toContainText('❌ 22/12/2026: o SICOORDOP não devolveu o nº do mapa. Parou aqui: 1 dia(s) seguinte(s) não foram lançados.');
  expect(comErro.filter((e) => e.url.startsWith('inserir.php'))).toHaveLength(2);
});

/** SICOORDOP falso: a tela de inserção e as respostas de cada passo. falhaNoDia: o mapa desse dia não sai. */
async function sicoordopFalso(page: Page, falhaNoDia = 0) {
  const enviados: { url: string; campos: Record<string, string> }[] = [];
  let dia = 0;
  await page.unrouteAll();
  await page.route('http://sicoordop.teste/mf/**', async (rota) => {
    const r = rota.request();
    const url = r.url().replace('http://sicoordop.teste/mf/', '');
    if (r.method() === 'GET') return rota.fulfill({ contentType: 'text/html', body: '<form name="frm" id="frm" action="inserir.php?usuario=123" method="post"></form>' });
    enviados.push({ url, campos: Object.fromEntries(new URLSearchParams(r.postData() ?? '')) });
    if (url.startsWith('inserir.php')) dia++;
    const corpo = url.startsWith('inserir.php')
      ? dia === falhaNoDia ? 'Erro ao gravar' : `<form action="inserir_local.php?id_mapa=${1000 + dia}&usuario=123">`
      : url.startsWith('mapa_inserido') ? 'MAPA FORÇA INSERIDO COM SUCESSO !!!' : 'ok';
    return rota.fulfill({ contentType: 'text/html', body: corpo });
  });
  await page.goto('http://sicoordop.teste/mf/insere.php');
  return enviados;
}

async function abrirMapaForca(page: Page) {
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /^Operações/);
  await page.getByRole('navigation', { name: 'Operações' }).getByRole('link', { name: 'Mapa Força' }).click();
  await expect(page.getByRole('heading', { name: 'Mapa Força', level: 2 })).toBeVisible();
}
