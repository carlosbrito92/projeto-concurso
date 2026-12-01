import assert from "node:assert/strict";
import { test } from "node:test";
import { POLITICA_PADRAO } from "@concurso/engine";
import { ajustarAoCatalogo, configDoFormulario, configParaBanco, MAX_MODELOS, resumoDoModelo, validarConfigModelo, validarNomeModelo } from "../src/lib/modelos.ts";
import type { ConfigModelo } from "../src/lib/modelos.ts";
import { criarRepoDemo } from "../src/lib/repo/demo.ts";
import { apagarModeloSimulado, criarSimuladoPorMateria, salvarModeloSimulado } from "../src/lib/servico.ts";
import { ErroDeNegocio } from "../src/lib/tipos.ts";

const CFG: ConfigModelo = { materias: ["lingua-portuguesa", "informatica"], bancas: ["FGV"], concursos: [], formato: "multipla", n: 10, ano: null };

test("nome do modelo: apara espaços, recusa vazio e acima de 60", () => {
  assert.deepEqual(validarNomeModelo("  Penal   FGV  "), { ok: true, valor: "Penal FGV" });
  for (const ruim of ["", "   ", undefined, null, 5, "x".repeat(61)]) assert.equal(validarNomeModelo(ruim).ok, false, String(ruim));
  assert.equal(validarNomeModelo("x".repeat(60)).ok, true);
});

test("config do modelo: aceita o que o seletor manda e limpa repetidos", () => {
  const r = validarConfigModelo({ materias: ["a-b", "a-b", "c"], bancas: [], concursos: [], formato: "certo_errado", n: 20, ano: "2020" });
  assert.deepEqual(r, { ok: true, valor: { materias: ["a-b", "c"], bancas: [], concursos: [], formato: "certo_errado", n: 20, ano: 2020 } });
  assert.deepEqual(validarConfigModelo({ materias: ["x"] }), { ok: true, valor: { materias: ["x"], bancas: [], concursos: [], formato: "multipla", n: 10, ano: null } });
});

test("config do modelo: recusa lixo, matéria vazia, slug ruim, formato, quantidade, ano e excesso", () => {
  const base = { materias: ["x"], bancas: [], concursos: [], formato: "multipla", n: 10 };
  const ruins: unknown[] = [null, [], "texto", 7, { ...base, materias: [] }, { ...base, materias: ["Maiúscula"] }, { ...base, materias: [1] }, { ...base, materias: Array.from({ length: 13 }, (_, i) => `m${i}`) },
    { ...base, bancas: ["<script>"] }, { ...base, concursos: ["a b"] }, { ...base, formato: "x" }, { ...base, n: 7 }, { ...base, ano: 1800 }, { ...base, ano: "abc" }];
  for (const r of ruins) assert.equal(validarConfigModelo(r).ok, false, JSON.stringify(r));
});

test("configParaBanco só leva as chaves que a tabela aceita, e ano só quando existe", () => {
  assert.deepEqual(Object.keys(configParaBanco(CFG)).sort(), ["bancas", "concursos", "formato", "materias", "n"]);
  assert.deepEqual(Object.keys(configParaBanco({ ...CFG, ano: 2020 })).sort(), ["ano", "bancas", "concursos", "formato", "materias", "n"]);
});

test("configDoFormulario lê campos repetidos e ignora vazios", () => {
  const f = new FormData();
  f.append("materias", "a"); f.append("materias", ""); f.append("materias", "b");
  f.append("bancas", "FGV"); f.append("formato", "multipla"); f.append("n", "20"); f.append("ano", "");
  assert.deepEqual(configDoFormulario(f), { materias: ["a", "b"], bancas: ["FGV"], concursos: [], formato: "multipla", n: 20, ano: "" });
});

test("ajustar ao catálogo: tira matéria e concurso que sumiram e avisa; sem matéria nenhuma não é usável", () => {
  const d = { materias: new Set(["informatica"]), concursos: new Set(["c1"]) };
  const r = ajustarAoCatalogo({ ...CFG, concursos: ["c1", "c2"] }, d);
  assert.deepEqual(r.config.materias, ["informatica"]);
  assert.deepEqual(r.config.concursos, ["c1"]);
  assert.equal(r.descartadas, 2);
  assert.equal(r.usavel, true);
  assert.equal(ajustarAoCatalogo(CFG, { materias: new Set(), concursos: new Set() }).usavel, false);
});

