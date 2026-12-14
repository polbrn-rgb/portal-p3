import { expect, test } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { entrar, irPara, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

const admin = () => getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-portal-p3' }));

// Operações → Mapa Força: preenche uma vez, escolhe o período, muda um dia e copia o lançamento para o SICOORDOP.
test('Mapa Força: padrão, dia diferente, conferência e lançamento copiado', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const operacao = `TESTE ${info.project.name.toUpperCase()} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /^Operações/);
  await page.getByRole('navigation', { name: 'Operações' }).getByRole('link', { name: 'Mapa Força' }).click();
  await expect(page.getByRole('heading', { name: 'Mapa Força', level: 2 })).toBeVisible();

  const periodo = page.getByRole('group', { name: 'Período' });
  await periodo.getByLabel(/^De/).fill('2026-12-21');
  await periodo.getByLabel(/^Até/).fill('2026-12-23');
  const dias = page.getByRole('group', { name: 'Dias do período' });
  await expect(dias.getByRole('button')).toHaveText(['21/12', '22/12', '23/12']);

  // Sem os dados obrigatórios não copia.
  await page.getByRole('button', { name: /Copiar lançamento \(3 dias\)/ }).click();
  await expect(page.getByRole('alert')).toContainText('Corrija os dados de: 21/12, 22/12, 23/12');

  const padrao = page.getByRole('group', { name: 'Padrão (todos os dias)' });
  await padrao.getByLabel(/^Operação/).fill(operacao);
  await padrao.getByLabel('CB/SD PM').fill('145');
  await padrao.getByLabel(/^Quantidade de COP/).fill('167');
  await padrao.getByLabel(/^Locais/).fill('Área do Batalhão');
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  // 22/12 diferente; depois volta ao padrão e muda de novo.
  await dias.getByRole('button', { name: '22/12' }).click();
  const dia = page.getByRole('group', { name: 'Dia 22/12/2026' });
  await expect(dia.getByLabel('CB/SD PM')).toHaveValue('145');
  await dia.getByLabel('CB/SD PM').fill('80');
  await dia.getByRole('button', { name: 'Voltar ao padrão' }).click();
  await expect(dia.getByLabel('CB/SD PM')).toHaveValue('145');
  await dia.getByLabel('CB/SD PM').fill('80');
  await dias.getByRole('button', { name: /22\/12/ }).click();
  await expect(dias.getByRole('button', { name: '22/12 ✏️' })).toBeVisible();
  await expect(page.getByText('3 dias, 1 diferente.', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: /Copiar lançamento \(3 dias\)/ }).click();
  await expect(page.getByRole('status')).toContainText('Lançamento de 3 dias copiado');
  const copiado = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(copiado.dias.map((d: { data: string; qtd: Record<string, number> }) => [d.data, d.qtd['CB/SD PM']])).toEqual([
    ['2026-12-21', 145],
    ['2026-12-22', 80],
    ['2026-12-23', 145],
  ]);
  expect(copiado.dias[0]).toMatchObject({ operacao, qtdCop: 167, locais: ['AREA DO BATALHAO'] });

  // O padrão da operação fica salvo: na próxima vez, ao escolher a operação, os números já vêm.
  await expect.poll(async () => (await admin().doc('config/mapaForca').get()).data()?.modelos?.[operacao]?.qtd?.['CB/SD PM']).toBe('145');
  await page.reload();
  const novo = page.getByRole('group', { name: 'Padrão (todos os dias)' });
  await novo.getByLabel(/^Operação/).fill(operacao);
  await expect(novo.getByLabel('CB/SD PM')).toHaveValue('145');
  await expect(novo.getByLabel(/^Locais/)).toHaveValue('Área do Batalhão');
});
