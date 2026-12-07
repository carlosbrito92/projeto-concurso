/**
 * Indicativo de envio ao criar simulado, decodificação do "Finalizar simulado" e contagens por formato, em modo demonstração:
 *
 *   DEMO=1 APP_ENV=dev npx next dev -p 3100        # servidor limpo
 *   node e2e/envio-finalizar-demo.cjs
 *
 * Confere: com a resposta lenta, o botão "Começar" vira "Montando o simulado..." na hora, fica desabilitado, um segundo clique
 * não gera outro simulado (nos dois formulários); o rótulo "Finalizar simulado" decodifica ao chegar na última questão e não antes;
 * concurso Certo ou Errado mostra onde estão as questões quando o formato escolhido é múltipla escolha; console limpo.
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
  let posts = 0;
  p.on('request', r => { if (r.method() === 'POST' && r.url().includes('/painel')) posts++; });
  // resposta lenta da ação do servidor (1,5 s), para dar tempo de ver o indicativo
  await p.route('**/painel**', async (route) => { if (route.request().method() === 'POST') await new Promise(r => setTimeout(r, 1500)); await route.continue(); });

  await p.goto('http://localhost:3100/painel', { waitUntil: 'networkidle' });

  // --- contagens por formato (CRC é Certo ou Errado; o padrão é múltipla escolha)
  const secao = p.getByRole('region', { name: /Montar por banca e matérias/ });
  await secao.locator('summary', { hasText: /Concursos \(/ }).click();
  const linhaCrc = await secao.getByLabel(/Conselho Regional de Contabilidade do Estado de São Paulo/).evaluate((el) => el.closest('.marcador').innerText);
  console.log('concurso CRC-SP no formato múltipla:', linhaCrc.replace(/\s+/g, ' ').slice(-70));
  assert.match(linhaCrc, /\(0 · \d+ em certo ou errado\)/);
  const banca = await secao.getByLabel(/^Quadrix/).evaluate((el) => el.closest('.marcador').innerText);
  assert.match(banca, /\(0 · \d+ em certo ou errado\)/);
  await secao.getByLabel('Formato').selectOption('certo_errado');
  const linhaCrc2 = await secao.getByLabel(/Conselho Regional de Contabilidade do Estado de São Paulo/).evaluate((el) => el.closest('.marcador').innerText);
  assert.match(linhaCrc2, /\(\d+\)/);
  assert.doesNotMatch(linhaCrc2, /\(0/);
  await secao.getByLabel('Formato').selectOption('multipla');

  // --- envio lento: formulário do concurso
  await p.selectOption('#n', '5');
  const botao = p.getByRole('button', { name: 'Começar simulado', exact: true });
  await botao.click();
  await p.waitForTimeout(300);
  const txt = await p.getByRole('button', { name: /Montando o simulado/ }).first().innerText();
  console.log('300 ms após o clique:', JSON.stringify(txt.trim()), '| desabilitado:', await p.getByRole('button', { name: /Montando o simulado/ }).first().isDisabled());
  assert.equal(await p.getByRole('button', { name: /Montando o simulado/ }).first().isDisabled(), true);
  await p.getByText('Montando o simulado, aguarde...').first().waitFor();
  await p.getByRole('button', { name: /Montando o simulado/ }).first().click({ force: true, timeout: 1000 }).catch(() => {}); // segundo clique: não deve enviar de novo
  await p.waitForURL(/\/simulado\/[^/]+$/, { timeout: 20000 });
  await p.waitForSelector('.enunciado');
  assert.equal(posts, 1, `um único envio (houve ${posts})`);

  // --- decodificação do Finalizar: não na 1ª questão, sim na última
  const rotuloFim = () => p.locator('aside button.btn-primario [aria-hidden="true"]').first();
  assert.equal(await rotuloFim().count(), 0, 'na 1ª questão o rótulo é texto simples');
  for (let i = 0; i < 4; i++) await p.getByRole('button', { name: 'Próxima' }).click();
  await rotuloFim().waitFor();
  const amostras = [];
  for (let i = 0; i < 12; i++) { amostras.push(await rotuloFim().innerText()); await p.waitForTimeout(40); }
  console.log('Finalizar, amostras:', amostras.slice(0, 5).map((a) => JSON.stringify(a)).join(' '), '…', JSON.stringify(amostras[amostras.length - 1]));
  assert.ok(amostras.some((a) => a !== 'Finalizar simulado'), 'houve quadros decodificando');
  await p.waitForTimeout(800);
  assert.equal(await rotuloFim().innerText(), 'Finalizar simulado');
  assert.equal(await p.getByRole('button', { name: 'Finalizar simulado' }).count(), 1, 'nome acessível correto');

  // --- volta ao painel: só um simulado em andamento (o segundo clique não criou outro)
  await p.getByRole('button', { name: 'Pausar e sair' }).click();
  await p.waitForURL(/\/painel/);
  const regiao = p.getByRole('region', { name: 'Continuar de onde parou' });
  await regiao.waitFor();
  const cartoes = await regiao.getByRole('link', { name: 'Continuar' }).count();
  assert.equal(cartoes, 1, 'um simulado em andamento');

  // --- envio lento: formulário por matérias
  const secao2 = p.getByRole('region', { name: /Montar por banca e matérias/ });
  await secao2.locator('summary', { hasText: 'Português' }).first().click();
  await secao2.getByLabel(/^Língua Portuguesa/).check();
  await secao2.getByRole('button', { name: 'Começar este simulado' }).click();
  await p.waitForTimeout(300);
  assert.equal(await p.getByRole('button', { name: /Montando o simulado/ }).first().isDisabled(), true);
  await p.waitForURL(/\/simulado\/[^/]+$/, { timeout: 20000 });
  assert.equal(posts, 2, `dois envios no total (houve ${posts})`);

  console.log('erros de console:', erros.length ? erros.join(' | ') : 'nenhum');
  await b.close();
  if (erros.length) process.exit(1);
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
