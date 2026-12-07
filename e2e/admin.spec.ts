import { expect, test } from '@playwright/test';
import { entrar, irPara, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

// Zerar e mudar o contador estão nos testes de regra (o emulador é dividido com os outros testes).
test('aba Administrador: senha própria, sub-abas e manutenção das listas do numerador', async ({ page }, info) => {
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /Administrador/);

  const senha = page.getByLabel(/Senha do Administrador/);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Digite a senha do Administrador.')).toBeVisible();
  await senha.fill('senha-errada');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Senha incorreta.')).toBeVisible();
  await senha.fill(SENHA_TESTE);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  const subabas = page.getByRole('navigation', { name: 'Administrador' });
  await expect(subabas.getByRole('link')).toHaveText(['Numeração', 'Acessos', 'Listas do numerador', 'Assinaturas de e-mail', 'Modelos de e-mail', 'E-mails bloqueados', 'Pré-preenchimento', 'Zerar portal']);
  await expect(page.getByRole('heading', { name: 'Numeração' })).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  // Zerar: sem digitar ZERAR, nada acontece.
  await subabas.getByRole('link', { name: 'Zerar portal' }).click();
  await page.getByRole('button', { name: /Zerar portal/ }).click();
  await expect(page.getByText('Digite ZERAR para confirmar.')).toBeVisible();

  // Pré-preenchimento pela produção: mostra a situação; salva o mesmo início do global-setup (não mexe nos outros testes).
  await subabas.getByRole('link', { name: 'Pré-preenchimento' }).click();
  await expect(page.getByText('Agora: ligado a partir dos dados de JAN/2000')).toBeVisible();
  const chave = page.getByLabel('Pré-preencher pela produção');
  await chave.uncheck();
  await expect(page.getByLabel('A partir dos dados de')).toHaveCount(0);
  await chave.check();
  await page.getByLabel('A partir dos dados de').fill('');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Escolha o primeiro mês com a produção completa.')).toBeVisible();
  await page.getByLabel('A partir dos dados de').fill('2000-01');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Ligado a partir dos dados de JAN/2000.')).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  // Listas: incluir um responsável, ver no cadastro de demanda, retirar.
  await subabas.getByRole('link', { name: 'Listas do numerador' }).click();
  const nome = `Sd Teste ${info.project.name} ${info.retry}`;
  await page.getByRole('combobox', { name: /^Lista/ }).selectOption('responsaveis');
  await page.getByLabel(/Incluir em Responsável/).fill(nome);
  await page.getByRole('button', { name: '+ Incluir' }).click();
  const itens = page.getByRole('list', { name: 'Itens de Responsável' });
  await expect(itens.getByText(nome)).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  await page.goto('/#/nova');
  await expect(page.getByLabel('Responsável').locator('option', { hasText: nome })).toHaveCount(1);

  await irPara(page, /Administrador/);
  await page.getByLabel(/Senha do Administrador/).fill(SENHA_TESTE);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('navigation', { name: 'Administrador' }).getByRole('link', { name: 'Listas do numerador' }).click();
  await page.getByRole('combobox', { name: /^Lista/ }).selectOption('responsaveis');
  await page.getByRole('listitem').filter({ hasText: nome }).getByRole('button', { name: 'Retirar' }).click();
  await expect(page.getByText(`"${nome}" retirado das demandas novas.`)).toBeVisible();

  await page.goto('/#/nova');
  await expect(page.getByLabel('Responsável').locator('option', { hasText: nome })).toHaveCount(0);
});
