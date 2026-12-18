import { test } from "node:test";
import assert from "node:assert/strict";
import { ALTURA_LINHA, SCRIPT_VISUAL, contarLinhas, cookieVisual, letraColuna, normalizarVisual } from "../src/lib/visual.ts";

test("normalizarVisual aceita só 'planilha'; o resto cai no padrão", () => {
  assert.equal(normalizarVisual("planilha"), "planilha");
  for (const v of ["padrao", "", "PLANILHA", null, undefined, 1, "x"]) assert.equal(normalizarVisual(v), "padrao");
});

test("letraColuna: A..Z, AA, AB, AZ, BA", () => {
  assert.deepEqual([1, 2, 26, 27, 28, 52, 53, 702, 703].map(letraColuna), ["A", "B", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  assert.equal(letraColuna(0), "A");
});

test("contarLinhas arredonda para cima, respeita o teto e ignora entradas inválidas", () => {
  assert.equal(contarLinhas(0), 0);
  assert.equal(contarLinhas(-5), 0);
  assert.equal(contarLinhas(NaN), 0);
  assert.equal(contarLinhas(ALTURA_LINHA), 1);
  assert.equal(contarLinhas(ALTURA_LINHA + 1), 2);
  assert.equal(contarLinhas(10_000_000), 600);
  assert.equal(contarLinhas(10_000_000, 50), 50);
});

test("cookieVisual grava um ano para planilha e apaga para o padrão", () => {
  assert.match(cookieVisual("planilha"), /^visual=planilha; path=\/; SameSite=Lax; max-age=31536000$/);
  assert.match(cookieVisual("padrao"), /^visual=; .*max-age=0$/);
});

test("o script do <head> reconhece o cookie certo e só ele", () => {
  const roda = (cookie: string) => {
    const doc = { cookie, documentElement: { dataset: {} as Record<string, string> } };
    new Function("document", SCRIPT_VISUAL)(doc);
    return doc.documentElement.dataset.visual;
  };
  assert.equal(roda("visual=planilha"), "planilha");
  assert.equal(roda("a=1; visual=planilha; b=2"), "planilha");
  assert.equal(roda("visual=planilha"), "planilha");
  assert.equal(roda("outro_visual=planilha"), undefined);
  assert.equal(roda("visual=planilhas"), undefined);
  assert.equal(roda(""), undefined);
});
