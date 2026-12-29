import { expect, test, type Page } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { entrar, irPara, sobraLateral } from './ajuda';
import { SENHA_TESTE } from './dados';

const admin = () => getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-portal-p3' }));

// O e-mail só sai com as assinaturas do Capitão e de quem transmite (Administrador → Assinaturas de e-mail).
async function assinaturas() {
  await admin().doc('assinaturas/cap-filipi').set({ nome: 'Cap Filipi', re: '', nomeCompleto: 'FILIPI TESTE', posto: 'Cap PM' });
  await admin().doc('assinaturas/sd-priscila').set({ nome: 'Sd Priscila', re: '', nomeCompleto: 'PRISCILA TESTE', posto: 'SD PM - 1C' });
}

async function emailsDa(numero: number) {
  const s = await admin().collection('emails').where('demandaNumero', '==', numero).get();
  return s.docs.map((d) => d.data());
}

const numeroGerado = async (page: Page) => Number((await page.locator('.numero-gerado').innerText()).replace(/\D/g, ''));

test('demanda que chegou por e-mail: responde com o nº e o tipo de saída no cabeçalho', async ({ page }, info) => {
  await assinaturas();
  const id = `email_e2e${info.project.name}${Date.now()}`;
  const assunto = `Pedido de apoio ${info.project.name} ${Date.now()}`;
  await admin().doc(`caixaEntrada/${id}`).set({
    tipo: 'email',
    status: 'pendente',
    dataEntrada: '2026-03-10',
    recebidoEm: new Date().toISOString(),
    assunto,
    texto: 'Solicito apoio de policiamento no evento.',
    remetente: 'CPA M-11 <CPAM11@policiamilitar.sp.gov.br>',
    linkGmail: '',
    anexos: [],
  });

  await entrar(page, 'p3', SENHA_TESTE);
  await page.evaluate((i) => (window.location.hash = `#/destinar/${i}`), id);
  const bloco = page.getByRole('group', { name: 'E-mail', exact: true });
  // Fechado: só os botões (ocupa pouco espaço).
  await expect(bloco.getByRole('button')).toHaveText(['↩️ Responder e-mail', '➡️ Encaminhar e-mail', '✉️ Novo e-mail']);
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toBeVisible();

  await page.getByLabel('Responsável').selectOption('Sd Priscila');
  await bloco.getByRole('button', { name: /Responder e-mail/ }).click();
  const compor = page.getByRole('group', { name: 'Responder e-mail' });
  await expect(compor.getByLabel(/^Para/)).toHaveValue('cpam11@policiamilitar.sp.gov.br');
  await expect(compor.getByLabel(/^Transmitido por/)).toHaveValue('Sd Priscila');
  await expect(compor.getByLabel('Modelo')).not.toHaveValue('');
  // O usuário vê o texto como vai sair (com a demanda), sem {demanda} e afins.
  await expect(compor.getByRole('textbox', { name: /^Texto/ })).toHaveText(new RegExp(assunto));
  await expect(compor.getByRole('textbox', { name: /^Texto/ })).not.toHaveText(/[{}]/);
  await compor.getByLabel(/^Ao/).fill('Ao Sr. Cmt CPA M-11');
  await compor.getByRole('textbox', { name: /^Texto/ }).fill('Em resposta sobre {demanda}, segue {tipo} {numero}.');
  // Anexos de outros tipos além de PDF; tipo não aceito avisa e dá para tirar.
  const anexar = compor.getByLabel('Anexar arquivos ao e-mail');
  await anexar.setInputFiles([
    { name: 'Relatório.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('docx teste') },
    { name: 'mapa.png', mimeType: 'image/png', buffer: Buffer.from('png teste') },
  ]);
  await anexar.setInputFiles({ name: 'pasta.zip', mimeType: 'application/zip', buffer: Buffer.from('zip') });
  const anexos = compor.getByRole('list', { name: 'Anexos escolhidos' });
  await expect(anexos.getByRole('listitem')).toHaveCount(3);
  await expect(compor.getByRole('alert').filter({ hasText: 'pasta.zip: tipo não aceito' })).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  await compor.getByRole('button', { name: 'Tirar pasta.zip' }).click();
  await expect(anexos.getByRole('listitem')).toHaveCount(2);
  await expect(compor.getByText(/tipo não aceito/)).toHaveCount(0);
  await compor.getByText(/^Prévia/).click();
  await expect(compor.locator('.previa-email-corpo')).toContainText('OFÍCIO Nº 8BPMM-____/03/26');
  await expect(compor.locator('.previa-email-corpo')).toContainText('Mensagem original');
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  // As assinaturas são desenhadas no aparelho (sem a fonte da internet leva alguns segundos).
  await expect(compor.getByRole('img', { name: 'Assinatura de quem transmitiu' })).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: 'Salvar e enviar e-mail' }).click();
  await expect(page.getByRole('status')).toContainText('Demanda registrada');
  await expect(page.getByRole('status')).toContainText('E-mail na fila');

  const numero = await numeroGerado(page);
  const [email, ...outros] = await emailsDa(numero);
  expect(outros).toHaveLength(0);
  expect(email).toMatchObject({
    atalho: 'numerador',
    modo: 'responder',
    status: 'pedido',
    para: ['cpam11@policiamilitar.sp.gov.br'],
    numeroMensagem: `8BPMM-${numero}/03/26`,
    assunto: `OFÍCIO Nº 8BPMM-${numero}/03/26 - ${assunto}`,
    transmissor: 'sd-priscila',
  });
  expect(email.html).toContain(`Em resposta sobre ${assunto}, segue OFÍCIO 8BPMM-${numero}/03/26.`);
  expect(email.html).toContain('Solicito apoio de policiamento no evento.');
  expect(email.imagens.chefe).toMatch(/^data:image\/png;base64,/);
  // Os anexos ficam no banco só até o motor enviar (ele apaga depois), com o tipo certo.
  expect(email.anexos.map((a: { tipo: string; nome: string }) => [a.tipo, a.nome])).toEqual([
    ['arquivo', 'Relatório.docx'],
    ['arquivo', 'mapa.png'],
  ]);
  const tipos = await Promise.all(email.anexos.map(async (a: { id: string }) => (await admin().doc(`arquivos/${a.id}`).get()).data()?.tipo));
  expect(tipos).toEqual(['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/png']);
  // A demanda segue em aberto (o e-mail do Numerador não conclui).
  expect((await admin().doc(`demandas/${numero}`).get()).data()).toMatchObject({ status: 'em_aberto', origem: 'E-mail' });
});