test("resumo do modelo", () => {
  const nome = (s: string) => ({ "lingua-portuguesa": "Português", informatica: "Informática", a: "A", b: "B", c: "C", d: "D" })[s] ?? s;
  assert.equal(resumoDoModelo(CFG, nome), "Português, Informática · FGV · múltipla escolha · 10 questões");
  assert.equal(resumoDoModelo({ ...CFG, materias: ["a", "b", "c", "d"], bancas: [], formato: "certo_errado", ano: 2020, concursos: ["x"] }, nome), "A, B e mais 2 · todas as bancas · Certo ou Errado · 10 questões · 1 concurso · provas desde 2020");
});

// ---- serviço com o repositório de demonstração ----
test("salvar, listar e apagar modelo; cada aluno vê só os seus", async () => {
  const repo = criarRepoDemo();
  const m = await salvarModeloSimulado(repo, "u1", "  Meu primeiro ", CFG);
  assert.equal(m.nome, "Meu primeiro");
  assert.deepEqual((await repo.listarModelos("u1")).map((x) => x.nome), ["Meu primeiro"]);
  assert.deepEqual(await repo.listarModelos("u2"), []);
  await assert.rejects(apagarModeloSimulado(repo, "u2", m.id), /não existe mais/, "outro aluno não apaga");
  await apagarModeloSimulado(repo, "u1", m.id);
  assert.deepEqual(await repo.listarModelos("u1"), []);
  await assert.rejects(apagarModeloSimulado(repo, "u1", m.id), /não existe mais/);
});

test("nome repetido (sem diferenciar caixa), nome vazio, matéria desconhecida e limite de 20", async () => {
  const repo = criarRepoDemo();
  await salvarModeloSimulado(repo, "u1", "Rápido", CFG);
  await assert.rejects(salvarModeloSimulado(repo, "u1", "  rápido ", CFG), /já tem um modelo com esse nome/);
  await salvarModeloSimulado(repo, "u2", "Rápido", CFG); // outro aluno pode
  await assert.rejects(salvarModeloSimulado(repo, "u1", "", CFG), /nome/i);
  await assert.rejects(salvarModeloSimulado(repo, "u1", "Sem matéria", { ...CFG, materias: [] }), /pelo menos uma matéria/);
  await assert.rejects(salvarModeloSimulado(repo, "u1", "Fantasma", { ...CFG, materias: ["nao-existe"] }), (e: unknown) => e instanceof ErroDeNegocio && /Matéria não encontrada/.test(e.message));
  for (let i = 1; i < MAX_MODELOS; i++) await salvarModeloSimulado(repo, "u1", `m${i}`, CFG);
  await assert.rejects(salvarModeloSimulado(repo, "u1", "um a mais", CFG), /Apague um/);
});

test("um modelo salvo gera um simulado igual ao pedido original", async () => {
  const repo = criarRepoDemo();
  const m = await salvarModeloSimulado(repo, "u1", "LP + Info", { ...CFG, bancas: [] });
  const c = m.config;
  const id = await criarSimuladoPorMateria(repo, "u1", { materias: c.materias, n: 5, formato: c.formato, bancas: c.bancas, concursos: c.concursos }, POLITICA_PADRAO,
    { agora: () => new Date(Date.UTC(2026, 0, 4)), novoId: () => "sim-modelo", aleatorio: () => "x" });
  assert.equal((await repo.listarSimulados("u1")).find((s) => s.id === id)?.total, 5);
});

test("ehErroDeNegocio reconhece o erro mesmo vindo de outra cópia da classe", async () => {
  const { ehErroDeNegocio } = await import("../src/lib/tipos.ts");
  class ErroDeNegocio extends Error { constructor(m: string) { super(m); this.name = "ErroDeNegocio"; } } // outra "cópia" do módulo
  assert.equal(ehErroDeNegocio(new ErroDeNegocio("x")), true);
  assert.equal(ehErroDeNegocio(new Error("x")), false);
  assert.equal(ehErroDeNegocio("ErroDeNegocio"), false);
  assert.equal(ehErroDeNegocio(null), false);
});
