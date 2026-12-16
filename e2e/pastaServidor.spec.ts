import { expect, test } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { entrar, marcarDestino, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

async function novaOperacao(page: import('@playwright/test').Page, assunto: string) {
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel(/^Origem/).selectOption('SEI');
  await page.getByLabel('Nº do processo SEI').fill('006.00000009/2026-01');
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Categoria').selectOption('Operações Policiais');
  await marcarDestino(page, '1ª CIA');
}

test('operação que já existe: escolhe a pasta, vê o caminho e acompanha o vigia criar', async ({ page }, info) => {
  const assunto = `Impacto ${info.project.name} ${Date.now()}`;
  await novaOperacao(page, assunto);
  const pasta = page.getByRole('group', { name: 'Pasta no servidor' });
  await pasta.getByLabel('Criar pasta no servidor').check();
  await pasta.getByLabel('Pasta que já existe').check();

  // Nome fora da lista do servidor não passa.
  await pasta.getByLabel(/^Pasta em OPERAÇÕES/).fill('NÃO EXISTE');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(pasta.getByText('Escolha uma pasta da lista.')).toBeVisible();

  await pasta.getByLabel(/^Pasta em OPERAÇÕES/).fill('IMPACTO FORÇA TOTAL');
  await expect(pasta.getByLabel(/^Nome da subpasta/)).toHaveValue(assunto);
  await expect(pasta.locator('code')).toContainText(`OPERAÇÕES\\IMPACTO FORÇA TOTAL\\`);
  await expect(pasta.locator('code')).toContainText(`Nº - ${assunto}`);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0); // caminho longo não estoura a tela do celular
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('status')).toContainText('Demanda registrada');
  const numero = (await page.locator('.numero-gerado').innerText()).match(/\d+/)![0];

  // Abre a demanda: aguardando o vigia.
  await page.goto(`/#/demanda/${numero}`);
  await expect(page.getByText(/Aguardando o computador do servidor/)).toBeVisible();

  // O vigia cria e grava o caminho: a tela atualiza sozinha.
  const db = getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-portal-p3' }));
  const ref = db.doc(`demandas/${numero}`);
  expect((await ref.get()).data()?.pastaServidor).toEqual({ modo: 'existente', pasta: 'IMPACTO FORÇA TOTAL', subpasta: assunto, status: 'pendente' });
  const caminho = `C:\\ServidorP3\\2026\\OPERAÇÕES\\IMPACTO FORÇA TOTAL\\12- DEZEMBRO\\${numero} - ${assunto}`;
  await ref.update({ 'pastaServidor.status': 'criada', 'pastaServidor.caminho': caminho });
  await expect(page.getByText('✅ Pasta criada:')).toBeVisible();
  await expect(page.locator('.caminho-pasta')).toHaveText(caminho);
});

test('operação nova: nome sugerido do assunto, editável; sem marcar não pede pasta', async ({ page }, info) => {
  const assunto = `Natal seguro ${info.project.name} ${Date.now()}`;
  await novaOperacao(page, assunto);
  const pasta = page.getByRole('group', { name: 'Pasta no servidor' });
  await pasta.getByLabel('Criar pasta no servidor').check();
  await expect(pasta.getByLabel('Pasta nova')).toBeChecked();
  await expect(pasta.getByLabel(/^Nome da pasta/)).toHaveValue(assunto.toLocaleUpperCase('pt-BR'));
  await pasta.getByLabel(/^Nome da pasta/).fill('NATAL SEGURO');
  // Mudar o assunto depois de editar não apaga o nome escolhido.
  await page.getByLabel('Demanda (resumo)').fill(`${assunto} 2`);
  await expect(pasta.getByLabel(/^Nome da pasta/)).toHaveValue('NATAL SEGURO');
  await expect(pasta.getByLabel(/^Nome da subpasta/)).toHaveValue(`${assunto} 2`);
  await pasta.getByLabel('Criar pasta no servidor').uncheck();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('status')).toContainText('Demanda registrada');
  const numero = (await page.locator('.numero-gerado').innerText()).match(/\d+/)![0];
  const db = getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-portal-p3' }));
  expect((await db.doc(`demandas/${numero}`).get()).data()?.pastaServidor).toBeUndefined();
});
