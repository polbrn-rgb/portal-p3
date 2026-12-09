import { expect, test } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { entrar, irPara, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

const admin = () => getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-portal-p3' }));

// A data de hoje vem do relógio do aparelho (em São Paulo para a P/3). Sem isto, das 21h à meia-noite
// o navegador de teste (UTC) já estaria no dia seguinte e a hora do cadastro pareceria de outro dia.
test.use({ timezoneId: 'America/Sao_Paulo' });

test('SEI lançado nas pendentes ganha destino e vai para o Numerador', async ({ page }, info) => {
  const assunto = `Escolta SEI ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /Demandas Pendentes/);
  await expect(page.getByRole('heading', { name: 'Demandas Pendentes', level: 2 })).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  await page.getByRole('link', { name: '+ SEI' }).click();
  await page.getByLabel('Nº do processo SEI').fill('006.00000099/2026-01');
  await page.getByLabel('Texto da demanda (cole aqui)').fill(`${assunto}\nDetalhes do processo colado do SEI.`);
  await page.getByRole('button', { name: 'Salvar pendente' }).click();

  const cartao = page.getByRole('article', { name: assunto });
  await expect(cartao).toContainText('SEI nº 006.00000099/2026-01');
  // Data e a hora do cadastro (gravada sozinha).
  await expect(cartao.locator('.pendente-data')).toHaveText(/^\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}$/);
  await cartao.getByText('Ver texto').click();
  await expect(cartao).toContainText('Detalhes do processo colado do SEI.');

  await cartao.getByRole('link', { name: 'Criar demanda' }).click();
  await expect(page.getByRole('heading', { name: 'Nova demanda' })).toBeVisible();
  await expect(page.getByLabel(/^Origem/)).toHaveValue('SEI');
  await expect(page.getByLabel('Nº do processo SEI')).toHaveValue('006.00000099/2026-01');
  await expect(page.getByLabel('Demanda (resumo)')).toHaveValue(assunto);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  await page.getByLabel('Categoria').selectOption('Pedidos de Policiamento');
  await page.getByRole('button', { name: 'Salvar' }).click();

  await expect(page.getByRole('status')).toContainText('Demanda registrada');
  await page.getByRole('link', { name: 'Próxima pendente' }).click();
  await expect(page.getByRole('heading', { name: 'Demandas Pendentes', level: 2 })).toBeVisible();
  await expect(page.getByRole('article', { name: assunto })).toHaveCount(0);

  await irPara(page, 'Numerador');
  await expect(page.getByRole('link', { name: new RegExp(assunto) })).toContainText('Pedidos de Policiamento');
});

test('Ordem Verbal pede quem deu a ordem e leva isso para a demanda', async ({ page }, info) => {
  const ordem = `Reforço no centro ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /Demandas Pendentes/);
  await page.getByRole('link', { name: '+ Ordem Verbal' }).click();
  await page.getByLabel('Qual é a ordem').fill(ordem);
  await page.getByRole('button', { name: 'Salvar pendente' }).click();
  await expect(page.getByText('Informe quem deu a ordem.')).toBeVisible();
  await expect(page.getByLabel('Quem deu a ordem')).toBeFocused();

  await page.getByLabel('Quem deu a ordem').fill('Cmt Btl');
  await page.getByRole('button', { name: 'Salvar pendente' }).click();
  const cartao = page.getByRole('article', { name: ordem });
  await expect(cartao).toContainText('Ordem de: Cmt Btl');

  await cartao.getByRole('link', { name: 'Criar demanda' }).click();
  await expect(page.getByLabel(/^Origem/)).toHaveValue('Ordem Verbal');
  await expect(page.getByLabel(/^Quem deu a ordem/)).toHaveValue('Cmt Btl');
  await expect(page.getByLabel('Nº da origem')).toHaveCount(0);

  // No Numerador da P/3 a linha "Ordem verbal de …" não aparece mais embaixo do número.
  await page.getByLabel('Categoria').selectOption('Pedidos de Policiamento');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByRole('link', { name: 'Ver lista' }).click();
  const item = page.getByRole('link', { name: new RegExp(ordem) });
  await expect(item).toBeVisible();
  await expect(item).not.toContainText('Ordem verbal de');
});

test('descartar pede confirmação e pode ser desfeito', async ({ page }, info) => {
  const assunto = `Descartar ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /Demandas Pendentes/);
  await page.getByRole('link', { name: '+ SEI' }).click();
  await page.getByLabel('Texto da demanda (cole aqui)').fill(assunto);
  await page.getByRole('button', { name: 'Salvar pendente' }).click();

  const cartao = page.getByRole('article', { name: assunto });
  await cartao.getByRole('button', { name: 'Descartar' }).click();
  await cartao.getByLabel('Motivo do descarte (opcional)').fill('Não é da P/3');
  await cartao.getByRole('button', { name: 'Confirmar descarte' }).click();
  await expect(page.getByRole('article', { name: assunto })).toHaveCount(0);

  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByRole('article', { name: assunto })).toBeVisible();
});

test('Cia não vê a aba Demandas Pendentes', async ({ page }) => {
  await entrar(page, '3cia', SENHA_TESTE);
  await expect(page.getByRole('heading', { name: '3ª CIA' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Demandas Pendentes/ })).toHaveCount(0);
});

test('e-mail que chegou mostra a data e a hora da chegada (horário de São Paulo)', async ({ page }, info) => {
  const assunto = `E-mail com hora ${info.project.name} ${Date.now()}`;
  // 10/03/2026 17:42 UTC = 14:42 em São Paulo.
  await admin().doc(`caixaEntrada/email_hora${info.project.name}${Date.now()}`).set({
    tipo: 'email',
    status: 'pendente',
    dataEntrada: '2026-03-10',
    recebidoEm: '2026-03-10T17:42:00.000Z',
    assunto,
    texto: 'Texto do e-mail.',
    remetente: 'cpa@policiamilitar.sp.gov.br',
    linkGmail: '',
    anexos: [],
  });
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /Demandas Pendentes/);
  const cartao = page.getByRole('article', { name: assunto });
  await expect(cartao.locator('.pendente-data')).toHaveText('10/03/2026 às 14:42');
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  // Também ao criar a demanda a partir dela.
  await cartao.getByRole('link', { name: 'Criar demanda' }).click();
  await expect(page.getByRole('region', { name: 'Pendente de origem' }).locator('.pendente-data')).toHaveText('10/03/2026 às 14:42');
});