test('demanda nova: só "Novo e-mail"; confere o e-mail antes de salvar e dá para desistir', async ({ page }, info) => {
  await assinaturas();
  const assunto = `Sem e-mail ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  const bloco = page.getByRole('group', { name: 'E-mail', exact: true });
  await expect(bloco.getByRole('button')).toHaveText(['✉️ Novo e-mail']);

  // O Para da última vez chega depois do clique: espera chegar para só então apagar (senão ele volta e o teste oscila).
  await admin().doc('config/emails').set({ numerador: { para: 'ultimo@teste.com', cc: '' } }, { merge: true });
  await bloco.getByRole('button', { name: /Novo e-mail/ }).click();
  const compor = page.getByRole('group', { name: 'Novo e-mail' });
  await expect(compor.getByLabel(/^Para/)).not.toHaveValue('');
  await compor.getByLabel(/^Para/).fill('');
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Salvar e enviar e-mail' }).click();
  await expect(compor.getByText('Informe para quem vai o e-mail.')).toBeVisible();
  await expect(page.getByText('Demanda registrada')).toHaveCount(0);

  // Desistiu do e-mail: volta a ser só "Salvar" e nada vai para a fila.
  await compor.getByRole('button', { name: '✕ Não enviar e-mail' }).click();
  await expect(page.getByRole('group', { name: 'Novo e-mail' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Demanda registrada');
  await expect(page.getByRole('status')).not.toContainText('E-mail');
  expect(await emailsDa(await numeroGerado(page))).toHaveLength(0);
});

test('Administrador cria um modelo e ele aparece na caixa "Modelo" do Numerador', async ({ page }, info) => {
  await assinaturas();
  const nome = `Modelo e2e ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /Administrador/);
  await page.getByLabel(/Senha do Administrador/).fill(SENHA_TESTE);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('navigation', { name: 'Administrador' }).getByRole('link', { name: 'Modelos de e-mail' }).click();
  await expect(page.getByRole('heading', { name: 'Modelos de e-mail' })).toBeVisible();

  const novo = page.locator('.cartao', { has: page.getByRole('heading', { name: 'Novo e-mail' }) });
  await novo.getByRole('button', { name: '+ Novo modelo' }).click();
  await novo.getByRole('button', { name: 'Salvar modelo' }).click();
  await expect(novo.getByText('Dê um nome ao modelo.')).toBeVisible();
  await novo.getByLabel(/^Nome do modelo/).fill(nome);
  await novo.getByLabel(/^Ao/).fill('Aos Srs. Cmts de Cia');
  await novo.getByLabel(/^Texto do e-mail/).fill('Convoco para {demanda} ({tipo} {numero}).');
  await novo.getByRole('button', { name: 'Salvar modelo' }).click();
  await expect(page.getByRole('status')).toHaveText('Modelo salvo.');
  await expect(novo.getByText(nome)).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  // No Numerador: escolhe o modelo e o texto vem pronto.
  await page.evaluate(() => (window.location.hash = '#/nova'));
  await page.getByLabel('Demanda (resumo)').fill('Reunião de comando');
  await page.getByRole('group', { name: 'E-mail', exact: true }).getByRole('button', { name: /Novo e-mail/ }).click();
  const compor = page.getByRole('group', { name: 'Novo e-mail' });
  await compor.getByLabel('Modelo').selectOption({ label: nome });
  await expect(compor.getByLabel(/^Ao/)).toHaveValue('Aos Srs. Cmts de Cia');
  // Já vem pronto: a demanda e o tipo no lugar das variáveis; o nº (que só existe ao salvar) com ____.
  await expect(compor.getByRole('textbox', { name: /^Texto/ })).toHaveText(/^Convoco para Reunião de comando \(OFÍCIO 8BPMM-____\/03\/\d{2}\)\.$/);
  // Mudou a demanda: o texto acompanha.
  await page.getByLabel('Demanda (resumo)').fill('Reunião de comandantes');
  await expect(compor.getByRole('textbox', { name: /^Texto/ })).toHaveText(/^Convoco para Reunião de comandantes \(OFÍCIO/);
  // Editou à mão: o texto fica como a pessoa deixou.
  await compor.getByRole('textbox', { name: /^Texto/ }).fill('Texto meu.');
  await page.getByLabel('Demanda (resumo)').fill('Reunião geral');
  await expect(compor.getByRole('textbox', { name: /^Texto/ })).toHaveText('Texto meu.');
  await compor.getByText(/^Prévia/).click();
  await expect(compor.locator('.previa-email-corpo')).toContainText('Texto meu.');

  // Limpa: exclui o modelo criado.
  await irPara(page, /Administrador/);
  // Sair da aba fecha o Administrador: entra de novo.
  await page.getByLabel(/Senha do Administrador/).fill(SENHA_TESTE);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('navigation', { name: 'Administrador' }).getByRole('link', { name: 'Modelos de e-mail' }).click();
  page.once('dialog', (d) => void d.accept());
  await page.locator('.item-modelo', { hasText: nome }).getByRole('button', { name: 'Excluir' }).click();
  await expect(page.getByRole('status')).toHaveText('Modelo excluído.');
  await expect(page.getByText(nome)).toHaveCount(0);
});

