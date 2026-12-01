import assert from "node:assert/strict";
import { test } from "node:test";
import { Relogio } from "../src/lib/relogio.ts";
import { simuladosParaRetomar } from "../src/lib/retomar.ts";
import type { SimuladoResumo } from "../src/lib/tipos.ts";

function relogioFalso() {
  let t = 1000;
  const r = new Relogio(() => t);
  return { r, passa: (ms: number) => { t += ms; } };
}

test("relógio: conta o tempo corrido e não conta o tempo em pausa", () => {
  const { r, passa } = relogioFalso();
  passa(5000);
  assert.equal(r.decorrido(), 5000);
  r.pausar();
  passa(60_000); // aba em segundo plano / ônibus: não conta
  assert.equal(r.decorrido(), 5000);
  assert.equal(r.pausado, true);
  r.retomar();
  passa(2000);
  assert.equal(r.decorrido(), 7000);
});

test("relógio: pausar e retomar repetidos são idempotentes", () => {
  const { r, passa } = relogioFalso();
  passa(1000);
  r.pausar(); r.pausar();
  passa(500);
  r.retomar(); r.retomar();
  passa(1000);
  assert.equal(r.decorrido(), 2000);
});

test("relógio: zerar recomeça a contagem e mantém a pausa", () => {
  const { r, passa } = relogioFalso();
  passa(3000);
  r.zerar();
  assert.equal(r.decorrido(), 0);
  passa(1000);
  r.pausar();
  r.zerar();
  passa(9000);
  assert.equal(r.decorrido(), 0);
  assert.equal(r.pausado, true);
});

const base: SimuladoResumo = { id: "a", concursoSlug: "x", materiaSlug: null, status: "em_andamento", modo: "geral", criadoEm: "2026-12-01T10:00:00Z", finalizadoEm: null, total: 10, acertos: null, respondidas: 4 };

test("retomar: só simulados em andamento, do mais recente ao mais antigo, com o que falta", () => {
  const lista: SimuladoResumo[] = [
    { ...base, id: "velho", criadoEm: "2026-11-01T10:00:00Z", respondidas: 9 },
    { ...base, id: "novo", criadoEm: "2026-12-02T10:00:00Z" },
    { ...base, id: "feito", status: "finalizado", acertos: 7 },
    { ...base, id: "largado", status: "abandonado" },
  ];
  const r = simuladosParaRetomar(lista);
  assert.deepEqual(r.map((x) => x.id), ["novo", "velho"]);
  assert.equal(r[0]!.respondidas, 4);
  assert.equal(r[0]!.restantes, 6);
  assert.equal(r[1]!.restantes, 1);
});

test("retomar: respondidas ausente vale 0, nunca passa do total, e há limite", () => {
  const { respondidas: _omit, ...semCampo } = base;
  assert.equal(simuladosParaRetomar([semCampo])[0]!.respondidas, 0);
  assert.equal(simuladosParaRetomar([{ ...base, respondidas: 99 }])[0]!.restantes, 0);
  const muitos = Array.from({ length: 6 }, (_, i) => ({ ...base, id: `s${i}`, criadoEm: `2026-12-0${i + 1}T10:00:00Z` }));
  assert.equal(simuladosParaRetomar(muitos).length, 3);
  assert.equal(simuladosParaRetomar(muitos, 5).length, 5);
});
