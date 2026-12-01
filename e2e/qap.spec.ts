import { expect, test } from '@playwright/test';
import { entrar, irParaAbaCia, sair, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

// QAP: a Sala da Cia lança os itens do QAP junto com a produção; a Sala do batalhão confere quem lançou o dia,
// vê o quadro compilado, escreve a mensagem e pede o envio (no emulador o motor não roda: fica "enviando").
test('QAP do dia: a Cia lança, a Sala do batalhão confere, compila e pede o envio', async ({ page }, info) => {
  test.setTimeout(150_000);
  // Um dia e uma Cia por projeto (celular/computador): os dois rodam juntos no mesmo banco de testes.
  const celular = info.project.name === 'celular';
  const cia = celular ? { id: '3cia', sigla: '3ª CIA' } : { id: '4cia', sigla: '4ª CIA' };
  const d = new Date();
  // Dois anos atrás: nenhum outro teste lê esses meses (Documentos Mensais e Banco de dados olham os meses recentes).
  d.setFullYear(d.getFullYear() - 2);
  d.setDate(d.getDate() - (celular ? 2 : 1));
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  await entrar(page, cia.id, SENHA_TESTE);
  await irParaAbaCia(page, 'Sala de Operações');
  await page.getByLabel(/^Dia do serviço/).fill(iso);
  await page.getByRole('group', { name: 'Turno' }).getByRole('button', { name: 'Pelotão Diurno' }).click();
  await page.getByLabel(/^Qual seu pelotão\?/).selectOption('C');
  const form = page.getByRole('form', { name: /Produção do Pel C \(dia\)/ });
  await form.waitFor();
  await form.getByLabel('Ocorrências atendidas').fill('4');
  await form.getByLabel('Telefonemas atendidos').fill('7');
  await form.getByLabel('Efetivo empregado').fill('18');
  await expect(form.getByLabel('Taser', { exact: true })).toBeVisible();
  await form.getByLabel('Taser', { exact: true }).fill('1');
  await expect(form.getByRole('list', { name: 'Conferências' })).toContainText('Houve disparo de taser');
  await form.getByLabel('Disparo de taser').fill('BOPM 77; Sd PM TESTE, RE 1');
  await form.getByLabel('Pessoas presas em flagrante').fill('1');
  await form.getByLabel('Ocorrências com prisão').fill('1');
  await form.getByLabel('Nº do talão').fill('QAP1');
  await form.getByLabel('Nº do BOPC').fill('BC9');
  await form.getByLabel(/^DP/).fill('30º DP');
  await form.getByLabel(/^Nº do BOPM/).fill('BM5');
  await form.getByRole('combobox', { name: /^Natureza da ocorrência/ }).selectOption({ label: 'Roubo' });
  await form.getByRole('button', { name: '+ Incluir flagrante' }).click();
  await expect(form.getByRole('list', { name: 'Flagrantes anotados' })).toContainText('30º DP');
  await form.getByRole('button', { name: /^Salvar (lançamento|correção)$/ }).click();
  await expect(form.getByText(/Lançamento do Pel C \(dia\) de .* salvo\./)).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  // Abrir de novo traz o QAP gravado.
  await page.reload();
  await page.getByLabel(/^Dia do serviço/).fill(iso);
  await page.getByRole('button', { name: 'Pel C (dia) ✓' }).click();
  const deNovo = page.getByRole('form', { name: /Produção do Pel C \(dia\)/ });
  await expect(deNovo.getByLabel('Telefonemas atendidos')).toHaveValue('7');
  await expect(deNovo.getByLabel('Disparo de taser')).toHaveValue('BOPM 77; Sd PM TESTE, RE 1');
  await sair(page);

  await entrar(page, 'sala', SENHA_TESTE);
  await page.getByRole('navigation', { name: 'Sala de Operações' }).getByRole('button', { name: 'QAP do dia' }).click();
  const escolha = page.getByRole('form', { name: 'Escolher o dia' });
  await escolha.getByLabel(/^Dia de serviço/).fill(iso);
  await escolha.getByRole('button', { name: 'Conferir' }).click();
  const quem = page.getByRole('list', { name: 'Lançamentos por unidade' });
  await expect(quem).toContainText(`${cia.sigla}: ❌ falta o turno da noite`);
  await expect(quem).toContainText('1ª CIA: ❌ falta o turno do dia e o turno da noite');

  const quadro = page.getByRole('form', { name: 'Quadro e e-mail do QAP' });
  await expect(quadro.getByLabel('Quantidade de telefonemas atendidos')).toHaveValue('7');
  await expect(quadro.getByLabel('Efetivo empregado')).toHaveValue('18');
  await expect(quadro.getByLabel('Disparo de taser', { exact: true })).toHaveValue('1');
  await expect(quadro.getByLabel('Total de disparos de arma de fogo')).toHaveValue('0');
  await expect(quadro.getByLabel('Relato · Disparo de taser')).toHaveValue('DISPARO DE TASER - ' + cia.sigla + ': BOPM 77; Sd PM TESTE, RE 1');
  await expect(page.getByRole('list', { name: 'Ocorrências do dia' })).toContainText(`Roubo · ${cia.sigla} · 30º DP · BOPM BM5 · BOPC BC9`);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  // Repetição do teste (retry): o pedido anterior continua esperando o motor.
  const esperando = page.getByText('⏳ Preenchendo a planilha e enviando o e-mail…');
  if (!(await esperando.isVisible())) {
    await quadro.getByLabel('Efetivo empregado').fill('20');
    await quadro.getByRole('button', { name: 'Compilar planilha e enviar por e-mail' }).click();
    await expect(quadro.getByText('Escreva a mensagem do e-mail.')).toBeVisible();
    await quadro.getByLabel(/^Mensagem/).fill('Senhores, segue o QAP do 8º BPM/M.');
    await quadro.getByRole('button', { name: 'Compilar planilha e enviar por e-mail' }).click();
    await expect(quadro.getByText(/Marque "Enviar mesmo assim"/)).toBeVisible();
    await quadro.getByLabel(/Enviar mesmo assim/).check();
    await quadro.getByRole('button', { name: 'Compilar planilha e enviar por e-mail' }).click();
  }
  await expect(esperando).toBeVisible();
  await expect(quadro.getByRole('button', { name: 'Compilar planilha e enviar por e-mail' })).toBeDisabled();
});
