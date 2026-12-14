import { deflateSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { entrar, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

const admin = () => getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-portal-p3' }));

// Ofício mínimo como o da Fundação Casa (texto compactado).
const conteudo = 'BT (00798/2026) Tj ET BT (Data) Tj (11/12/2026) Tj (Hora) Tj (07:30) Tj ET BT (Adolescente\\(s\\)) Tj (FULANO DE TESTE) Tj ET';
const oficio = Buffer.concat([Buffer.from('%PDF-1.3\n1 0 obj << /Filter /FlateDecode >> stream\n'), deflateSync(conteudo), Buffer.from('\nendstream endobj')]);

test('Escoltas: campo da planilha, rodízio/FT, leitura do ofício e e-mail de escolta', async ({ page }, info) => {
  await admin().doc('assinaturas/cap-filipi').set({ nome: 'Cap Filipi', re: '', nomeCompleto: 'FILIPI TESTE', posto: 'Cap PM' });
  await admin().doc('assinaturas/sd-priscila').set({ nome: 'Sd Priscila', re: '', nomeCompleto: 'PRISCILA TESTE', posto: 'SD PM - 1C' });
  const assunto = `Escolta ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Responsável').selectOption('Sd Priscila');
  const bloco = page.getByRole('group', { name: 'Escolta' });
  await expect(bloco).toHaveCount(0);
  await expect(page.getByRole('button', { name: /E-mail de Escolta/ })).toHaveCount(0);

  await page.getByLabel('Categoria').selectOption('Escoltas');
  await expect(bloco).toContainText(/Vai para: \dª Cia PM \(próxima do rodízio\)/);
  await bloco.getByLabel('Escolta especial: vai para a Cia FT?').check();
  await expect(bloco).toContainText('Vai para: FT (fora do rodízio)');

  // Sem os dados da planilha não salva.
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(bloco.getByText('Informe o nome do interno.')).toBeVisible();

  await bloco.getByLabel(/Ofício \(PDF\)/).setInputFiles({ name: 'oficio.pdf', mimeType: 'application/pdf', buffer: oficio });
  await expect(bloco.getByLabel(/Nome do interno/)).toHaveValue('FULANO DE TESTE');
  await expect(bloco.getByLabel(/Nº do ofício/)).toHaveValue('798/26');
  await expect(bloco.getByLabel(/Data da escolta/)).toHaveValue('2026-12-11');
  await expect(bloco.getByLabel(/Horário/)).toHaveValue('07h30');
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  await page.getByRole('button', { name: /E-mail de Escolta/ }).click();
  const compor = page.getByRole('group', { name: 'Novo e-mail' });
  await expect(compor.getByLabel(/^Ao/)).toHaveValue('Ao Sr. Cmt Cia FT.');
  await expect(compor.getByLabel('Modelo')).toHaveCount(0);
  await expect(compor).toContainText('oficio.pdf');
  // Trocou o ofício com o e-mail aberto: vai só o novo, não os dois.
  await bloco.getByLabel(/Ofício \(PDF\)/).setInputFiles({ name: 'oficio2.pdf', mimeType: 'application/pdf', buffer: oficio });
  await expect(compor).toContainText('oficio2.pdf');
  await expect(compor).not.toContainText('oficio.pdf');
  await compor.getByLabel(/^Para/).fill('ft@teste.com');
  await compor.getByText(/^Prévia/).click();
  await expect(compor.locator('.previa-email-corpo')).toContainText('Anexo: Ofício 798/26.');
  await expect(compor).toContainText('Assunto: MENSAGEM Nº 8BPMM-____');
  await expect(compor.getByRole('img', { name: 'Assinatura de quem transmitiu' })).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: 'Salvar e enviar e-mail' }).click();
  await expect(page.getByRole('status')).toContainText('Demanda registrada');
  const numero = Number((await page.locator('.numero-gerado').innerText()).replace(/\D/g, ''));
  const salva = (await admin().doc(`demandas/${numero}`).get()).data();
  expect(salva).toMatchObject({ escoltaPendente: true, escolta: { nome: 'FULANO DE TESTE', oficio: '798/26', cia: 'ft' }, destinos: ['ft'] });
  const emails = (await admin().collection('emails').where('demandaNumero', '==', numero).get()).docs.map((d) => d.data());
  expect(emails).toHaveLength(1);
  expect(emails[0].assunto).toBe(`MENSAGEM Nº 8BPMM-${numero}/03/26 - Solicitação de Escolta.`);
  expect(emails[0].html).toContain(`Ao Sr. Cmt Cia FT.`);
  expect(emails[0].anexos).toHaveLength(1);
});