test('responder: "De:" só com o nome (Outlook da PM) usa o e-mail cadastrado com esse nome', async ({ page }, info) => {
  await assinaturas();
  const marca = `${info.project.name}${Date.now()}`;
  const contato = { id: `e2e-de-${marca}`, nome: `CPA/M-11 - Seção Operacional ${marca}`, email: `secop.${marca}@policiamilitar.sp.gov.br` };
  await admin().doc('config/contatosEmail').set({ itens: FieldValue.arrayUnion(contato) }, { merge: true });
  const id = `email_e2eDe${marca}`;
  await admin().doc(`caixaEntrada/${id}`).set({
    tipo: 'email',
    status: 'pendente',
    dataEntrada: '2026-03-10',
    recebidoEm: new Date().toISOString(),
    assunto: `Pedido ${marca}`,
    texto: 'Solicito apoio.',
    remetente: `CPA M-11 – Seção Operacional ${marca}`,
    linkGmail: '',
    anexos: [],
  });
  try {
    await entrar(page, 'p3', SENHA_TESTE);
    await page.evaluate((i) => (window.location.hash = `#/destinar/${i}`), id);
    await page.getByRole('group', { name: 'E-mail', exact: true }).getByRole('button', { name: /Responder e-mail/ }).click();
    const compor = page.getByRole('group', { name: 'Responder e-mail' });
    await expect(compor.getByLabel(/^Para/)).toHaveValue(contato.email);
    expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  } finally {
    await admin().doc('config/contatosEmail').update({ itens: FieldValue.arrayRemove(contato) });
    await admin().doc(`caixaEntrada/${id}`).delete();
  }
});

