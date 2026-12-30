import assert from "node:assert/strict";
import { test } from "node:test";
import { letraCorreta, POLITICA_PADRAO, trilhaDaQuestao } from "@concurso/engine";
import { criarRepoDemo, CONCURSO_DEMO } from "../src/lib/repo/demo.ts";
import { criarSimulado, estudoDoAluno, finalizarSimulado, registrarResposta, simuladoParaProva } from "../src/lib/servico.ts";
import { ErroDeNegocio } from "../src/lib/tipos.ts";
import type { Repositorio } from "../src/lib/tipos.ts";

let n = 0;
const ctx = () => ({ agora: () => new Date(Date.UTC(2026, 0, 1, 12, 0, n++)), novoId: () => `sim-${n++}`, aleatorio: () => String(n++) });
const pedido = (extra = {}) => ({ concursoSlug: CONCURSO_DEMO, n: 10, ...extra });

async function fazer(repo: Repositorio, usuario: string, extra: object, acerta: (pos: number) => boolean) {
  const id = await criarSimulado(repo, usuario, pedido(extra), POLITICA_PADRAO, ctx());
  const comp = await repo.carregarSimuladoCompleto(usuario, id);
  assert.ok(comp);
  for (const [i, item] of comp.simulado.itens.entries()) {
    const certa = letraCorreta(item);
    assert.equal(await registrarResposta(repo, usuario, id, { posicao: i + 1, letra: acerta(i + 1) ? certa : certa === "A" ? "B" : "A", tempoMs: 20000 }), "ok");
  }
  await finalizarSimulado(repo, usuario, id);
  return { id, comp };
}

test("estudoDoAluno: sem simulado finalizado não há estudo", async () => {
  assert.equal(await estudoDoAluno(criarRepoDemo(), "u1", CONCURSO_DEMO, POLITICA_PADRAO), null);
});

test("estudoDoAluno: relatório, progresso e erros a rever vêm da mesma leitura", async () => {
  const repo = criarRepoDemo();
  await fazer(repo, "u1", { n: 20 }, () => false);
  await fazer(repo, "u1", { n: 20 }, () => true);
  const e = await estudoDoAluno(repo, "u1", CONCURSO_DEMO, POLITICA_PADRAO);
  assert.ok(e);
  assert.equal(e.relatorio.resumo.total, 40);
  assert.equal(e.progresso.simulados, 2);
  assert.equal(e.progresso.geral?.tendencia, "melhorou");
  assert.deepEqual(e.progresso.janela, { anteriores: 1, recentes: 1 });
  // o segundo simulado trouxe questões novas e acertou tudo; as do primeiro seguem para rever
  assert.equal(e.rever.total, 20);
  assert.equal(e.rever.porDisciplina.reduce((s, d) => s + d.n, 0), 20);
});

test("refazer erros: monta o simulado só com as questões erradas e grava como revisão", async () => {
  const repo = criarRepoDemo();
  const { comp } = await fazer(repo, "u1", { n: 10 }, (pos) => pos <= 6); // erra as posições 7 a 10
  const erradas = new Set(comp.simulado.itens.slice(6).map((i) => i.questaoId));
  const id = await criarSimulado(repo, "u1", pedido({ refazerErros: true }), POLITICA_PADRAO, ctx());
  const s = await simuladoParaProva(repo, "u1", id);
  assert.equal(s?.itens.length, 4);
  assert.deepEqual(new Set(s?.itens.map((i) => i.questaoId)), erradas);
  const resumo = (await repo.listarSimulados("u1")).find((x) => x.id === id);
  assert.equal(resumo?.modo, "revisao");
});

test("refazer erros: acertar a questão depois a tira da lista; sem erros a mensagem orienta", async () => {
  const repo = criarRepoDemo();
  await fazer(repo, "u1", { n: 5 }, (pos) => pos <= 3); // erra 2
  const refaz = await fazer(repo, "u1", { refazerErros: true, n: 5 }, () => true); // acerta o que errou
  assert.equal(refaz.comp.simulado.itens.length, 2);
  const e = await estudoDoAluno(repo, "u1", CONCURSO_DEMO, POLITICA_PADRAO);
  assert.equal(e?.rever.total, 0);
  await assert.rejects(criarSimulado(repo, "u1", pedido({ refazerErros: true }), POLITICA_PADRAO, ctx()), (x: unknown) => x instanceof ErroDeNegocio && /não tem erros para refazer/.test(x.message));
  // outro aluno, sem histórico, também recebe a orientação (e não vê o histórico alheio)
  await assert.rejects(criarSimulado(repo, "u2", pedido({ refazerErros: true }), POLITICA_PADRAO, ctx()), /não tem erros para refazer/);
});

test("treinar assunto: só questões do item pedido", async () => {
  const repo = criarRepoDemo();
  const base = await simuladoParaProva(repo, "u1", await criarSimulado(repo, "u1", pedido({ n: 20 }), POLITICA_PADRAO, ctx()));
  const comp0 = await repo.carregarSimuladoCompleto("u1", base!.id);
  const alvo = trilhaDaQuestao(comp0!.simulado.itens[0]!.snapshot).at(-1)!;
  const id = await criarSimulado(repo, "u1", pedido({ n: 5, treino: { escopo: "assunto", id: alvo } }), POLITICA_PADRAO, ctx());
  const comp = await repo.carregarSimuladoCompleto("u1", id);
  assert.ok(comp && comp.simulado.itens.length > 0);
  assert.ok(comp.simulado.itens.every((i) => trilhaDaQuestao(i.snapshot).includes(alvo)));
  assert.equal((await repo.listarSimulados("u1")).find((x) => x.id === id)?.modo, "disciplina");
});

test("treinar disciplina: só a disciplina pedida; ids inexistentes e pedido duplo são recusados", async () => {
  const repo = criarRepoDemo();
  const id = await criarSimulado(repo, "u1", pedido({ n: 5, treino: { escopo: "disciplina", id: "D07" } }), POLITICA_PADRAO, ctx());
  const s = await simuladoParaProva(repo, "u1", id);
  assert.ok(s?.itens.length && s.itens.every((i) => i.disciplina === "Noções de Direito Penal"));
  await assert.rejects(criarSimulado(repo, "u1", pedido({ treino: { escopo: "assunto", id: "D99:9" } }), POLITICA_PADRAO, ctx()), /não existe neste concurso/);
  await assert.rejects(criarSimulado(repo, "u1", pedido({ treino: { escopo: "disciplina", id: "D99" } }), POLITICA_PADRAO, ctx()), /não existe neste concurso/);
  await assert.rejects(criarSimulado(repo, "u1", pedido({ treino: { escopo: "disciplina", id: "D07" }, refazerErros: true }), POLITICA_PADRAO, ctx()), /não os dois/);
});
