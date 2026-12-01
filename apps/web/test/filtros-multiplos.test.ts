import assert from "node:assert/strict";
import { test } from "node:test";
import { motivoDeExclusao, POLITICA_PADRAO, POLITICA_DESENVOLVIMENTO } from "@concurso/engine";
import { carregarMateriasDoRepo } from "../src/lib/demo-dados.ts";
import { agregarCatalogo, contagemPorBanca, contagemPorConcurso, contagemPorMateria, totalDisponivel, totalNoOutroFormato } from "../src/lib/filtro-simulado.ts";
import type { LinhaCatalogo } from "../src/lib/filtro-simulado.ts";
import { catalogoCacheado, limparCatalogoCache } from "../src/lib/catalogo-cache.ts";
import { GRUPOS_MATERIAS, materiasSemGrupo } from "../src/lib/grupos-materias.ts";
import { materiasGerais } from "../src/lib/materias.ts";
import { criarRepoDemo } from "../src/lib/repo/demo.ts";
import { criarSimuladoPorMateria, finalizarSimulado, registrarResposta, simuladoParaProva } from "../src/lib/servico.ts";
import { nomesDeMaterias } from "../src/lib/simulado-materia.ts";
import { ErroDeNegocio } from "../src/lib/tipos.ts";
import type { MateriaGeral } from "../src/lib/tipos.ts";

let n = 0;
const ctx = () => ({ agora: () => new Date(Date.UTC(2026, 0, 3, 12, 0, n++)), novoId: () => `sim-f-${n++}`, aleatorio: () => String(n++) });

// ---- grupos (disciplinas) ----
test("grupos de matérias: toda matéria de materias.json está em exatamente um grupo, e nenhum grupo cita matéria inexistente", () => {
  const todas = carregarMateriasDoRepo().map((m) => m.slug);
  const dentro = GRUPOS_MATERIAS.flatMap((g) => g.materias);
  assert.equal(new Set(dentro).size, dentro.length, "matéria repetida em dois grupos");
  assert.deepEqual(materiasSemGrupo(todas), [], "matéria sem grupo");
  for (const s of dentro) assert.ok(todas.includes(s), `grupo cita matéria inexistente: ${s}`);
  assert.equal(new Set(GRUPOS_MATERIAS.map((g) => g.slug)).size, GRUPOS_MATERIAS.length);
});

// ---- contagens (puras) ----
const MAT: MateriaGeral[] = [
  { slug: "portugues", nome: "Português", concursos: { a: ["D01"], b: ["D01"] } },
  { slug: "penal", nome: "Penal", concursos: { a: ["D02"] } },
  { slug: "processual", nome: "Processual", concursos: { a: ["D02", "D03"] } }, // D02 agrupa penal + processual no concurso a
];
const CAT: LinhaCatalogo[] = [
  { concurso: "a", banca: "FGV", ano: 2024, formato: "multipla", chave: "D01", n: 10 },
  { concurso: "a", banca: "FGV", ano: 2024, formato: "multipla", chave: "D02", n: 6 },
  { concurso: "b", banca: "IADES", ano: 2025, formato: "multipla", chave: "D01", n: 4 },
  { concurso: "b", banca: "IADES", ano: 2025, formato: "certo_errado", chave: "D01", n: 7 },
  { concurso: "a", banca: "FGV", ano: 2012, formato: "multipla", chave: "D03", n: 2 },
];
const F = { formato: "multipla" as const, bancas: [], concursos: [] };

test("contagem por matéria respeita formato, banca, concurso e ano", () => {
  assert.deepEqual(contagemPorMateria(CAT, MAT, F), { portugues: 14, penal: 6, processual: 8 });
  assert.equal(contagemPorMateria(CAT, MAT, { ...F, bancas: ["iades"] })["portugues"], 4, "banca sem diferenciar maiúsculas");
  assert.equal(contagemPorMateria(CAT, MAT, { ...F, concursos: ["a"] })["portugues"], 10);
  assert.equal(contagemPorMateria(CAT, MAT, { ...F, anoMinimo: 2020 })["processual"], 6, "D03 (2) é de 2012 e sai; D02 (6) fica");
  assert.equal(contagemPorMateria(CAT, MAT, { ...F, formato: "certo_errado" })["portugues"], 7);
});

