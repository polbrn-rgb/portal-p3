import { expect, test } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { entrar, irPara, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

const admin = () => getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-portal-p3' }));

// Operações → Gerador CPP: preenche, vê as opções quando faltam pontos, confere a prévia e pede ao motor.
test('Gerador CPP: opções de PE, PE O.Sv, prévia sem concomitância e pedido ao motor', async ({ page }, info) => {
  const operacao = 'CPP TESTE';
  // Começa sem pedido: um pedido parado (de outra tentativa) deixaria o botão Gerar bloqueado.
  if (info.project.name !== 'celular') await admin().doc('config/geradorCpp').delete();
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /^Operações/);
  await page.getByRole('navigation', { name: 'Operações' }).getByRole('link', { name: 'Gerador CPP' }).click();
  await expect(page.getByRole('heading', { name: 'Gerador CPP', level: 2 })).toBeVisible();

  // Sem os dados obrigatórios não gera.
  await page.getByRole('button', { name: /Gerar .*CPP\(s\) no Drive/ }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Corrija os campos marcados.' })).toBeVisible();

  const op = page.getByRole('group', { name: 'Operação' });
  await op.getByLabel(/^Nome da operação/).fill(operacao);
  await op.getByLabel(/^Data/).fill('2026-12-20');
  await op.getByLabel(/^Local da revista/).fill('RUA VILELA, 331');
  const locais = page.getByRole('group', { name: 'Viaturas e locais' });
  await locais.getByLabel(/^Quantidade de CPPs/).fill('8');
  await locais.getByLabel(/^Locais de saturação/).fill('Área 1\nÁrea 2');
  await locais.getByLabel(/^Pontos de estacionamento/).fill('Ponto A\nPonto B');

  // 2 PEs atendem 6 viaturas: com 8, mostra as opções.
  await expect(locais).toContainText('Faltam pontos para 8 viaturas');
  await locais.getByLabel(/Manter 40 min/).check();
  await expect(page.getByRole('group', { name: 'Prévia' })).toContainText('coincidência(s) no PE');
  await locais.getByLabel(/Aumentar a saturação para 60 min/).check();
  await expect(page.getByRole('group', { name: 'Prévia' })).toContainText('✅ Nenhuma viatura no mesmo PE ao mesmo tempo.');

  // PE O.Sv só para os CPPs 1 e 2.
  await page.getByRole('button', { name: '+ PE O.Sv' }).click();
  const osv = page.getByRole('group', { name: 'PE O.Sv 1' });
  await osv.getByLabel('Início às').fill('18:00');
  await osv.getByLabel('Local').fill('Fórum');
  await osv.getByLabel('CPPs').fill('1-2');

  const previa = page.getByRole('group', { name: 'Prévia' });
  await previa.getByRole('button', { name: 'CPP 2', exact: true }).click();
  const tabela = previa.getByRole('table', { name: 'CPP 2' });
  await expect(tabela.getByRole('row').filter({ hasText: 'PE O.Sv' })).toContainText('18:00');
  await expect(tabela.getByRole('row').last()).toContainText('Encerramento');
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  // O pedido é um só (config/geradorCpp.pedido): os dois tamanhos de tela rodam juntos e um trocaria o do outro.
  if (info.project.name === 'celular') return;

  await page.getByRole('button', { name: 'Gerar 8 CPP(s) no Drive' }).click();
  await expect(page.getByText(`⏳ Gerando "${operacao} - 20-12-2026"`)).toBeVisible();
  // A tela mostra o pedido antes de o banco confirmar: espera a gravação chegar.
  const ler = async () => (await admin().doc('config/geradorCpp').get()).data();
  await expect.poll(async () => (await ler())?.pedido?.status).toBe('pedido');
  const salvo = (await ler())!;
  expect(salvo.pedido).toMatchObject({ status: 'pedido', pasta: `${operacao} - 20-12-2026`, horas: 8, termino: '23:00' });
  expect(salvo.pedido.cpps).toHaveLength(8);
  expect(salvo.modelos[operacao]).toMatchObject({ pes: 'Ponto A\nPonto B', seFaltarPonto: 'ajustar' });

  // Resposta do motor: link da pasta.
  await admin()
    .doc('config/geradorCpp')
    .set({ pedido: { status: 'gerado', pasta: 'X', pastaCriada: `${operacao} - 20-12-2026`, link: 'https://drive.google.com/x', resultado: '8 CPP(s) + 1 PDF com todos.' } }, { merge: true });
  await expect(page.getByRole('link', { name: '📂 Abrir pasta' })).toHaveAttribute('href', 'https://drive.google.com/x');

  // Na próxima vez, os locais e horários vêm dos dados salvos.
  await page.reload();
  await irPara(page, /^Operações/);
  await page.getByRole('navigation', { name: 'Operações' }).getByRole('link', { name: 'Gerador CPP' }).click();
  await page.getByLabel('Usar dados salvos de uma operação').selectOption(operacao);
  await expect(page.getByRole('group', { name: 'Viaturas e locais' }).getByLabel(/^Pontos de estacionamento/)).toHaveValue('Ponto A\nPonto B');
  await expect(page.getByRole('group', { name: 'PE O.Sv 1' }).getByLabel('Local')).toHaveValue('Fórum');
});
