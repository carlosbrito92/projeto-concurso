/**
 * Pausar e continuar, em modo demonstração:
 *
 *   DEMO=1 APP_ENV=dev npx next dev -p 3100        # servidor limpo (a memória do demo é por processo)
 *   node e2e/pausar-demo.cjs
 *
 * Confere: painel sem simulado em andamento não mostra o cartão; "Pausar e sair" salva e volta ao painel;
 * o cartão "Continuar de onde parou" mostra o progresso real; "Continuar" reabre na prova com as respostas; erros de console.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch();
  const erros = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') erros.push(m.text().slice(0, 160)); });
  p.on('pageerror', e => erros.push('pageerror: ' + e.message.slice(0, 160)));

  await p.goto('http://localhost:3100/painel', { waitUntil: 'networkidle' });
  assert.equal(await p.getByRole('heading', { name: 'Continuar de onde parou' }).count(), 0, 'sem simulado pausado não há cartão');

  await p.selectOption('#n', '10');
  await p.getByRole('button', { name: 'Começar simulado', exact: true }).click();
  await p.waitForURL(/\/simulado\/[^/]+$/);
  const urlSimulado = p.url();
  await p.waitForSelector('.enunciado');
  await p.getByRole('radio').first().check();   // questão 1 respondida
  await p.getByRole('button', { name: 'Próxima' }).click();
  await p.getByRole('radio').nth(1).check();    // questão 2 respondida
  console.log('respondidas antes de pausar: 2');

  await p.getByRole('button', { name: 'Pausar e sair' }).click();
  await p.waitForURL(/\/painel/, { timeout: 15000 });
  const cartao = p.getByRole('region', { name: 'Continuar de onde parou' });
  await cartao.waitFor();
  const texto = await cartao.innerText();
  console.log('cartão:', texto.replace(/\s+/g, ' ').slice(0, 160));
  assert.match(texto, /2 de 10 respondidas, faltam 8/);

  await cartao.getByRole('link', { name: 'Continuar' }).click();
  await p.waitForURL(urlSimulado);
  await p.waitForSelector('.enunciado');
  const marcadas = await p.locator('.q-botao[data-respondida="true"]').count();
  console.log('respondidas após continuar:', marcadas);
  assert.equal(marcadas, 2);

  // aba em segundo plano: não deve gerar erro e o simulado segue utilizável
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForTimeout(300);
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.getByRole('button', { name: 'Próxima' }).click();
  console.log('após aba em segundo plano: navegação ok');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true, 'sem rolagem horizontal no celular');

  console.log('erros de console:', erros.length ? erros.join(' | ') : 'nenhum');
  await b.close();
  if (erros.length) process.exit(1);
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