test("total conta cada questão uma vez, mesmo quando duas matérias marcadas a incluem", () => {
  const penalEProcessual = MAT.filter((m) => m.slug !== "portugues");
  // D02 (6) conta nas duas matérias, D03 (2) só na processual: 8 questões, não 14
  assert.equal(totalDisponivel(CAT, penalEProcessual, F), 8);
  assert.equal(totalDisponivel(CAT, MAT, F), 22);
  assert.equal(totalDisponivel(CAT, [], F), 0);
});

test("contagem por banca e por concurso ignora o próprio filtro, para mostrar o que cada uma traria", () => {
  const port = MAT.filter((m) => m.slug === "portugues");
  assert.deepEqual(contagemPorBanca(CAT, port, { ...F, bancas: ["FGV"] }), { FGV: 10, IADES: 4 });
  assert.deepEqual(contagemPorConcurso(CAT, port, { ...F, concursos: ["a"] }), { a: 10, b: 4 });
});

test("formato vazio: informa quantas há no outro formato", () => {
  const port = MAT.filter((m) => m.slug === "portugues");
  assert.equal(totalDisponivel(CAT, port, { ...F, bancas: ["IADES"], formato: "certo_errado" }), 7);
  const r = totalNoOutroFormato(CAT, port, { ...F, bancas: ["FGV"], formato: "certo_errado" });
  assert.deepEqual(r, { formato: "multipla", total: 10 });
});

test("agregarCatalogo soma questões iguais e ordena", () => {
  const l = agregarCatalogo([
    { concurso: "b", banca: "X", ano: 2020, formato: "multipla", chave: "D01" },
    { concurso: "a", banca: "X", ano: 2020, formato: "multipla", chave: "D01" },
    { concurso: "b", banca: "X", ano: 2020, formato: "multipla", chave: "D01" },
  ]);
  assert.deepEqual(l.map((x) => `${x.concurso}:${x.n}`), ["a:1", "b:2"]);
});

// ---- catálogo do repositório: mesma elegibilidade do simulado ----
test("catálogo do demo bate com o pool elegível, concurso a concurso", async () => {
  const repo = criarRepoDemo();
  for (const pol of [POLITICA_PADRAO, POLITICA_DESENVOLVIMENTO]) {
    const cat = await repo.catalogoQuestoes(pol);
    for (const c of await repo.listarConcursos()) {
      const pool = await repo.carregarPool(c.slug);
      const esperado = pool.filter((q) => motivoDeExclusao(q, pol) === null).length;
      const obtido = cat.filter((l) => l.concurso === c.slug).reduce((s, l) => s + l.n, 0);
      assert.equal(obtido, esperado, `${c.slug}`);
    }
  }
});

test("o total do seletor é o que o serviço consegue sortear (mesmos filtros)", async () => {
  const repo = criarRepoDemo();
  const cat = await repo.catalogoQuestoes(POLITICA_DESENVOLVIMENTO);
  const mats = await repo.listarMaterias();
  const sel = mats.filter((m) => ["lingua-portuguesa", "informatica"].includes(m.slug));
  const total = totalDisponivel(cat, sel, { formato: "multipla", bancas: [], concursos: [] });
  assert.ok(total >= 5, `total ${total}`);
  const id = await criarSimuladoPorMateria(repo, "u1", { materias: ["lingua-portuguesa", "informatica"], n: 5, formato: "multipla" }, POLITICA_DESENVOLVIMENTO, ctx());
  assert.ok(id);
});

