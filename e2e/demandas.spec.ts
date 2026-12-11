import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { entrar, irPara, marcarDestino, sair, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

test('P/3 cadastra, busca, conclui e acha a demanda nas concluídas', async ({ page }, info) => {
  const assunto = `Policiamento teste ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);

  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel(/^Origem/).selectOption('SEI');
  await page.getByLabel('Nº do processo SEI').fill('006.00000001/2026-01');
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Categoria').selectOption('Pedidos de Policiamento');
  await marcarDestino(page, '1ª CIA');
  await page.getByLabel('Prazo CPA').fill('2099-12-31');
  await page.getByLabel('Observação').fill('Aguardando assinatura');
  await page.getByRole('button', { name: 'Salvar' }).click();

  // Como no painel do numerador: mostra o número gerado, para copiar.
  await expect(page.getByRole('status')).toContainText('Demanda registrada');
  await expect(page.getByRole('button', { name: 'Copiar número' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver lista' }).click();

  const item = page.getByRole('link', { name: new RegExp(assunto) });
  await expect(item).toBeVisible();
  await expect(item).toContainText('Em aberto');
  await expect(item).toContainText('1ª CIA');
  await expect(item.locator('.item-obs')).toHaveText('📝 Aguardando assinatura'); // a observação aparece no resumo
  await expect(item.locator('.item-entrada')).toBeVisible(); // a data de entrada (hoje) fica junto do número
  await expect(item.locator('.item-entrada')).toContainText(new Date().toLocaleDateString('pt-BR'));
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  // Erro achado: no notebook (1280 px, com o menu lateral) a coluna Saída ficava com ~20 px e o texto virava uma letra por linha.
  expect((await item.locator('.item-saida').boundingBox())!.width).toBeGreaterThan(150);

  await page.getByLabel('Buscar demandas').fill(assunto.slice(-13));
  await expect(page.getByRole('link', { name: /Nº \d+/ })).toHaveCount(1);

  await item.click();
  await page.getByRole('button', { name: 'Concluir' }).click();
  await expect(page.getByRole('heading', { name: 'Numerador', level: 2 })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(assunto) })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Concluídas' }).click();
  await expect(page.getByRole('link', { name: new RegExp(assunto) })).toContainText('Concluído');
});

test('atalho ✅ na lista conclui a demanda sem abrir, só depois de confirmar', async ({ page }, info) => {
  const assunto = `Concluir atalho ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel(/^Origem/).selectOption('SEI');
  await page.getByLabel('Nº do processo SEI').fill('006.00000003/2026-01');
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Categoria').selectOption('Pedidos de Policiamento');
  await marcarDestino(page, '2ª CIA');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('status')).toContainText('Demanda registrada');
  await page.getByRole('link', { name: 'Ver lista' }).click();

  const item = page.getByRole('link', { name: new RegExp(assunto) });
  const numero = (await item.locator('.item-num').innerText()).replace(/\D/g, '');
  const atalho = page.getByRole('button', { name: `Concluir demanda nº ${numero}` });
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  await atalho.click();
  const dialogo = page.getByRole('alertdialog', { name: `Concluir a demanda nº ${numero}?` });
  await expect(dialogo).toContainText(assunto);
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(item).toBeVisible(); // cancelou: nada mudou

  await atalho.click();
  await dialogo.getByRole('button', { name: '✅ Sim, concluir' }).click();
  await expect(page.getByText(`Demanda nº ${numero} concluída.`)).toBeVisible();
  await expect(item).toHaveCount(0);
  await page.getByRole('tab', { name: 'Concluídas' }).click();
  await expect(page.getByRole('link', { name: new RegExp(assunto) })).toContainText('Concluído');
  await expect(page.getByRole('button', { name: `Concluir demanda nº ${numero}` })).toHaveCount(0); // já concluída
});

