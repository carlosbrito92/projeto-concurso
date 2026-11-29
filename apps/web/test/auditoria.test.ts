import assert from "node:assert/strict";
import { test } from "node:test";
import { POLITICA_PADRAO } from "@concurso/engine";
import { CONCURSO_DEMO, criarRepoDemo } from "../src/lib/repo/demo.ts";
import { avisosDeVersao, CODIGO_CORRIGIDA, CODIGO_CORRIGIDA_DEPOIS } from "../src/lib/selo.ts";
import { corrigirQuestao, criarSimulado, iniciarAnalise, registrarResposta, reportarQuestao, resolverReporte } from "../src/lib/servico.ts";
import { ErroDeNegocio } from "../src/lib/tipos.ts";
import type { CorrecaoEntrada, Repositorio } from "../src/lib/tipos.ts";

let n = 0;
const ctx = () => ({ agora: () => new Date(Date.UTC(2026, 0, 1, 12, 0, n++)), novoId: () => `sim-a-${n++}`, aleatorio: () => String(n++) });
const simuladoDe = (repo: Repositorio, usuario: string) => criarSimulado(repo, usuario, { concursoSlug: CONCURSO_DEMO, n: 10 }, POLITICA_PADRAO, ctx());

/** Reporta a posição 1 e devolve o reporte aberto com a questão. */
async function reporteAberto(repo: Repositorio, usuario: string, letra = "") {
  const sim = await simuladoDe(repo, usuario);
  assert.equal(await reportarQuestao(repo, usuario, sim, 1, "gabarito", "o gabarito está trocado", letra), "ok");
  const [r] = await repo.listarReportes("abertos");
  assert.ok(r?.questao?.conteudo);
  return { sim, r };
}

const conteudoNovo = (c: NonNullable<NonNullable<Awaited<ReturnType<Repositorio["listarReportes"]>>[number]["questao"]>["conteudo"]>, mudar: Partial<CorrecaoEntrada> = {}): CorrecaoEntrada => ({
  enunciado: c.enunciado, textoApoio: c.textoApoio, alternativas: [...c.alternativas], correta: c.correta, anulada: c.anulada, comentario: c.comentario, ...mudar,
});

test("selo: corrigida até a versão vista, corrigida depois, ou nenhum", () => {
  assert.deepEqual(avisosDeVersao(1, []), []);
  assert.deepEqual(avisosDeVersao(2, [2]).map((a) => a.codigo), [CODIGO_CORRIGIDA]);
  assert.deepEqual(avisosDeVersao(1, [2]).map((a) => a.codigo), [CODIGO_CORRIGIDA_DEPOIS]);
  assert.deepEqual(avisosDeVersao(2, [2, 3]).map((a) => a.codigo), [CODIGO_CORRIGIDA, CODIGO_CORRIGIDA_DEPOIS]);
  assert.deepEqual(avisosDeVersao(null, [2]).map((a) => a.codigo), [CODIGO_CORRIGIDA_DEPOIS], "simulado anterior ao versionamento");
});

test("reporte guarda a versão vista, a letra da tela convertida para a original e a alternativa marcada", async () => {
  const repo = criarRepoDemo();
  const sim = await simuladoDe(repo, "u1");
  const comp = await repo.carregarSimuladoCompleto("u1", sim);
  const ordem = comp?.simulado.itens[0]?.ordem as number[];
  assert.equal(await registrarResposta(repo, "u1", sim, { posicao: 1, letra: "A" }), "ok");
  assert.equal(await reportarQuestao(repo, "u1", sim, 1, "gabarito", "", "C"), "ok");
  const [r] = await repo.listarReportes("abertos");
  assert.equal(r?.versaoVista, 1);
  assert.deepEqual(r?.reportada, { letra: "C", indiceOriginal: ordem[2] });
  assert.equal(r?.marcadaIndice, ordem[0]);
  assert.equal(r?.status, "aberto");
  await assert.rejects(reportarQuestao(repo, "u1", sim, 2, "gabarito", "", "Z"), ErroDeNegocio);
});