test("cache do catálogo: reaproveita por um minuto e relê depois", async () => {
  limparCatalogoCache();
  const repo = criarRepoDemo();
  let chamadas = 0;
  const original = repo.catalogoQuestoes.bind(repo);
  repo.catalogoQuestoes = async (p) => { chamadas++; return original(p); };
  let t = 1_000_000;
  await catalogoCacheado(repo, POLITICA_PADRAO, () => t);
  await catalogoCacheado(repo, POLITICA_PADRAO, () => t + 30_000);
  assert.equal(chamadas, 1);
  await catalogoCacheado(repo, POLITICA_PADRAO, () => t + 61_000);
  assert.equal(chamadas, 2);
  await catalogoCacheado(repo, POLITICA_DESENVOLVIMENTO, () => t + 62_000);
  assert.equal(chamadas, 3, "outra política não usa o cache da primeira");
  limparCatalogoCache();
});

// ---- serviço com várias matérias e bancas ----
test("simulado com várias matérias: cada questão vem com a sua matéria e o relatório tem uma linha por matéria", async () => {
  const repo = criarRepoDemo();
  const id = await criarSimuladoPorMateria(repo, "u1", { materias: ["lingua-portuguesa", "informatica"], n: 20, formato: "multipla" }, POLITICA_PADRAO, ctx());
  const tela = await simuladoParaProva(repo, "u1", id);
  assert.ok(tela);
  const nomes = new Set(tela.itens.map((i) => i.disciplina));
  assert.deepEqual([...nomes].sort(), ["Informática", "Língua Portuguesa"], "as duas matérias aparecem");
  assert.equal(tela.materiaSlug, "lingua-portuguesa", "o esquema guarda a primeira; a lista fica no config");
  const lista = await repo.listarSimulados("u1");
  assert.deepEqual(lista[0]?.materiasNomes, ["Língua Portuguesa", "Informática"]);
  for (let p = 1; p <= tela.itens.length; p++) await registrarResposta(repo, "u1", id, { posicao: p, letra: "A" });
  const rel = await finalizarSimulado(repo, "u1", id);
  assert.deepEqual(rel.porDisciplina.map((l) => l.nome).sort(), ["Informática", "Língua Portuguesa"]);
});

test("várias bancas e uma matéria: só entram questões das bancas marcadas", async () => {
  const repo = criarRepoDemo();
  const id = await criarSimuladoPorMateria(repo, "u1", { materias: ["lingua-portuguesa"], n: 20, formato: "multipla", bancas: ["FGV", "FUMARC"] }, POLITICA_PADRAO, ctx());
  const c = await repo.carregarSimuladoCompleto("u1", id);
  assert.ok(c);
  for (const i of c.simulado.itens) assert.ok(["FGV", "FUMARC"].includes(i.snapshot.concurso?.banca ?? ""), String(i.snapshot.concurso?.banca));
});

test("pedido de matérias: vazio, repetido e acima do limite", async () => {
  const repo = criarRepoDemo();
  await assert.rejects(criarSimuladoPorMateria(repo, "u1", { materias: [], n: 5, formato: "multipla" }, POLITICA_PADRAO, ctx()), /pelo menos uma matéria/);
  const id = await criarSimuladoPorMateria(repo, "u1", { materias: ["lingua-portuguesa", "lingua-portuguesa"], n: 5, formato: "multipla" }, POLITICA_PADRAO, ctx());
  assert.deepEqual((await repo.listarSimulados("u1"))[0]?.materiasNomes, ["Língua Portuguesa"]);
  assert.ok(id);
  const muitas = Array.from({ length: 13 }, (_, i) => `m${i}`);
  await assert.rejects(criarSimuladoPorMateria(repo, "u1", { materias: muitas, n: 5, formato: "multipla" }, POLITICA_PADRAO, ctx()), (e: unknown) => e instanceof ErroDeNegocio && /no máximo 12/.test(e.message));
});

test("nomesDeMaterias lê config.materias e cai para materiaNome nos simulados antigos", () => {
  assert.deepEqual(nomesDeMaterias({ materias: [{ slug: "a", nome: "A" }, { slug: "b", nome: "B" }] }), ["A", "B"]);
  assert.deepEqual(nomesDeMaterias({ materiaNome: "Direito Penal" }), ["Direito Penal"]);
  assert.deepEqual(nomesDeMaterias({}), []);
  assert.equal(materiasGerais([], []).length, 0);
});
