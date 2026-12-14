import { expect, type Locator, type Page } from '@playwright/test';

/** Conta antiga da unidade: a tela não tem mais essa entrada; no emulador o portal expõe um atalho só para os testes. */
export async function entrar(page: Page, unidade: string, senha: string, opcoes: { naTelaInicial?: boolean } = {}) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Entrar', exact: true }).waitFor();
  await page.evaluate(
    ([id, s]) => (window as unknown as { __entrarConta: (i: string, s: string) => Promise<unknown> }).__entrarConta(id, s),
    [unidade, senha],
  );
  if (unidade === 'p3' && !opcoes.naTelaInicial) await irParaNumeradorP3(page);
}

/**
 * A P/3 abre no Painel → Prazos; os testes que trabalham no Numerador seguem para lá.
 * (Com `{ naTelaInicial: true }` o teste fica na tela de abertura.)
 */
export async function irParaNumeradorP3(page: Page) {
  await page.locator('#menu-p3').waitFor({ state: 'attached' });
  await page.getByRole('heading', { name: 'Painel de prazos' }).waitFor();
  await page.evaluate(() => (window.location.hash = '#/demandas'));
  await page.getByRole('heading', { name: 'Numerador', level: 2 }).waitFor();
}

/** Login individual por RE. */
export async function entrarRE(page: Page, re: string, senha: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Entrar', exact: true }).waitFor();
  await page.getByLabel('RE').fill(re);
  await page.getByLabel(/^Senha\s*\*?$/).fill(senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

/** Quantos pixels a página passa da largura da tela (0 = sem rolagem para o lado). */
export function sobraLateral(page: Page): Promise<number> {
  // Compara com a tela do aparelho: no celular, o innerWidth cresce junto com a página que vaza (a conta dava 0).
  const tela = page.viewportSize()!.width;
  return page.evaluate((t) => document.documentElement.scrollWidth - t, tela);
}

/** Sai e espera a tela de login voltar (sem isso, o próximo login pode pegar a sessão antiga). */
export async function sair(page: Page) {
  await page.getByRole('button', { name: 'Sair' }).click();
  await page.getByRole('button', { name: 'Entrar', exact: true }).waitFor();
}

/** Vai para uma seção da P/3 pelo menu (no celular abre o ☰ antes). */
export async function irPara(page: Page, secao: string | RegExp) {
  // Espera a tela da P/3 aparecer depois do login (fechada no celular, a gaveta fica fora da árvore de acessibilidade).
  await page.locator('#menu-p3').waitFor({ state: 'attached' });
  const botao = page.getByRole('button', { name: 'Abrir menu' });
  const link = page
    .getByRole('navigation', { name: 'Seções da P/3' })
    .getByRole('link', typeof secao === 'string' ? { name: secao, exact: true } : { name: secao });
  await abrirEClicar(botao, link);
}

/**
 * No celular, abre o ☰ e toca no item. Logo depois do login a gaveta às vezes não abre no primeiro toque
 * (a tela ainda está terminando de desenhar): tenta de novo em vez de esperar até estourar o tempo do teste.
 */
async function abrirEClicar(botao: Locator, link: Locator) {
  await expect(async () => {
    if (!(await link.isVisible()) && (await botao.isVisible())) await botao.click();
    await link.click({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
}

/** Vai para uma aba da Cia/Força Tática pelo menu (no celular abre o ☰ antes). */
export async function irParaAbaCia(
  page: Page,
  aba: 'Painel de Demandas' | 'Documentos Mensais' | 'Aperfeiçoamento' | 'RAC' | 'Agenda' | 'Numerador' | 'CGP' | 'Sala de Operações' | 'Planilhas Compartilhadas',
) {
  await page.locator('#menu-unidade').waitFor({ state: 'attached' });
  const botao = page.getByRole('button', { name: 'Abrir menu' });
  await abrirEClicar(botao, page.getByRole('navigation', { name: 'Seções da Cia' }).getByRole('link', { name: new RegExp(`^${aba}`) }));
}

/** Nova demanda / edição: abre a caixa de destinos (se estiver fechada) e marca o destino. */
export async function marcarDestino(page: Page, nome: string) {
  const caixa = page.getByRole('button', { name: /^Escolher destinos/ });
  if ((await caixa.getAttribute('aria-expanded')) !== 'true') await caixa.click();
  await page.getByLabel(nome, { exact: true }).check();
}