test("ciclo: em análise, correção com versão nova, resposta ao aluno, selo e registro", async () => {
  const repo = criarRepoDemo();
  const { sim, r } = await reporteAberto(repo, "u1", "B");
  const c = r.questao?.conteudo;
  assert.ok(c);
  assert.equal(await iniciarAnalise(repo, "admin_1", r.id), 1);
  assert.equal(await iniciarAnalise(repo, "admin_1", r.id), 0, "só sai de aberto uma vez");
  assert.equal((await repo.listarReportes("abertos"))[0]?.status, "em_analise");

  // nada mudou: recusado, sem fechar o reporte
  await assert.rejects(corrigirQuestao(repo, "admin_1", r.id, conteudoNovo(c), "Corrigimos."), /Nada mudou/);
  await assert.rejects(corrigirQuestao(repo, "admin_1", r.id, conteudoNovo(c, { enunciado: c.enunciado + " (rev.)" }), "  "), /resposta ao aluno/i);
  await assert.rejects(corrigirQuestao(repo, "admin_1", r.id, conteudoNovo(c, { alternativas: c.alternativas.slice(1) }), "Corrigimos."), ErroDeNegocio);

  const novaCorreta = ((c.correta ?? 0) + 1) % c.alternativas.length;
  const v = await corrigirQuestao(repo, "admin_1", r.id, conteudoNovo(c, { correta: novaCorreta, comentario: "Gabarito revisado." }), "Você tinha razão: o gabarito foi corrigido.", "Banca publicou retificação.");
  assert.equal(v, 2);
  assert.equal(await corrigirQuestao(repo, "admin_1", r.id, conteudoNovo(c, { enunciado: "x" }), "De novo."), 0, "reporte já fechado");

  const [fechado] = await repo.listarReportes("resolvidos");
  assert.equal(fechado?.status, "procedente");
  assert.equal(fechado?.resolucao, "questao_corrigida");
  assert.equal(fechado?.versaoCorrigida, 2);
  assert.equal(fechado?.justificativa, "Banca publicou retificação.");

  // quem reportou vê status e resposta, nunca a nota interna
  const meus = await repo.meusReportes("u1");
  assert.equal(meus[0]?.status, "procedente");
  assert.equal(meus[0]?.respostaAluno, "Você tinha razão: o gabarito foi corrigido.");
  assert.ok(!JSON.stringify(meus).includes("retificação"));
  assert.deepEqual(await repo.meusReportes("u2"), []);

  // simulado antigo: aviso "corrigida depois" e a versão atual no resultado; o snapshot não muda
  const antigo = await repo.obterSimuladoParaProva("u1", sim);
  assert.ok(antigo?.itens[0]?.avisos.some((a) => a.codigo === CODIGO_CORRIGIDA_DEPOIS));
  const depois = await repo.correcoesPosteriores("u1", sim);
  assert.equal(depois.length, 1);
  assert.equal(depois[0]?.posicao, 1);
  assert.equal(depois[0]?.versaoVista, 1);
  assert.equal(depois[0]?.versaoAtual, 2);
  assert.deepEqual(await repo.correcoesPosteriores("u2", sim), [], "simulado alheio");
  const snap = await repo.carregarSimuladoCompleto("u1", sim);
  assert.equal(snap?.simulado.itens[0]?.snapshot.correta, c.correta);

  // simulado novo com a questão: selo "corrigida e revisada"
  let achou = false;
  for (let i = 0; i < 30 && !achou; i++) {
    const novo = await simuladoDe(repo, `n${i}`);
    const p = await repo.obterSimuladoParaProva(`n${i}`, novo);
    const it = p?.itens.find((x) => x.questaoId === r.questaoId);
    if (it) {
      achou = true;
      assert.ok(it.avisos.some((a) => a.codigo === CODIGO_CORRIGIDA));
      assert.ok(!it.avisos.some((a) => a.codigo === CODIGO_CORRIGIDA_DEPOIS));
      const full = await repo.carregarSimuladoCompleto(`n${i}`, novo);
      assert.equal(full?.simulado.itens.find((x) => x.questaoId === r.questaoId)?.snapshot.correta, novaCorreta);
    }
  }
  assert.ok(achou, "a questão corrigida deveria cair em algum simulado novo");

  const reg = await repo.listarRegistro(10);
  assert.equal(reg[0]?.tipo, "correcao");
  assert.ok(!reg[0]?.resumo?.includes(c.enunciado.slice(0, 20)), "o registro não cola o enunciado");

  // auditoria: concurso, questão, versão, alternativa, decisão, mudança e histórico
  const doc = await repo.auditoriaReporte(r.id);
  assert.ok(doc);
  assert.equal(doc.reporteId, r.id);
  assert.equal((doc.questao as { versaoVista: number }).versaoVista, 1);
  assert.equal((doc.alternativaReportada as { letraExibida: string }).letraExibida, "B");
  assert.equal((doc.decisao as { acao: string }).acao, "questao_corrigida");
  const mud = (doc.correcao as { mudancas: Array<{ campo: string }> }).mudancas.map((m) => m.campo);
  assert.deepEqual(mud.sort(), ["comentario", "gabarito"]);
  assert.deepEqual((doc.eventos as Array<{ tipo: string }>).map((e) => e.tipo), ["aberto", "em_analise", "procedente", "questao_corrigida"]);
  assert.equal(await repo.auditoriaReporte(9999), null);
});

test("anular fecha como questao_anulada; manter usa a resposta padrão quando não há texto", async () => {
  const repo = criarRepoDemo();
  const { r } = await reporteAberto(repo, "u1");
  const c = r.questao?.conteudo;
  assert.ok(c);
  assert.equal(await corrigirQuestao(repo, "admin_1", r.id, conteudoNovo(c, { anulada: true }), "A questão foi anulada."), 2);
  assert.equal((await repo.listarReportes("resolvidos"))[0]?.resolucao, "questao_anulada");

  const sim2 = await simuladoDe(repo, "u3");
  await reportarQuestao(repo, "u3", sim2, 2, "enunciado", "");
  const [aberto] = await repo.listarReportes("abertos");
  assert.ok(aberto);
  await assert.rejects(resolverReporte(repo, "admin_1", aberto.id, "justificado", "Conferido.", "ok"), /Resposta ao aluno/);
  assert.equal(await resolverReporte(repo, "admin_1", aberto.id, "justificado", "Conferido."), 1);
  const meus = await repo.meusReportes("u3");
  assert.equal(meus[0]?.status, "improcedente");
  assert.equal(meus[0]?.respostaAluno, "Analisamos seu reporte e a questão foi mantida.");
});
