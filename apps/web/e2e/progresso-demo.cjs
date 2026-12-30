/**
 * Progresso, "Meus erros" e treino com um toque, em modo demonstração:
 *
 *   DEMO=1 APP_ENV=dev npx next dev -p 3100        # servidor limpo (a memória do demo é por processo)
 *   node e2e/progresso-demo.cjs [pasta-de-capturas] [pasta-com-node_modules/axe-core]
 *
 * Faz dois simulados (a 1ª alternativa em todas as questões) e confere: seção "Meu progresso" com a série e a frase de
 * comparação, "Meus erros" com a contagem, "Refazer meus erros" criando um simulado só com elas, "Treinar este ponto"
 * (foco do painel e do resultado), celular sem rolagem horizontal, axe sem violações e erros de console.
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
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') erros.push(m.text().slice(0, 160)); });
  p.on('pageerror', e => erros.push('pageerror: ' + e.message.slice(0, 160)));

  async function simuladoCompleto(umaDisciplina = false) {
    await p.goto(`${BASE}/painel`, { waitUntil: 'networkidle' });
    await p.selectOption('#n', '10');
    if (umaDisciplina) await p.selectOption('#materia, #disciplina', { index: 1 }); // uma disciplina só: junta questões suficientes para indicar o foco
    await p.getByRole('button', { name: 'Começar simulado', exact: true }).click();
    await p.waitForURL(/\/simulado\/[^/]+$/);
    await p.waitForSelector('.enunciado');
    const total = await p.locator('.q-botao').count();
    for (let i = 0; i < total; i++) {
      await p.keyboard.press('a');
      if (i < total - 1) await p.keyboard.press('ArrowRight');
    }
    await p.waitForFunction((t) => document.querySelectorAll('.q-botao[data-respondida="true"]').length === t, total);
    await p.getByRole('button', { name: 'Finalizar simulado' }).click();
    await p.getByRole('button', { name: 'Confirmar e ver resultado' }).click();
    await p.waitForURL(/resultado$/, { timeout: 20000 });
    await p.waitForSelector('#rel-resumo');
    return Number((await p.getByRole('heading', { name: /Caderno de erros/ }).innerText()).match(/Caderno de erros \((\d+)\)/)[1]);
  }

  // 1º simulado: ainda não há comparação
  const erros1 = await simuladoCompleto();
  await p.goto(`${BASE}/painel`, { waitUntil: 'networkidle' });
  assert.equal(await p.getByRole('heading', { name: 'Meu progresso' }).count(), 1);
  assert.match(await p.getByRole('region', { name: 'Meu progresso' }).innerText(), /Faça mais um simulado para comparar/);
  console.log('após 1 simulado:', (await p.getByRole('region', { name: 'Meu progresso' }).locator('li').first().innerText()));

  // 2º simulado: aparece a comparação
  const erros2 = await simuladoCompleto();
  await p.goto(`${BASE}/painel`, { waitUntil: 'networkidle' });
  const progresso = await p.getByRole('region', { name: 'Meu progresso' }).innerText();
  console.log('progresso:', progresso.replace(/\s+/g, ' ').slice(0, 260));
  assert.match(progresso, /Seus últimos 2 simulados/);
  assert.match(progresso, /Seu acerto (subiu|caiu|ficou estável)/);
  assert.equal(await p.getByRole('region', { name: 'Meu progresso' }).locator('tbody tr').count() >= 2, true);
  await p.screenshot({ path: path.join(saida, 'progresso-1-painel.png'), fullPage: true });

  // meus erros
  const texto = await p.getByRole('region', { name: 'Meus erros' }).innerText();
  const total = Number(texto.match(/(\d+) questões? para rever/)[1]);
  console.log('erros no 1º e 2º simulado:', erros1, erros2, '| para rever:', total);
  assert.ok(total >= Math.max(erros1, erros2) && total <= erros1 + erros2, 'para rever fica entre o maior e a soma dos erros');

  // refazer os erros: simulado só com elas (até 10)
  await p.getByRole('button', { name: /Refazer meus erros/ }).click();
  await p.waitForURL(/\/simulado\/[^/]+$/, { timeout: 20000 });
  await p.waitForSelector('.enunciado');
  assert.equal(await p.locator('.q-botao').count(), Math.min(10, total));
  console.log('simulado de revisão com', await p.locator('.q-botao').count(), 'questões');

  // um simulado de uma disciplina só gera foco (3 ou mais questões na mesma disciplina)
  await simuladoCompleto(true);
  // treinar um ponto fraco a partir do "Onde focar" do painel
  await p.goto(`${BASE}/painel`, { waitUntil: 'networkidle' });
  const treinar = p.getByRole('region', { name: 'Onde focar' }).getByRole('button', { name: /Treinar este ponto/ });
  const focos = await treinar.count();
  console.log('botões "Treinar este ponto" no painel:', focos);
  assert.ok(focos > 0, 'há pontos de foco com botão de treino');
  await treinar.first().click();
  await p.waitForURL(/\/simulado\/[^/]+$/, { timeout: 20000 });
  await p.waitForSelector('.enunciado');
  assert.ok(await p.locator('.q-botao').count() > 0);

  // resultado: "Refazer meus erros" e "Treinar este ponto"
  await p.goto(`${BASE}/painel`, { waitUntil: 'networkidle' });
  await p.getByRole('link', { name: 'Ver resultado' }).first().click();
  await p.waitForSelector('#rel-resumo');
  assert.ok(await p.getByRole('button', { name: /Refazer meus erros/ }).count() > 0);
  assert.ok(await p.getByRole('region', { name: 'Onde focar' }).getByRole('button', { name: /Treinar este ponto/ }).count() > 0);
  await p.screenshot({ path: path.join(saida, 'progresso-2-resultado.png'), fullPage: true });

  // celular (catálogo fechado: ?c=): sem rolagem horizontal
  const slug = await (async () => { await p.goto(`${BASE}/painel`, { waitUntil: 'networkidle' }); return p.locator('input[name="concurso"]').first().getAttribute('value'); })();
  const cel = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const m = await cel.newPage();
  await m.goto(`${BASE}/painel?c=${slug}`, { waitUntil: 'networkidle' });
  assert.equal(await m.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true, 'painel sem rolagem horizontal no celular');
  await m.screenshot({ path: path.join(saida, 'progresso-3-celular.png'), fullPage: true });

  // modo planilha: as seções novas também se encaixam
  await p.goto(`${BASE}/painel?c=${slug}`, { waitUntil: 'networkidle' });
  await p.getByRole('switch', { name: /visual de planilha/ }).click();
  await p.screenshot({ path: path.join(saida, 'progresso-4-planilha.png'), fullPage: true });
  await p.getByRole('switch', { name: /visual de planilha/ }).click();

  if (axePasta) {
    const axe = require(path.join(path.resolve(axePasta), 'node_modules/axe-core'));
    for (const url of [`/painel?c=${slug}`]) {
      await p.goto(BASE + url, { waitUntil: 'networkidle' });
      await p.addScriptTag({ content: axe.source });
      const r = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }));
      console.log(`axe ${url}: ${r.violations.length} violações`, r.violations.map(v => v.id + ' x' + v.nodes.length));
      assert.equal(r.violations.length, 0);
    }
  }

  console.log('erros de console:', erros.length ? erros : 'nenhum');
  assert.equal(erros.length, 0);
  await b.close();
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