test('Administrador cadastra e-mails; no e-mail a pessoa escolhe da lista ou escreve à mão', async ({ page }, info) => {
  await assinaturas();
  const nome = `Contato e2e ${info.project.name} ${Date.now()}`;
  const endereco = `e2e.${info.project.name}.${Date.now()}@policiamilitar.sp.gov.br`;
  const grupo = `Grupo e2e ${info.project.name} ${Date.now()}`;
  const [g1, g2] = ['g1', 'g2'].map((g) => `${g}.${info.project.name}.${Date.now()}@policiamilitar.sp.gov.br`);
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /Administrador/);
  await page.getByLabel(/Senha do Administrador/).fill(SENHA_TESTE);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('navigation', { name: 'Administrador' }).getByRole('link', { name: 'E-mails cadastrados' }).click();

  const cadastro = page.getByRole('region', { name: 'E-mails cadastrados' });
  await cadastro.getByRole('button', { name: '+ Novo e-mail' }).click();
  await cadastro.getByLabel(/^Nome/).fill(nome);
  await cadastro.getByLabel(/^E-mail/).fill('sem-dominio@pm');
  await cadastro.getByRole('button', { name: 'Salvar e-mail' }).click();
  await expect(cadastro.getByText('E-mail inválido (confira o @ e o domínio).')).toBeVisible();
  await cadastro.getByLabel(/^E-mail/).fill(endereco.toUpperCase());
  await cadastro.getByRole('button', { name: 'Salvar e-mail' }).click();
  await expect(cadastro.getByRole('status')).toHaveText('E-mail salvo.');
  await expect(cadastro.locator('.item-contato', { hasText: nome })).toContainText(endereco);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  // Vários e-mails de uma vez, separados por ";": um com erro avisa qual é; depois salva todos no mesmo cadastro.
  // O e-mail que já está em outro cadastro também entra (grupos podem repetir endereços).
  await cadastro.getByRole('button', { name: '+ Novo e-mail' }).click();
  await cadastro.getByLabel(/^Nome/).fill(grupo);
  await cadastro.getByLabel(/^E-mail/).fill(`${g1}; sem-dominio@pm`);
  await cadastro.getByRole('button', { name: 'Salvar e-mail' }).click();
  await expect(cadastro.getByText('E-mail inválido: sem-dominio@pm (confira o @ e o domínio).')).toBeVisible();
  await cadastro.getByLabel(/^E-mail/).fill(`${g1};${g2.toUpperCase()} ;${endereco}`);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  await cadastro.getByRole('button', { name: 'Salvar e-mail' }).click();
  await expect(cadastro.getByRole('status')).toHaveText('E-mail salvo.');
  await expect(cadastro.locator('.item-contato', { hasText: grupo })).toContainText(`${g1}; ${g2}; ${endereco}`);

  // No Numerador: escreve um à mão e acrescenta o cadastrado.
  await page.evaluate(() => (window.location.hash = '#/nova'));
  await page.getByLabel('Demanda (resumo)').fill('Teste de lista');
  await page.getByRole('group', { name: 'E-mail', exact: true }).getByRole('button', { name: /Novo e-mail/ }).click();
  const compor = page.getByRole('group', { name: 'Novo e-mail' });
  await compor.getByLabel(/^Para/).fill('digitado@policiamilitar.sp.gov.br');
  await compor.getByLabel('Adicionar ao Para um e-mail cadastrado').selectOption(endereco);
  await expect(compor.getByLabel(/^Para/)).toHaveValue(`digitado@policiamilitar.sp.gov.br, ${endereco}`);
  // Já está no Para: não dá para pôr de novo; no Cc entra normalmente.
  await expect(compor.getByLabel('Adicionar ao Para um e-mail cadastrado').locator(`option[value="${endereco}"]`)).toBeDisabled();
  await compor.getByLabel(/^Cc/).fill('');
  await compor.getByLabel('Adicionar ao Cc um e-mail cadastrado').selectOption(endereco);
  await expect(compor.getByLabel(/^Cc/)).toHaveValue(endereco);
  // Cadastro com vários e-mails: escolher o nome põe todos.
  await compor.getByLabel('Adicionar ao Cc um e-mail cadastrado').selectOption({ label: `${grupo} (${g1}; ${g2}; ${endereco})` });
  await expect(compor.getByLabel(/^Cc/)).toHaveValue(`${endereco}, ${g1}, ${g2}`);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  // Limpa: exclui o e-mail cadastrado.
  await irPara(page, /Administrador/);
  await page.getByLabel(/Senha do Administrador/).fill(SENHA_TESTE);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('navigation', { name: 'Administrador' }).getByRole('link', { name: 'E-mails cadastrados' }).click();
  page.once('dialog', (d) => void d.accept());
  await cadastro.locator('.item-contato', { hasText: nome }).getByRole('button', { name: 'Excluir' }).click();
  await expect(cadastro.getByRole('status')).toHaveText('E-mail excluído.');
  await expect(cadastro.getByText(nome)).toHaveCount(0);
  page.once('dialog', (d) => void d.accept());
  await cadastro.locator('.item-contato', { hasText: grupo }).getByRole('button', { name: 'Excluir' }).click();
  await expect(cadastro.getByText(grupo)).toHaveCount(0);
});

