import { expect, test } from '@playwright/test';
import { entrar, entrarRE, irPara, irParaAbaCia, sair, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

const LINK = 'https://docs.google.com/spreadsheets/d/1cY1jbA7AGNLN66tTqH0CyuwHe9X-Xz_DVdcv0xWjado/edit?gid=89920111#gid=89920111';

// P/3 cadastra e compartilha com a FT; a FT mostra à Sala dela; a Sala da FT abre. O link nunca aparece na tela.
test('Planilhas Compartilhadas: P/3 → Força Tática → Sala de Operações da FT', async ({ page }, info) => {
  const nome = `Controle de viaturas ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, 'Planilhas Compartilhadas');
  await page.getByRole('button', { name: '＋ Adicionar planilha' }).click();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Informe o nome da planilha.')).toBeVisible();
  await page.getByLabel(/^Nome da planilha/).fill(nome);
  await page.getByLabel(/^Link da planilha/).fill('https://exemplo.com/planilha');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText(/Cole o link de uma planilha do Google/)).toBeVisible();
  await page.getByLabel(/^Link da planilha/).fill(LINK);
  await page.getByRole('group', { name: /Compartilhar com/ }).getByLabel('CIA FT').check();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText(`Planilha “${nome}” adicionada.`)).toBeVisible();

  const cartao = page.getByRole('article', { name: nome });
  await expect(cartao.getByRole('list', { name: 'Compartilhada com' })).toHaveText('CIA FT');
  await expect(page.getByText('docs.google.com/spreadsheets/d/')).toHaveCount(0);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  if (info.project.name === 'celular') await page.screenshot({ path: test.info().outputPath('p3.png'), fullPage: true });

  // Abrir: nova aba com o link limpo (o Google é simulado: o teste não depende da internet).
  await page.context().route('https://docs.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: 'planilha' }));
  const [aba] = await Promise.all([page.waitForEvent('popup'), cartao.getByRole('button', { name: 'Abrir planilha ↗' }).click()]);
  expect(aba.url()).toContain('/spreadsheets/d/1cY1jbA7AGNLN66tTqH0CyuwHe9X-Xz_DVdcv0xWjado/edit');
  await aba.close();
  await sair(page);

  await entrar(page, 'ft', SENHA_TESTE);
  await irParaAbaCia(page, 'Planilhas Compartilhadas');
  const naFt = page.getByRole('article', { name: nome });
  await expect(naFt).toBeVisible();
  await expect(naFt.getByRole('button', { name: 'Remover' })).toHaveCount(0);
  await naFt.getByLabel('Sala de Operações vê').check();
  await expect(naFt.getByLabel('Sala de Operações vê')).toBeChecked();
  // A caixa marca na hora e fica desabilitada até o banco confirmar: só sai depois de gravado
  // (sair antes perde a gravação e a Sala não vê a planilha).
  await expect(naFt.getByLabel('Sala de Operações vê')).toBeEnabled();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  if (info.project.name === 'celular') await page.screenshot({ path: test.info().outputPath('ft.png'), fullPage: true });
  await sair(page);

  await entrarRE(page, '555555-5', SENHA_TESTE);
  await page.getByRole('link', { name: 'Planilhas Compartilhadas' }).click();
  const naSala = page.getByRole('article', { name: nome });
  await expect(naSala.getByRole('button', { name: 'Abrir planilha ↗' })).toBeVisible();
  await expect(naSala.getByRole('button', { name: 'Editar' })).toHaveCount(0);
  await expect(naSala.getByLabel('Sala de Operações vê')).toHaveCount(0);
});
