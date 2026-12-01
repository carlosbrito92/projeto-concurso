/**
 * "Meus modelos" (filtros salvos), em modo demonstração, no celular:
 *
 *   DEMO=1 APP_ENV=dev npx next dev -p 3100        # servidor limpo
 *   node e2e/modelos-demo.cjs
 *
 * Confere: salvar com nome; modelo aparece na lista e sobrevive a recarregar; nome repetido recusado; "Ajustar filtros"
 * devolve os filtros ao seletor; "Começar" abre o simulado com a quantidade salva; apagar com confirmação; console limpo.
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
  assert.equal(await secao.getByRole('heading', { name: /Meus modelos/ }).count(), 0, 'sem modelos não há lista');

  const marcarMaterias = async () => {
    await secao.locator('summary', { hasText: 'Português' }).first().click();
    await secao.getByLabel(/^Língua Portuguesa/).check();
    await secao.locator('summary', { hasText: 'Informática' }).first().click();
    await secao.getByLabel(/^Informática/).first().check();
  };
  await marcarMaterias();
  await secao.getByLabel('Quantas questões').selectOption('5');

  // salvar
  const salvar = secao.getByRole('form', { name: 'Salvar como modelo' });
  await salvar.getByLabel(/Nome do modelo/).fill('Português e Informática');
  await salvar.getByRole('button', { name: 'Salvar como modelo' }).click();
  await secao.getByRole('heading', { name: /Meus modelos \(1 de 20\)/ }).waitFor({ timeout: 15000 });
  console.log('modelo salvo e listado:', (await secao.locator('section[aria-labelledby="meus-modelos"] li').first().innerText()).replace(/\s+/g, ' ').slice(0, 120));

  // nome repetido (sem diferenciar caixa)
  await salvar.getByLabel(/Nome do modelo/).fill('português e informática');
  await salvar.getByRole('button', { name: 'Salvar como modelo' }).click();
  await p.getByText(/já tem um modelo com esse nome/).waitFor();
  console.log('nome repetido recusado');

  // sobrevive a recarregar
  await p.reload({ waitUntil: 'networkidle' });
  await secao.getByRole('heading', { name: /Meus modelos \(1 de 20\)/ }).waitFor();

  // ajustar: devolve os filtros ao seletor
  assert.equal(await secao.locator('input[name="materias"]:checked').count(), 0, 'depois de recarregar o seletor está limpo');
  await secao.getByRole('button', { name: /Ajustar os filtros do modelo/ }).click();
  assert.equal(await secao.locator('input[type=checkbox][name="materias"]:checked').count(), 2);
  assert.equal(await secao.getByLabel('Quantas questões').inputValue(), '5');
  console.log('ajustar filtros: 2 matérias e 5 questões de volta no seletor');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true, 'sem rolagem horizontal');

  // começar com um toque
  await secao.locator('section[aria-labelledby="meus-modelos"]').getByRole('button', { name: 'Começar', exact: true }).click();
  await p.waitForURL(/\/simulado\/[^/]+$/, { timeout: 20000 });
  await p.waitForSelector('.enunciado');
  assert.equal(await p.locator('.q-botao').count(), 5);
  console.log('começar: simulado de 5 questões aberto');
  await p.getByRole('button', { name: 'Pausar e sair' }).click();
  await p.waitForURL(/\/painel/);

  // apagar com confirmação
  const lista = p.getByRole('region', { name: /Montar por banca e matérias/ }).locator('section[aria-labelledby="meus-modelos"]');
  await lista.getByRole('button', { name: /Apagar o modelo/ }).click();
  await lista.getByRole('button', { name: /Confirmar: apagar/ }).click();
  await p.getByRole('region', { name: /Montar por banca e matérias/ }).getByRole('heading', { name: /Meus modelos/ }).waitFor({ state: 'detached', timeout: 15000 });
  console.log('modelo apagado: a lista some');

  console.log('erros de console:', erros.length ? erros.join(' | ') : 'nenhum');
  await b.close();
  if (erros.length) process.exit(1);
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