test('Administrador cadastra destinatários; no e-mail um toque preenche o "Ao"', async ({ page }, info) => {
  await assinaturas();
  const marca = `${info.project.name} ${Date.now()}`;
  const gt = `Ao Sr. Cmt do CPA M-11 (Via GT) ${marca}`;
  const secop = `Ao Sr. Cmt do CPA M-11 (Via Secop) ${marca}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /Administrador/);
  await page.getByLabel(/Senha do Administrador/).fill(SENHA_TESTE);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('navigation', { name: 'Administrador' }).getByRole('link', { name: 'Destinatários' }).click();
  const cadastro = page.getByRole('region', { name: 'Destinatários' });
  for (const d of [gt, `${secop} x`]) {
    await cadastro.getByLabel(/^Novo destinatário/).last().fill(d);
    await cadastro.getByRole('button', { name: 'Salvar destinatário' }).click();
    await expect(cadastro.locator('.item-contato', { hasText: d })).toBeVisible();
  }
  // Repetido avisa; editar troca o texto.
  await cadastro.getByLabel(/^Novo destinatário/).last().fill(gt);
  await cadastro.getByRole('button', { name: 'Salvar destinatário' }).click();
  await expect(cadastro.getByText('Esse destinatário já está na lista.')).toBeVisible();
  await cadastro.locator('.item-contato', { hasText: secop }).getByRole('button', { name: 'Editar' }).click();
  const edicao = cadastro.getByRole('form', { name: 'Editar destinatário' });
  await edicao.getByRole('textbox').fill(secop);
  await edicao.getByRole('button', { name: 'Salvar destinatário' }).click();
  await expect(cadastro.getByText(secop, { exact: true })).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  await page.evaluate(() => (window.location.hash = '#/nova'));
  await page.getByLabel('Demanda (resumo)').fill('Teste de destinatário');
  await page.getByRole('group', { name: 'E-mail', exact: true }).getByRole('button', { name: /Novo e-mail/ }).click();
  const compor = page.getByRole('group', { name: 'Novo e-mail' });
  const ao = compor.getByRole('textbox', { name: /^Ao/ });
  await compor.getByRole('button', { name: gt }).click();
  await expect(ao).toHaveValue(gt);
  await compor.getByRole('button', { name: secop }).click();
  await expect(ao).toHaveValue(secop);
  await expect(compor.getByRole('button', { name: secop })).toHaveAttribute('aria-pressed', 'true');
  // Trocar para um modelo sem "Ao" próprio não apaga o destinatário escolhido.
  await compor.getByLabel('Modelo').selectOption('');
  await compor.getByLabel('Modelo').selectOption({ label: 'Mensagem padrão' });
  await expect(ao).toHaveValue(secop);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  await admin().doc('config/contatosEmail').update({ destinatarios: FieldValue.arrayRemove(gt, secop) });
});

test('Administrador bloqueia e desbloqueia remetentes das Demandas Pendentes', async ({ page }, info) => {
  const a = `bloq.${info.project.name}.${Date.now()}@loja.com`;
  const dominio = `@${info.project.name}${Date.now()}.com`;
  await entrar(page, 'p3', SENHA_TESTE);
  await irPara(page, /Administrador/);
  await page.getByLabel(/Senha do Administrador/).fill(SENHA_TESTE);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('navigation', { name: 'Administrador' }).getByRole('link', { name: 'E-mails bloqueados' }).click();

  const bloqueio = page.getByRole('region', { name: 'E-mails bloqueados' });
  await bloqueio.getByRole('button', { name: 'Bloquear', exact: true }).click();
  await expect(bloqueio.getByText('Informe o e-mail (ou o domínio, começando com @).')).toBeVisible();
  await bloqueio.getByLabel(/^E-mail ou domínio/).fill(`${a}; sem-dominio@pm`);
  await bloqueio.getByRole('button', { name: 'Bloquear', exact: true }).click();
  await expect(bloqueio.getByText('E-mail inválido: sem-dominio@pm (confira o @ e o domínio).')).toBeVisible();

  // Vários de uma vez, separados por ";": endereço inteiro e domínio todo.
  await bloqueio.getByLabel(/^E-mail ou domínio/).fill(`${a.toUpperCase()}; ${dominio}`);
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);
  await bloqueio.getByRole('button', { name: 'Bloquear', exact: true }).click();
  await expect(bloqueio.getByRole('status')).toHaveText('2 e-mails bloqueados.');
  await expect(bloqueio.getByLabel(/^E-mail ou domínio/)).toHaveValue('');
  await expect(bloqueio.locator('.item-contato', { hasText: a })).toBeVisible();
  await expect(bloqueio.locator('.item-contato', { hasText: dominio })).toBeVisible();
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  await bloqueio.getByLabel(/^E-mail ou domínio/).fill(a);
  await bloqueio.getByRole('button', { name: 'Bloquear', exact: true }).click();
  await expect(bloqueio.getByText('Este e-mail já está bloqueado.')).toBeVisible();

  // Desbloquear (limpa o que o teste criou); o motor recebe a lista do que reler.
  for (const item of [a, dominio]) {
    page.once('dialog', (d) => void d.accept());
    await bloqueio.locator('.item-contato', { hasText: item }).getByRole('button', { name: 'Desbloquear' }).click();
    await expect(bloqueio.locator('.item-contato', { hasText: item })).toHaveCount(0);
  }
  await expect(bloqueio.getByRole('status')).toContainText('E-mail desbloqueado.');
});

test('texto do e-mail: negrito, itálico, sublinhado e cor (botões funcionam no toque) e saem no e-mail enviado', async ({ page }, info) => {
  await assinaturas();
  const assunto = `Formatação ${info.project.name} ${Date.now()}`;
  await entrar(page, 'p3', SENHA_TESTE);
  await page.getByRole('link', { name: '+ Nova demanda' }).click();
  await page.getByLabel('Demanda (resumo)').fill(assunto);
  await page.getByLabel('Responsável').selectOption('Sd Priscila');
  await page.getByRole('group', { name: 'E-mail', exact: true }).getByRole('button', { name: /Novo e-mail/ }).click();
  const compor = page.getByRole('group', { name: 'Novo e-mail' });
  await compor.getByLabel(/^Para/).fill('destino@policiamilitar.sp.gov.br');
  await compor.getByLabel(/^Ao/).fill('Ao Sr. Cmt');
  const texto = compor.getByRole('textbox', { name: /^Texto/ });

  // Primeiro parágrafo: tudo em negrito + vermelho; depois uma linha em branco e um segundo parágrafo em itálico e sublinhado.
  await texto.fill('Atenção ao prazo & à <regra>');
  await texto.press('ControlOrMeta+A');
  await compor.getByRole('button', { name: 'Negrito' }).click();
  await compor.getByRole('button', { name: 'Cor Vermelho' }).click();
  await expect(compor.getByRole('button', { name: 'Negrito' })).toHaveAttribute('aria-pressed', 'true');
  await texto.press('ControlOrMeta+End');
  await texto.press('Enter');
  await texto.press('Enter');
  await compor.getByRole('button', { name: 'Negrito' }).click(); // desliga o negrito do cursor
  await compor.getByRole('button', { name: 'Cor Preto' }).click();
  await compor.getByRole('button', { name: 'Itálico' }).click();
  await compor.getByRole('button', { name: 'Sublinhado' }).click();
  await texto.pressSequentially('Segundo parágrafo');
  expect(await sobraLateral(page)).toBeLessThanOrEqual(0);

  await compor.getByText(/^Prévia/).click();
  const previa = compor.locator('.previa-email-corpo');
  await expect(previa.locator('b').first()).toContainText('Atenção ao prazo & à <regra>');
  await expect(previa.locator('span[style*="color:#c0392b"]').first()).toContainText('Atenção');
  await expect(previa.locator('i u, u i').first()).toContainText('Segundo parágrafo');
  await expect(previa.locator('script')).toHaveCount(0);

  await expect(compor.getByRole('img', { name: 'Assinatura de quem transmitiu' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Salvar e enviar e-mail' }).click();
  await expect(page.getByRole('status')).toContainText('E-mail na fila');
  const [email] = await emailsDa(await numeroGerado(page));
  expect(email.html).toMatch(/<b><span style="color:#c0392b">Atenção ao prazo &amp; à &lt;regra&gt;<\/span><\/b><\/p>/);
  expect(email.html).toMatch(/<i><u>Segundo parágrafo<\/u><\/i><\/p>/);
  expect(email.html).not.toContain('<regra>');
});
