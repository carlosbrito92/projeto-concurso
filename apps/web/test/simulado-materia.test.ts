import assert from "node:assert/strict";
import { test } from "node:test";
import { letraCorreta, POLITICA_PADRAO } from "@concurso/engine";
import type { Questao } from "@concurso/engine";
import { criarRepoDemo } from "../src/lib/repo/demo.ts";
import { criarSimuladoPorMateria, finalizarSimulado, panorama, registrarResposta, reportarQuestao, simuladoParaProva } from "../src/lib/servico.ts";
import type { PedidoSimuladoMateria } from "../src/lib/servico.ts";
import { comoMateria, editalDaMateria, paraSelecao } from "../src/lib/simulado-materia.ts";
import { ErroDeNegocio } from "../src/lib/tipos.ts";
import type { Repositorio } from "../src/lib/tipos.ts";

let n = 0;
const ctx = () => ({ agora: () => new Date(Date.UTC(2026, 0, 2, 12, 0, n++)), novoId: () => `sim-x-${n++}`, aleatorio: () => String(n++) });
const pedido = (extra: Partial<PedidoSimuladoMateria> = {}): PedidoSimuladoMateria => ({ materias: ["direito-penal"], n: 10, formato: "multipla", ...extra });

/** Concurso de origem de cada questão do simulado (o prefixo do item do edital no snapshot). */
async function origens(repo: Repositorio, usuario: string, id: string): Promise<string[]> {
  const c = await repo.carregarSimuladoCompleto(usuario, id);
  assert.ok(c);
  return c.simulado.itens.map((i) => (i.snapshot.classificacao.editalItemId ?? "").split("/")[0] as string);
}

test("simulado por matéria junta questões de vários concursos, sem concurso no simulado", async () => {
  const repo = criarRepoDemo();
  const id = await criarSimuladoPorMateria(repo, "u1", pedido(), POLITICA_PADRAO, ctx());
  const tela = await simuladoParaProva(repo, "u1", id);
  assert.equal(tela?.itens.length, 10);
  assert.equal(tela?.concursoSlug, null);
  assert.equal(tela?.materiaSlug, "direito-penal");
  assert.ok(!("config" in (tela ?? {})), "o pedido gravado não vai à tela");
  assert.ok(tela?.itens.every((i) => i.disciplina === "Direito Penal"));
  const de = new Set(await origens(repo, "u1", id));
  assert.ok(de.size >= 2, `veio de um concurso só: ${[...de].join(", ")}`);
  for (const s of de) assert.ok(["pc-mg-fgv-2024", "pc-ma-fgv-2012", "pc-am-fgv-2021"].includes(s), s);
  const lista = await repo.listarSimulados("u1");
  assert.equal(lista.find((s) => s.id === id)?.materiaSlug, "direito-penal");
  assert.deepEqual(await repo.listarSimulados("u1", "pc-mg-fgv-2024"), [], "não aparece na lista de um concurso");
});

test("filtros: concursos, banca e ano", async () => {
  const repo = criarRepoDemo();
  const so = await criarSimuladoPorMateria(repo, "u1", pedido({ n: 5, concursos: ["pc-am-fgv-2021"] }), POLITICA_PADRAO, ctx());
  assert.deepEqual([...new Set(await origens(repo, "u1", so))], ["pc-am-fgv-2021"]);

  const recente = await criarSimuladoPorMateria(repo, "u1", pedido({ n: 20, anoMinimo: 2020 }), POLITICA_PADRAO, ctx());
  const c = await repo.carregarSimuladoCompleto("u1", recente);
  assert.ok(c?.simulado.itens.every((i) => (i.snapshot.concurso?.ano ?? 0) >= 2020));
  assert.ok(!(await origens(repo, "u1", recente)).includes("pc-ma-fgv-2012"));

  await assert.rejects(criarSimuladoPorMateria(repo, "u1", pedido({ bancas: ["FUMARC"] }), POLITICA_PADRAO, ctx()), (e: unknown) => e instanceof ErroDeNegocio && /Não há questões de Direito Penal/.test(e.message));
  await assert.rejects(criarSimuladoPorMateria(repo, "u1", pedido({ concursos: ["crc-pr-quadrix-2022"] }), POLITICA_PADRAO, ctx()), /Nenhum dos concursos escolhidos cobra Direito Penal/);
});

test("formato: Certo/Errado usa a regra de nota com desconto; múltipla escolha não mistura com C/E", async () => {
  const repo = criarRepoDemo();
  await assert.rejects(criarSimuladoPorMateria(repo, "u1", pedido({ materias: ["contabilidade-publica"] }), POLITICA_PADRAO, ctx()), /múltipla escolha com esses filtros/);
  const id = await criarSimuladoPorMateria(repo, "u1", pedido({ materias: ["contabilidade-publica"], formato: "certo_errado" }), POLITICA_PADRAO, ctx());
  const tela = await simuladoParaProva(repo, "u1", id);
  assert.equal(tela?.pontuacao.erro, -1);
  assert.ok(tela?.itens.every((i) => i.alternativas.length === 2));
  const de = new Set(await origens(repo, "u1", id));
  assert.deepEqual([...de].sort(), ["crc-pr-quadrix-2022", "crc-sp-quadrix-2025"]);
});

