/**
 * Seletor por banca e matérias (várias), em modo demonstração, no celular:
 *
 *   DEMO=1 APP_ENV=dev npx next dev -p 3100
 *   node e2e/filtros-demo.cjs
 *
 * Confere: contagens por matéria que mudam com a banca; grupo por disciplina que marca todas; aviso quando o formato está vazio
 * (e botão desabilitado); simulado com duas matérias só com questões delas; sem rolagem horizontal; console limpo.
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

  const secao = p.getByRole('region', { name: /Montar por banca e matérias/ });
  await secao.waitFor();
  const abrir = async (nome) => { const d = secao.locator('details', { has: p.locator('summary', { hasText: nome }) }).first(); if (!(await d.getAttribute('open')) === false) {} await d.locator('summary').first().click(); return d; };
  const contagem = async (rotulo) => {
    const t = await secao.getByLabel(rotulo, { exact: false }).first().evaluate((el) => el.closest('.marcador').innerText);
    return Number((t.match(/\((\d+)\s+quest/) || [])[1]);
  };

  // Português: contagem total x só FGV
  await abrir('Português');
  const todas = await contagem('Língua Portuguesa');
  console.log('Língua Portuguesa, todas as bancas:', todas);
  assert.ok(todas > 0);
  await secao.getByLabel(/^FGV/).check();
  const soFgv = await contagem('Língua Portuguesa');
  console.log('Língua Portuguesa, só FGV:', soFgv);
  assert.ok(soFgv > 0 && soFgv < todas, 'filtrar por banca reduz a contagem');
  await secao.getByLabel(/^FGV/).uncheck();

  // Grupo Direito: "Todas de Direito" marca as matérias do grupo
  await abrir('Direito');
  await secao.getByLabel('Todas de Direito').check();
  const marcadasDireito = await secao.locator('input[name="materias"]:checked').count();
  console.log('matérias marcadas após "Todas de Direito":', marcadasDireito);
  assert.ok(marcadasDireito >= 3);

  // Direito em Certo/Errado: não há (demo): aviso e botão desabilitado
  await secao.getByLabel('Formato').selectOption('certo_errado');
  const status = await secao.locator('[role=status]').filter({ hasText: /\S/ }).innerText();
  console.log('status:', status.replace(/\s+/g, ' ').slice(0, 120));
  assert.match(status, /Nenhuma questão/);
  assert.equal(await secao.getByRole('button', { name: 'Começar este simulado' }).getAttribute('aria-disabled'), 'true');
  await secao.getByLabel('Formato').selectOption('multipla');
  await secao.getByLabel('Todas de Direito').uncheck();
  assert.equal(await secao.locator('input[name="materias"]:checked').count(), 0);

  // Duas matérias (Português + Informática), 10 questões
  await secao.getByLabel(/^Língua Portuguesa/).check();
  await abrir('Informática');
  await secao.getByLabel(/^Informática/).first().check();
  const st2 = await secao.locator('[role=status]').filter({ hasText: /\S/ }).innerText();
  console.log('status 2 matérias:', st2.replace(/\s+/g, ' ').slice(0, 100));
  assert.match(st2, /questões disponíveis em 2 matérias/);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true, 'sem rolagem horizontal');
  await secao.getByLabel('Quantas questões').selectOption('10');
  await secao.getByRole('button', { name: 'Começar este simulado' }).click();
  await p.waitForURL(/\/simulado\/[^/]+$/, { timeout: 20000 });
  await p.waitForSelector('.enunciado');
  const total = await p.locator('.q-botao').count();
  const discs = new Set();
  for (let i = 0; i < total; i++) {
    discs.add((await p.locator('article small.suave').first().innerText()).trim());
    if (i < total - 1) await p.getByRole('button', { name: 'Próxima' }).click();
  }
  console.log('questões:', total, '| matérias vistas:', [...discs].join(' + '));
  assert.equal(total, 10);
  for (const d of discs) assert.ok(['Língua Portuguesa', 'Informática'].includes(d), d);

  // volta ao painel: o simulado aparece com as duas matérias
  await p.getByRole('button', { name: 'Pausar e sair' }).click();
  await p.waitForURL(/\/painel/);
  const cartao = await p.getByRole('region', { name: 'Continuar de onde parou' }).innerText();
  console.log('cartão:', cartao.replace(/\s+/g, ' ').slice(0, 110));
  assert.match(cartao, /Matérias: Língua Portuguesa, Informática/);

  console.log('erros de console:', erros.length ? erros.join(' | ') : 'nenhum');
  await b.close();
  if (erros.length) process.exit(1);
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
