import assert from "node:assert/strict";
import { test } from "node:test";
import { letraCorreta } from "../src/correcao.ts";
import type { Resposta } from "../src/correcao.ts";
import { gerarProgresso, LIMIAR_VARIACAO, questoesParaRever, tendenciaDe } from "../src/progresso.ts";
import type { Sessao } from "../src/relatorio.ts";
import { selecionar } from "../src/selecao.ts";
import { montarSimulado } from "../src/simulado.ts";
import type { Letra, Questao } from "../src/types.ts";
import { edital, pool } from "./fixtures.ts";

const errada = (L: Letra): Letra => (L === "A" ? "B" : "A");

/** Sessão sintética: pega as primeiras `n` questões de cada assunto pedido e acerta conforme `acerta`. */
function sessao(id: string, dia: number, itens: string[], porAssunto: number, acerta: (item: string, i: number) => boolean, deixarEmBranco: (q: Questao) => boolean = () => false): Sessao {
  const qs = pool().filter((q) => itens.includes(q.classificacao.editalItemId as string) && Number(q.id.at(-1)) < porAssunto);
  const s = montarSimulado(qs, { id, seed: id, criadoEm: `2026-01-${String(dia).padStart(2, "0")}T12:00:00Z`, embaralharAlternativas: false });
  const respostas: Resposta[] = s.itens.map((it, i) => {
    const L = letraCorreta(it);
    if (deixarEmBranco(it.snapshot)) return { questaoId: it.questaoId, letra: null };
    return { questaoId: it.questaoId, letra: acerta(it.snapshot.classificacao.editalItemId as string, i) ? L : errada(L) };
  });
  return { simulado: s, respostas };
}

test("tendenciaDe usa 10 pontos percentuais como limite, nos dois sentidos", () => {
  assert.equal(LIMIAR_VARIACAO, 0.1);
  assert.equal(tendenciaDe(0.1), "melhorou");
  assert.equal(tendenciaDe(0.0999), "estavel");
  assert.equal(tendenciaDe(-0.1), "piorou");
  assert.equal(tendenciaDe(0), "estavel");
});

test("sem simulado ou com um só: não compara e orienta o aluno", () => {
  assert.deepEqual(gerarProgresso([]).serie, []);
  assert.match(gerarProgresso([]).frases[0] as string, /Faça e finalize um simulado/);
  const um = gerarProgresso([sessao("A", 1, ["D01:1"], 3, () => true)]);
  assert.equal(um.simulados, 1);
  assert.equal(um.janela, null);
  assert.equal(um.geral, null);
  assert.equal(um.serie.length, 1);
  assert.match(um.frases[0] as string, /mais um simulado/);
});

test("detecta melhora geral e por disciplina/assunto, comparando recentes com anteriores", () => {
  // antes: erra tudo em D01:1 (0/3) e acerta D02:1 (3/3). depois: acerta D01:1 (3/3) e erra D02:1 (0/3).
  const antes = sessao("S1", 1, ["D01:1", "D02:1"], 3, (item) => item === "D02:1");
  const depois = sessao("S2", 2, ["D01:1", "D02:1"], 3, (item) => item === "D01:1");
  const p = gerarProgresso([depois, antes], { edital: edital() }); // fora de ordem de propósito
  assert.deepEqual(p.serie.map((x) => x.simuladoId), ["S1", "S2"], "ordena pela data");
  assert.deepEqual(p.janela, { anteriores: 1, recentes: 1 });
  assert.equal(p.geral?.tendencia, "estavel", "um compensa o outro no geral");
  const d01 = p.disciplinas.find((v) => v.chave === "D01")!;
  const d02 = p.disciplinas.find((v) => v.chave === "D02")!;
  assert.equal(d01.tendencia, "melhorou");
  assert.equal(d01.delta, 1);
  assert.deepEqual([d01.antes.acertos, d01.antes.n, d01.depois.acertos, d01.depois.n], [0, 3, 3, 3]);
  assert.equal(d02.tendencia, "piorou");
  assert.equal(p.assuntos.find((a) => a.chave === "D01:1")?.tendencia, "melhorou");
  assert.equal(p.disciplinas[0]?.chave, "D02", "da maior piora para a maior melhora");
  assert.ok(p.frases.some((f) => /^Melhorou em .*D01|^Melhorou em Disciplina Um|Melhorou em .*Assunto D01:1/.test(f)), p.frases.join(" | "));
  assert.ok(p.frases.some((f) => /^Piorou em /.test(f)));
});

test("a melhora geral aparece em frase com os dois percentuais", () => {
  const antes = sessao("S1", 1, ["D01:1", "D02:1"], 3, () => false); // 0/6
  const depois = sessao("S2", 2, ["D01:1", "D02:1"], 3, () => true); // 6/6
  const p = gerarProgresso([antes, depois]);
  assert.equal(p.geral?.tendencia, "melhorou");
  assert.match(p.frases[0] as string, /subiu de 0% para 100% \(100 pontos percentuais\)/);
});

