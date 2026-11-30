import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { POLITICA_PADRAO } from "@concurso/engine";
import type { Questao } from "@concurso/engine";
import { carregarEditalDoRepo, carregarMateriasDoRepo, raizDoRepo } from "../src/lib/demo-dados.ts";
import { chavesDaMateria, materiasDoConcurso, materiasDoJson, SLUG_MATERIA } from "../src/lib/materias.ts";
import { criarRepoDemo, CONCURSO_DEMO } from "../src/lib/repo/demo.ts";
import { criarSimulado, simuladoParaProva } from "../src/lib/servico.ts";
import { ErroDeNegocio } from "../src/lib/tipos.ts";

let n = 0;
const ctx = () => ({ agora: () => new Date(Date.UTC(2026, 0, 1, 12, 0, n++)), novoId: () => `sim-m-${n++}`, aleatorio: () => String(n++) });

const MATERIAS = carregarMateriasDoRepo();
const CONCURSOS = readdirSync(join(raizDoRepo(), "conteudo", "concursos")).filter((s) => !s.startsWith("_"));

test("materias.json: slugs, nomes e ordens únicos; toda ligação aponta para disciplina que existe no edital", () => {
  assert.equal(MATERIAS.length, 27);
  assert.equal(new Set(MATERIAS.map((m) => m.slug)).size, MATERIAS.length);
  assert.equal(new Set(MATERIAS.map((m) => m.nome)).size, MATERIAS.length);
  assert.equal(new Set(MATERIAS.map((m) => m.ordem)).size, MATERIAS.length);
  for (const m of MATERIAS) {
    assert.match(m.slug, SLUG_MATERIA);
    assert.ok(Object.keys(m.disciplinas).length > 0, `${m.slug} sem disciplina`);
    for (const [slug, ids] of Object.entries(m.disciplinas)) {
      const validos = new Set(carregarEditalDoRepo(slug).edital.disciplinas.map((d) => d.id));
      for (const id of ids) assert.ok(validos.has(id), `${m.slug}: ${slug} não tem ${id}`);
    }
  }
});

test("materias.json: toda disciplina de todo edital conta em pelo menos uma matéria", () => {
  for (const slug of CONCURSOS) {
    const ligadas = new Set(materiasDoJson(MATERIAS, slug).flatMap((m) => m.disciplinas));
    const soltas = carregarEditalDoRepo(slug).edital.disciplinas.map((d) => d.id).filter((id) => !ligadas.has(id));
    assert.deepEqual(soltas, [], `${slug}: disciplinas sem matéria`);
  }
});

