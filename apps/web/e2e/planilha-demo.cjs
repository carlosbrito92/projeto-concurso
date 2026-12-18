/**
 * Modo planilha ("NSFW"), em modo demonstração:
 *
 *   DEMO=1 APP_ENV=dev npx next dev -p 3100
 *   node e2e/planilha-demo.cjs [pasta-de-capturas] [pasta-com-node_modules/axe-core]
 *
 * Confere: botão de troca no topo (desktop), visual aplicado sem flash após recarregar (cookie), abas de navegação no
 * rodapé, título da aba mascarado e restaurado, prova com respostas funcionando, ausência do botão e do visual no celular,
 * volta ao padrão, axe sem violações e erros de console.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const saida = process.argv[2] || '.';
const axePasta = process.argv[3];
const BASE = 'http://localhost:3100';
(async () => {
  const b = await chromium.launch();
  const erros = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') erros.push(m.text().slice(0, 160)); });
  p.on('pageerror', e => erros.push('pageerror: ' + e.message.slice(0, 160)));
  const visual = () => p.evaluate(() => document.documentElement.dataset.visual || 'padrao');
  const tituloOriginal = async () => (await p.title());

  await p.goto(`${BASE}/painel`, { waitUntil: 'networkidle' });
  assert.equal(await visual(), 'padrao');
  const titulo = await tituloOriginal();
  const botao = p.getByRole('switch', { name: /visual de planilha/ });
  assert.equal(await botao.getAttribute('aria-checked'), 'false');
  await p.screenshot({ path: path.join(saida, 'planilha-0-padrao.png') });

  await botao.click();
  assert.equal(await visual(), 'planilha');
  assert.equal(await botao.getAttribute('aria-checked'), 'true');
  assert.equal(await p.title(), 'Pasta1 - Planilha', 'título da aba mascarado');
  assert.equal(await p.locator('.xl-coluna').first().innerText(), 'A');
  assert.ok(await p.locator('.xl-linhas span').count() > 10, 'calha com números de linha');
  const fonte = await p.evaluate(() => getComputedStyle(document.body).fontFamily);
  assert.match(fonte, /Calibri/);
  // abas no rodapé da janela
  const nav = await p.getByRole('navigation', { name: 'Principal' }).boundingBox();
  assert.ok(nav.y + nav.height >= 899 && nav.height <= 30, `abas no rodapé: ${JSON.stringify(nav)}`);
  await p.screenshot({ path: path.join(saida, 'planilha-1-painel.png') });

  // navegação mantém o modo e o título mascarado
  await p.getByRole('link', { name: 'Novidades' }).click();
  await p.waitForURL(/\/novidades/);
  assert.equal(await visual(), 'planilha');
  await p.waitForFunction(() => document.title === 'Pasta1 - Planilha');

  // recarregar: o visual vem do cookie, já no primeiro paint (sem flash)
  await p.goto(`${BASE}/painel`, { waitUntil: 'commit' });
  await p.waitForFunction(() => document.documentElement?.dataset.visual === 'planilha', null, { timeout: 5000 });
  await p.waitForLoadState('networkidle');

  // a prova funciona normalmente no modo planilha
  await p.selectOption('#n', '10');
  await p.getByRole('button', { name: 'Começar simulado', exact: true }).click();
  await p.waitForURL(/\/simulado\/[^/]+$/);
  await p.waitForSelector('.enunciado');
  await p.getByRole('radio').first().check();
  assert.equal(await p.locator('.q-botao[data-respondida="true"]').count(), 1);
  const alt = await p.locator('.alt', { has: p.locator('input:checked') }).first().evaluate(e => getComputedStyle(e).borderColor);
  assert.equal(alt, 'rgb(33, 115, 70)', 'alternativa marcada com borda verde');
  await p.screenshot({ path: path.join(saida, 'planilha-2-prova.png') });

  if (axePasta) {
    const axe = require(path.join(path.resolve(axePasta), 'node_modules/axe-core'));
    for (const url of ['/painel', '/novidades']) {
      await p.goto(BASE + url, { waitUntil: 'networkidle' });
      await p.addScriptTag({ content: axe.source });
      const r = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }));
      console.log(`axe ${url}: ${r.violations.length} violações`, r.violations.map(v => v.id + ' x' + v.nodes.length));
      assert.equal(r.violations.length, 0);
    }
  }

  // voltar ao padrão: restaura o título e remove o atributo
  await p.getByRole('switch', { name: /visual de planilha/ }).click();
  assert.equal(await visual(), 'padrao');
  assert.notEqual(await p.title(), 'Pasta1 - Planilha');
  assert.equal(await p.locator('.xl-linhas').count(), 0);
  await p.reload({ waitUntil: 'networkidle' });
  assert.equal(await visual(), 'padrao', 'cookie apagado');

  // páginas fora do app (landing, termos) também têm grade e números de linha; título da landing sem linhas sobrepostas
  await p.getByRole('switch', { name: /visual de planilha/ }).click();
  for (const url of ['/', '/termos']) {
    await p.goto(BASE + url, { waitUntil: 'networkidle' });
    assert.equal(await visual(), 'planilha');
    assert.ok(await p.locator('.xl-linhas span').count() > 10, `calha de linhas em ${url}`);
  }
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  const h = await p.locator('.hero-titulo').evaluate(e => { const c = getComputedStyle(e); return { fs: parseFloat(c.fontSize), lh: parseFloat(c.lineHeight), ts: c.textShadow }; });
  assert.ok(h.lh >= h.fs * 1.2, `entrelinha do título: ${JSON.stringify(h)}`);
  assert.equal(h.ts, 'none', 'título sem brilho no modo planilha');

  // celular: o botão não aparece e, mesmo com o cookie, o visual não vale
  const cel = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  await cel.addCookies([{ name: 'visual', value: 'planilha', url: BASE }]);
  const m = await cel.newPage();
  await m.goto(`${BASE}/painel`, { waitUntil: 'networkidle' });
  assert.equal(await m.getByRole('switch', { name: /visual de planilha/ }).isVisible(), false);
  assert.equal(await m.locator('.xl-cromado').isVisible(), false);
  assert.notEqual(await m.title(), 'Pasta1 - Planilha');
  const fonteM = await m.evaluate(() => getComputedStyle(document.body).fontFamily);
  assert.doesNotMatch(fonteM, /Calibri/);
  await m.screenshot({ path: path.join(saida, 'planilha-3-celular.png') });

  console.log('erros de console:', erros.length ? erros : 'nenhum');
  assert.equal(erros.length, 0);
  await b.close();
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