test("só compara onde há questões suficientes nos DOIS períodos (mínimo de 3)", () => {
  const antes = sessao("S1", 1, ["D01:1", "D02:1"], 3, () => false);
  const depoisPoucas = sessao("S2", 2, ["D01:1", "D02:1"], 2, () => true); // 2 por disciplina: abaixo do mínimo
  const pouco = gerarProgresso([antes, depoisPoucas]);
  assert.equal(pouco.assuntos.length, 0);
  assert.equal(pouco.disciplinas.length, 0);
  assert.ok(pouco.frases.some((f) => /Ainda não há 3 questões/.test(f)), pouco.frases.join(" | "));
  assert.equal(pouco.geral?.tendencia, "melhorou", "o geral compara mesmo com poucas questões");
  // com 3 por disciplina nos dois períodos a comparação aparece
  const depoisOk = sessao("S2", 2, ["D01:1", "D02:1"], 3, () => true);
  const ok = gerarProgresso([antes, depoisOk]);
  assert.equal(ok.disciplinas.length, 2);
  assert.ok(!ok.frases.some((f) => /Ainda não há/.test(f)));
});

test("com muitos simulados, os recentes são no máximo 5", () => {
  const todas = Array.from({ length: 14 }, (_, i) => sessao(`S${i}`, i + 1, ["D01:1"], 3, () => i >= 9));
  const p = gerarProgresso(todas);
  assert.deepEqual(p.janela, { anteriores: 9, recentes: 5 });
  assert.equal(p.geral?.tendencia, "melhorou");
  assert.equal(p.serie.length, 14);
});

test("questoesParaRever: vale a última tentativa; erro corrigido depois sai da lista; branco entra", () => {
  const s1 = sessao("S1", 1, ["D01:1"], 3, (_item, i) => i !== 0); // erra a 1ª, acerta as outras
  const idErrada = s1.simulado.itens[0]!.questaoId;
  // em S2 a mesma questão volta e agora é acertada
  const s2 = sessao("S2", 2, ["D01:1"], 1, () => true);
  assert.equal(s2.simulado.itens[0]!.questaoId, "Q-D011-0");
  let lista = questoesParaRever([s1]);
  assert.deepEqual(lista.map((x) => x.questaoId), [idErrada]);
  assert.equal(lista[0]?.ultimoResultado, "errou");
  assert.equal(lista[0]?.disciplinaChave, "D01");
  assert.deepEqual(lista[0]?.trilha, ["D01:1"]);
  if (idErrada === "Q-D011-0") assert.deepEqual(questoesParaRever([s1, s2]), [], "acertou depois: sai da lista");
  // deixar em branco conta como "para rever"
  const s3 = sessao("S3", 3, ["D02:1"], 3, () => true, (q) => q.id === "Q-D021-1");
  lista = questoesParaRever([s3]);
  assert.deepEqual(lista.map((x) => [x.questaoId, x.ultimoResultado]), [["Q-D021-1", "branco"]]);
});

test("questoesParaRever conta as falhas e ordena pelas mais repetidas", () => {
  const f1 = sessao("S1", 1, ["D01:1"], 3, () => false);
  const f2 = sessao("S2", 2, ["D01:1"], 1, () => false); // Q-D011-0 erra de novo
  const lista = questoesParaRever([f1, f2]);
  assert.equal(lista[0]?.questaoId, "Q-D011-0");
  assert.equal(lista[0]?.falhas, 2);
  assert.equal(lista.length, 3);
});

test("selecionar: treino por assunto só traz questões daquele item (ou de itens abaixo dele)", () => {
  const sel = selecionar(pool(), { n: 5, seed: "x", assuntos: ["D02:2"] });
  assert.equal(sel.questoes.length, 5);
  assert.ok(sel.questoes.every((q) => q.classificacao.editalItemId === "D02:2"));
  assert.ok((sel.excluidas["fora_dos_assuntos"] ?? 0) > 0);
  // item pai da trilha: pega os filhos
  const filhos = pool().map((q) => (q.classificacao.editalItemId === "D01:2" ? { ...q, classificacao: { ...q.classificacao, editalItemTrilha: ["D01:1", "D01:2"] } } : q));
  const sel2 = selecionar(filhos, { n: 30, seed: "x", assuntos: ["D01:1"] });
  assert.ok(sel2.questoes.length > 6, "inclui as questões de D01:2 porque D01:1 está na trilha delas");
});

test("selecionar: somenteIds restringe às questões da lista e ainda respeita a política", () => {
  const todas = pool();
  const alvo = todas.slice(0, 4).map((q) => q.id);
  const anulada = { ...(todas[3] as Questao), anulada: true };
  const sel = selecionar([...todas.slice(0, 3), anulada, ...todas.slice(4)], { n: 10, seed: "x", somenteIds: alvo });
  assert.deepEqual(sel.questoes.map((q) => q.id).sort(), alvo.slice(0, 3).sort());
  assert.ok((sel.excluidas["fora_da_lista"] ?? 0) > 0);
  assert.equal(sel.excluidas["anulada"], 1);
});