test("finaliza: relatório com uma linha da matéria, assuntos separados por concurso e nota pela regra gravada", async () => {
  const repo = criarRepoDemo();
  const id = await criarSimuladoPorMateria(repo, "u1", pedido({ materias: ["contabilidade-publica"], formato: "certo_errado" }), POLITICA_PADRAO, ctx());
  const comp = await repo.carregarSimuladoCompleto("u1", id);
  assert.ok(comp);
  for (const [i, item] of comp.simulado.itens.entries()) {
    const certa = letraCorreta(item);
    const letra = i < 6 ? certa : certa === "A" ? "B" : "A";
    assert.equal(await registrarResposta(repo, "u1", id, { posicao: i + 1, letra }), "ok");
  }
  const rel = await finalizarSimulado(repo, "u1", id);
  assert.equal(rel.resumo.acertos, 6);
  assert.equal(rel.resumo.erros, 4);
  assert.equal(rel.resumo.pontos, 2, "6 acertos - 4 erros (Quadrix desconta)");
  assert.deepEqual(rel.porDisciplina.map((l) => l.nome), ["Contabilidade Pública"]);
  assert.ok(rel.porAssunto.length > 0);
  assert.ok(rel.porAssunto.every((a) => /^crc-(pr|sp)-quadrix-20\d\d\//.test(a.itemId)), "itens prefixados pelo concurso");
  assert.ok(rel.porAssunto.every((a) => !a.nome.includes("/")), "itens com o texto do edital, não o id");
  // o panorama de um concurso não mistura o simulado por matéria
  assert.equal(await panorama(repo, "u1", "crc-pr-quadrix-2022"), null);
});

test("reporte numa questão do simulado por matéria fica ligado à questão e ao concurso dela", async () => {
  const repo = criarRepoDemo();
  const id = await criarSimuladoPorMateria(repo, "u1", pedido({ n: 5 }), POLITICA_PADRAO, ctx());
  assert.equal(await reportarQuestao(repo, "u1", id, 1, "gabarito", "Acho que o gabarito está errado."), "ok");
  const [r] = await repo.meusReportes("u1");
  const origem = (await origens(repo, "u1", id))[0];
  assert.equal(r?.questao?.concursoSlug, origem);
});

test("matéria inexistente, formato e quantidade inválidos são recusados", async () => {
  const repo = criarRepoDemo();
  await assert.rejects(criarSimuladoPorMateria(repo, "u1", pedido({ materias: ["nao-existe"] }), POLITICA_PADRAO, ctx()), /Matéria não encontrada/);
  await assert.rejects(criarSimuladoPorMateria(repo, "u1", pedido({ n: 7 }), POLITICA_PADRAO, ctx()), ErroDeNegocio);
  await assert.rejects(criarSimuladoPorMateria(repo, "u1", pedido({ formato: "xx" as never }), POLITICA_PADRAO, ctx()), /formato/);
});

test("o repositório segue as regras do banco: modo matéria sem concurso e com matéria; os demais com concurso", async () => {
  const repo = criarRepoDemo();
  const sim = { id: "x", seed: "s", criadoEm: "2026-01-01T00:00:00Z", itens: [] };
  await assert.rejects(repo.criarSimulado("u1", "pc-mg-fgv-2024", sim, { modo: "materia", materiaSlug: "direito-penal", config: {} }));
  await assert.rejects(repo.criarSimulado("u1", null, sim, { modo: "materia", config: {} }));
  await assert.rejects(repo.criarSimulado("u1", null, sim, { modo: "misto", config: {} }));
});

test("paraSelecao, comoMateria e editalDaMateria: ids prefixados pelo concurso, disciplina vira a matéria", () => {
  const q = {
    id: "Q1", tipo: "MultiplaEscolha", enunciado: "e", alternativas: ["a", "b"], correta: 0, anulada: false,
    classificacao: { disciplina: "Noções de Direito Penal", disciplinaIds: ["D07", "D08"], assunto: "Crime", editalItemId: "D07:1.1", editalItemTrilha: ["D07:1", "D07:1.1"] },
    origem: { tipo: "prova_real" }, direitos: { status: "liberada" }, revisao: { status: "revisado" }, status: "ativa",
  } as unknown as Questao;
  const s = paraSelecao(q, "pc-ma-fgv-2012");
  assert.deepEqual(s.classificacao.disciplinaIds, ["pc-ma-fgv-2012"]);
  assert.equal(s.classificacao.editalItemId, "pc-ma-fgv-2012/D07:1.1");
  assert.deepEqual(s.classificacao.editalItemTrilha, ["pc-ma-fgv-2012/D07:1", "pc-ma-fgv-2012/D07:1.1"]);
  const m = comoMateria(s, { slug: "direito-penal", nome: "Direito Penal" });
  assert.equal(m.classificacao.disciplina, "Direito Penal");
  assert.equal(m.classificacao.disciplinaId, "direito-penal");
  assert.equal(m.classificacao.disciplinaIds, undefined);
  assert.equal(q.classificacao.editalItemId, "D07:1.1", "não altera a questão original");

  const edital = {
    concurso: { slug: "pc-ma-fgv-2012", banca: "FGV", ano: 2012, cargo: "c" }, prova: { totalQuestoes: 70 },
    disciplinas: [
      { id: "D07", nome: "Penal", questoes: 10, peso: 1, itens: [{ id: "D07:1", numero: "1", texto: "Crime", pai: null }, { id: "D07:1.1", numero: "1.1", texto: "Dolo", pai: "D07:1" }] },
      { id: "D01", nome: "Português", questoes: 10, peso: 1, itens: [{ id: "D01:1", numero: "1", texto: "Crase", pai: null }] },
    ],
  };
  const e = editalDaMateria({ slug: "direito-penal", nome: "Direito Penal", concursos: { "pc-ma-fgv-2012": ["D07"] } }, [edital], 10);
  assert.equal(e.disciplinas.length, 1);
  assert.deepEqual(e.disciplinas[0]?.itens.map((i) => [i.id, i.pai]), [["pc-ma-fgv-2012/D07:1", null], ["pc-ma-fgv-2012/D07:1.1", "pc-ma-fgv-2012/D07:1"]]);
});
