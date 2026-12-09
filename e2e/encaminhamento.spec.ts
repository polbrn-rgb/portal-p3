import { expect, test } from '@playwright/test';
import { entrar, entrarRE, marcarDestino, sair, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

// A P/3 envia a demanda e não espera resposta: a Cia só recebe e cumpre até o prazo.
test('demanda vai para a Cia só para cumprir: sem resposta e sem aceite da P/3', async ({ page }, info) => {
  test.setTimeout(60_000); // quatro logins seguidos
  const assunto = `Escolta teste ${info.project.name} ${Date.now()}`;
  const linkDaDemanda = () => page.getByRole('link', { name: new RegExp(assunto) });

  // P/3 cadastra para a 3ª Cia
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Categoria').selectOption('Pedidos de Policiamento');
  await marcarDestino(page, '3ª CIA');
  await page.getByLabel('Prazo CPA').fill('2099-12-31');
  await page.getByLabel('Prazo Cia').fill('2099-12-30');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByRole('link', { name: 'Ver lista' }).click();
  await expect(linkDaDemanda()).toContainText('Em aberto');
  await expect(linkDaDemanda()).not.toContainText('responderam');
  // No Numerador aparecem os dois prazos: o do CPA e o da Cia (e cabe na tela do celular).
  await expect(linkDaDemanda()).toContainText('Prazo CPA 31/12/2099 · Prazo Cia 30/12/2099');
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  await sair(page);

  // A 4ª Cia não vê nada dessa demanda
  await entrar(page, '4cia', SENHA_TESTE);
  await expect(page.getByRole('heading', { name: '4ª CIA' })).toBeVisible();
  await expect(linkDaDemanda()).toHaveCount(0);
  await sair(page);

  // 3ª Cia recebe em Pendentes, abre e vê o prazo; não há resposta a enviar
  await entrar(page, '3cia', SENHA_TESTE);
  await expect(page.locator('#secao-pendentes').getByRole('link', { name: new RegExp(assunto) })).toContainText('Novo');
  await linkDaDemanda().click();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  await expect(page.getByRole('status').filter({ hasText: 'Cumprir até 30/12/2099' })).toBeVisible();
  await expect(page.getByLabel('Resposta')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /resposta|Em andamento/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Voltar' }).click();
  await sair(page);

  // P/3 vê que a Cia visualizou, sem Aceitar/Devolver, e a demanda segue só pelo prazo do CPA
  await entrar(page, 'p3', SENHA_TESTE);
  await expect(linkDaDemanda()).toContainText('Em aberto');
  await linkDaDemanda().click();
  const envio = page.getByRole('article', { name: 'Envio 3ª CIA' });
  await expect(envio).toContainText('Visualizado');
  await expect(envio.getByRole('button')).toHaveCount(0);
});

// Login individual da Cia também abre a demanda (sem campo de resposta).
test('Cia com login por RE abre a demanda recebida', async ({ page }, info) => {
  test.setTimeout(60_000);
  const assunto = `Login RE teste ${info.project.name} ${Date.now()}`;
  const linkDaDemanda = () => page.getByRole('link', { name: new RegExp(assunto) });

  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Categoria').selectOption('Pedidos de Policiamento');
  await marcarDestino(page, '3ª CIA');
  await page.getByLabel('Prazo CPA').fill('2099-12-31');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByRole('link', { name: 'Ver lista' }).click();
  await sair(page);

  await entrarRE(page, '333333-3', SENHA_TESTE);
  await linkDaDemanda().click();
  await expect(page.getByRole('heading', { name: /^Demanda / })).toBeVisible();
  await expect(page.getByLabel('Respondido por')).toHaveCount(0);
});