test('formulário não salva sem os campos obrigatórios', async ({ page }) => {
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByRole('button', { name: 'Salvar' }).click();

  await expect(page.getByRole('alert')).toHaveText('Confira os campos destacados.');
  await expect(page.getByText('Informe a demanda (resumo).')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nova demanda' })).toBeVisible();

  // A página leva até o primeiro dado que falta, com o campo em vermelho; obrigatórios têm *.
  const resumo = page.getByLabel('Demanda (resumo)');
  await expect(resumo).toBeFocused();
  await expect(resumo).toBeInViewport();
  await expect(resumo).toHaveCSS('border-top-color', 'rgb(181, 43, 39)');
  await expect(page.locator('label.campo', { hasText: 'Demanda (resumo)' }).locator('.obrigatorio')).toHaveText('*');
  await expect(page.locator('label.campo', { hasText: 'Observação' }).locator('.obrigatorio')).toHaveCount(0);

  // Corrigiu esse e faltou outro, mais acima: a página sobe até ele; o corrigido deixa de ficar vermelho.
  await resumo.fill('Teste de obrigatórios');
  await page.getByLabel('Data de entrada').fill('');
  await page.getByRole('button', { name: 'Salvar' }).click();
  const data = page.getByLabel('Data de entrada');
  await expect(data).toBeFocused();
  await expect(data).toBeInViewport();
  await expect(page.getByText('Informe a data de entrada.')).toBeVisible();
  await expect(resumo).not.toHaveCSS('border-top-color', 'rgb(181, 43, 39)');
});

test('marcar TODAS cobre as 7 Cias', async ({ page }, info) => {
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  if (info.project.name === 'computador') {
    // Formulário compacto: no computador vai até a Observação sem rolar, com Destinos ao lado da Entrada.
    await expect(page.getByLabel('Observação')).toBeInViewport();
    const entrada = await page.locator('.grupo-entrada').boundingBox();
    const destinos = await page.locator('.grupo-destinos').boundingBox();
    expect(Math.abs((entrada?.y ?? 0) - (destinos?.y ?? 99))).toBeLessThan(2);
  }
  // Destinos começam numa caixa fechada (ocupa pouco espaço) e abrem ao tocar.
  const caixa = page.getByRole('button', { name: /^Escolher destinos/ });
  await expect(caixa).toHaveText(/Nenhum destino/);
  await expect(page.getByLabel('6ª CIA', { exact: true })).toBeHidden();
  await marcarDestino(page, 'TODAS');
  await expect(page.getByLabel('6ª CIA', { exact: true })).toBeChecked();
  await expect(page.getByLabel('6ª CIA', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('P/2', { exact: true })).not.toBeChecked();
  await marcarDestino(page, 'P/2');
  await caixa.click();
  await expect(page.getByLabel('6ª CIA', { exact: true })).toBeHidden();
  await expect(caixa).toHaveText(/TODAS \(as 7 Cias\), P\/2/);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
});

test('Cia não vê o cadastro de demandas', async ({ page }) => {
  await entrar(page, '2cia', SENHA_TESTE);
  await expect(page.getByRole('heading', { name: '2ª CIA' })).toBeVisible();
  await expect(page.getByRole('link', { name: '+ Nova demanda' })).toHaveCount(0);
});

test('lista e formulário cabem na tela, no celular e no computador', async ({ page }) => {
  await entrar(page, 'p3', SENHA_TESTE);
  await expect(page.getByRole('heading', { name: 'Numerador', level: 2 })).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await expect(page.getByRole('heading', { name: 'Nova demanda' })).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
});

test('P/3 lembra o responsável e baixa a planilha de backup com a demanda', async ({ page }, info) => {
  const assunto = `Backup teste ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Responsável').selectOption('Cb Holanda');
  await page.getByRole('button', { name: 'Salvar' }).click();

  // "Lançar outra" já vem com o mesmo responsável.
  await page.getByRole('button', { name: 'Lançar outra' }).click();
  await expect(page.getByLabel('Responsável')).toHaveValue('Cb Holanda');
  await page.getByRole('link', { name: 'Voltar' }).click();

  const baixando = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar planilha' }).click();
  const arquivo = await baixando;
  expect(arquivo.suggestedFilename()).toMatch(/^portal-p3-backup-\d{4}-\d{2}-\d{2}\.csv$/);
  const conteudo = await readFile((await arquivo.path())!, 'utf8');
  expect(conteudo).toContain('Nº Demanda;Demanda;Data Entrada');
  expect(conteudo).toContain(assunto);
  expect(conteudo).toContain('Cb Holanda');
});

test('CFP pede as datas do Btl e a demanda mostra a agenda aguardando o Apps Script', async ({ page }, info) => {
  const assunto = `CFP teste ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Adicionar e gerar pasta CFP').check();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Para o CFP, informe o início.')).toBeVisible();

  await page.getByLabel('Início Btl').fill('2099-12-20');
  await page.getByLabel('Término Btl').fill('2099-12-26');
  await page.getByLabel('Prazo CPA').fill('2099-12-10');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByRole('link', { name: 'Ver lista' }).click();
  await page.getByRole('link', { name: new RegExp(assunto) }).click();

  const bloco = page.getByRole('group', { name: 'Agenda e pasta' });
  await expect(bloco).toContainText('Prazo CPA');
  await expect(bloco).toContainText('Agenda CFP');
  await expect(bloco).toContainText('aguardando');
});