test("materias.json é o mesmo conteúdo da migração materias_unificadas (já aplicada no banco)", () => {
  const sql = readFileSync(join(raizDoRepo(), "supabase", "migrations", "20261129115756_materias_unificadas.sql"), "utf8");
  const doSql = [...sql.matchAll(/\('([a-z0-9-]+)','([^']+)',(\d+)\)/g)].map((x) => `${x[1]}|${x[2]}|${x[3]}`).sort();
  assert.deepEqual(doSql, MATERIAS.map((m) => `${m.slug}|${m.nome}|${m.ordem}`).sort());
  const ligSql = [...sql.matchAll(/\('([a-z0-9-]+)','(D\d\d)','([a-z0-9-]+)'\)/g)].map((x) => `${x[1]}|${x[2]}|${x[3]}`).sort();
  const ligJson = MATERIAS.flatMap((m) => Object.entries(m.disciplinas).flatMap(([c, ids]) => ids.map((d) => `${c}|${d}|${m.slug}`))).sort();
  assert.deepEqual(ligSql, ligJson);
});

test("materiasDoConcurso: só matérias com disciplina no concurso, na ordem da tabela, disciplinas agrupadas", () => {
  const mats = [{ slug: "b", nome: "B", ordem: 2 }, { slug: "a", nome: "A", ordem: 1 }, { slug: "z", nome: "Z", ordem: 3 }];
  const r = materiasDoConcurso(mats, [{ disciplina_id: "D03", materia_slug: "b" }, { disciplina_id: "D02", materia_slug: "b" }, { disciplina_id: "D01", materia_slug: "a" }]);
  assert.deepEqual(r, [{ slug: "a", nome: "A", disciplinas: ["D01"] }, { slug: "b", nome: "B", disciplinas: ["D02", "D03"] }]);
});

test("Amazonas: penal, processual e extravagante vêm da mesma disciplina; geografia e história viram uma matéria", () => {
  const am = new Map(materiasDoJson(MATERIAS, "pc-am-fgv-2021").map((m) => [m.slug, m.disciplinas]));
  assert.deepEqual(am.get("direito-penal"), ["D09"]);
  assert.deepEqual(am.get("direito-processual-penal"), ["D09"]);
  assert.deepEqual(am.get("legislacao-penal-extravagante"), ["D09"]);
  assert.deepEqual(am.get("geografia-historia-amazonas"), ["D02", "D03"]);
  assert.equal(am.has("contabilidade-publica"), false);
});

test("chavesDaMateria: questão agrupada (D07+D08) entra em penal e em processual penal", () => {
  const q = (ids: string[]) => ({ classificacao: { disciplina: "x", disciplinaIds: ids } }) as unknown as Questao;
  const pool = [q(["D07"]), q(["D08"]), q(["D07", "D08"]), q(["D01"])];
  assert.deepEqual(chavesDaMateria(pool, ["D07"]).sort(), ["D07", "D07+D08"]);
  assert.deepEqual(chavesDaMateria(pool, ["D08"]).sort(), ["D07+D08", "D08"]);
  assert.deepEqual(chavesDaMateria(pool, ["D99"]), []);
});

test("simulado por matéria: só questões das disciplinas ligadas à matéria", async () => {
  const repo = criarRepoDemo();
  const id = await criarSimulado(repo, "u1", { concursoSlug: CONCURSO_DEMO, n: 5, materia: "direito-penal" }, POLITICA_PADRAO, ctx());
  const s = await simuladoParaProva(repo, "u1", id);
  assert.equal(s?.itens.length, 5);
  assert.ok(s?.itens.every((i) => i.disciplina === "Noções de Direito Penal"));
});

test("simulado por matéria com duas disciplinas do edital (Amazonas: geografia + história)", async () => {
  const repo = criarRepoDemo();
  const id = await criarSimulado(repo, "u1", { concursoSlug: "pc-am-fgv-2021", n: 10, materia: "geografia-historia-amazonas" }, POLITICA_PADRAO, ctx());
  const s = await simuladoParaProva(repo, "u1", id);
  const nomes = new Set(s?.itens.map((i) => i.disciplina));
  assert.ok([...nomes].every((d) => d === "Geografia do Amazonas" || d === "História do Amazonas"), [...nomes].join(", "));
});

test("matéria que o concurso não cobra é recusada com mensagem clara; filtro antigo por disciplina continua valendo", async () => {
  const repo = criarRepoDemo();
  await assert.rejects(
    criarSimulado(repo, "u1", { concursoSlug: CONCURSO_DEMO, n: 5, materia: "contabilidade-publica" }, POLITICA_PADRAO, ctx()),
    (e: unknown) => e instanceof ErroDeNegocio && /não é cobrada neste concurso/.test(e.message),
  );
  const id = await criarSimulado(repo, "u1", { concursoSlug: CONCURSO_DEMO, n: 5, disciplina: "D07" }, POLITICA_PADRAO, ctx());
  assert.ok((await simuladoParaProva(repo, "u1", id))?.itens.every((i) => i.disciplina === "Noções de Direito Penal"));
});

test("entrada da demonstração sem mapeamento não tem matérias (a tela volta ao filtro por disciplina)", async () => {
  const repo = criarRepoDemo();
  assert.deepEqual(await repo.materiasDoConcurso("demo-tj-analista"), []);
  assert.deepEqual(await repo.materiasDoConcurso("nao-existe"), []);
  assert.ok((await repo.materiasDoConcurso(CONCURSO_DEMO)).length >= 10);
});