test('painel de prazos conta a demanda atrasada e leva para a lista filtrada', async ({ page }, info) => {
  const assunto = `Painel teste ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Prazo CPA').fill('2020-01-10');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByRole('link', { name: 'Ver lista' }).click();

  await irPara(page, 'Painel');
  await expect(page.getByRole('heading', { name: 'Painel de prazos' })).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  // A P/3 não espera resposta das Cias: o painel não tem mais "Cias atrasadas" nem a tabela por Cia.
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByText('Cias atrasadas')).toHaveCount(0);

  // Aba Estatístico P/3: o painel estatístico (o Dashboard do numerador antigo).
  await page.getByRole('navigation', { name: 'Painel' }).getByRole('link', { name: 'Estatístico P/3' }).click();
  const estatistico = page.getByRole('region', { name: 'Painel estatístico' });
  await expect(estatistico.getByRole('heading', { name: 'Painel estatístico' })).toBeVisible();
  for (const g of ['Por status', 'Por mês de entrada', 'Por responsável', 'Por categoria', 'Por dia da semana (entrada)', 'Por tipo de saída']) {
    await expect(estatistico.getByRole('figure', { name: g })).toBeVisible();
  }
  await expect(estatistico.getByRole('figure', { name: 'Por status' })).toContainText('Atrasado');
  const total = Number(await estatistico.locator('.numero-painel', { hasText: 'Total de demandas' }).locator('strong').innerText());
  expect(total).toBeGreaterThan(0);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  await page.getByRole('navigation', { name: 'Painel' }).getByRole('link', { name: 'Prazos' }).click();
  await page.getByRole('link', { name: /Atrasadas/ }).click();
  await expect(page.getByRole('button', { name: /^Atrasado/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: new RegExp(assunto) })).toContainText('Atrasado');
});

test('P/3 exclui demanda pela lixeira, só depois de confirmar, e a Cia deixa de ver', async ({ page }, info) => {
  const assunto = `Excluir teste ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel(/^Origem/).selectOption('SEI');
  await page.getByLabel('Nº do processo SEI').fill('006.00000002/2026-01');
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Categoria').selectOption('Pedidos de Policiamento');
  await marcarDestino(page, '5ª CIA');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('status')).toContainText('Demanda registrada');
  await page.getByRole('link', { name: 'Ver lista' }).click();

  const item = page.getByRole('link', { name: new RegExp(assunto) });
  await expect(item).toBeVisible();
  const numero = (await item.locator('.item-num').innerText()).replace(/\D/g, '');
  const lixeira = page.getByRole('button', { name: `Excluir demanda nº ${numero}` });

  // Cancelar não exclui.
  await lixeira.click();
  const dialogo = page.getByRole('alertdialog', { name: `Excluir a demanda nº ${numero}?` });
  await expect(dialogo).toContainText(assunto);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(item).toBeVisible();

  // Confirmando, some da lista.
  await lixeira.click();
  await dialogo.getByRole('button', { name: '🗑️ Sim, excluir' }).click();
  await expect(page.getByRole('status')).toContainText(`Demanda nº ${numero} excluída.`);
  await expect(item).toHaveCount(0);
  await page.goto(`/#/demanda/${numero}`);
  await expect(page.getByRole('alert')).toContainText(`A demanda nº ${numero} foi excluída.`);

  await sair(page);
  await entrar(page, '5cia', SENHA_TESTE);
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible();
  await expect(page.getByText(assunto)).toHaveCount(0);
});
