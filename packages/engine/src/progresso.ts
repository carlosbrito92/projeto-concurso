import { corrigir, PONTUACAO_PADRAO } from "./correcao.ts";
import { gerarRelatorioAcumulado, LIMIARES_PADRAO } from "./relatorio.ts";
import type { OpcoesRelatorio, Sessao } from "./relatorio.ts";
import { chaveDisciplina, trilhaDaQuestao } from "./selecao.ts";

/**
 * Progresso do aluno: compara os simulados RECENTES com os ANTERIORES, por disciplina e por assunto do edital.
 * É o que mostra "estou melhorando?", que o relatório acumulado (uma foto de tudo junto) não mostra.
 *
 * Regras (simples de explicar ao aluno):
 * - os simulados finalizados são ordenados pela data; os recentes são os últimos min(5, metade, arredondada para cima);
 * - só se compara uma disciplina/assunto que tenha pelo menos `minimoParaAvaliar` questões (3) nos DOIS períodos;
 * - melhorou/piorou = variação de 10 pontos percentuais ou mais na taxa de acerto; abaixo disso, estável.
 */
export type Tendencia = "melhorou" | "piorou" | "estavel";

export const LIMIAR_VARIACAO = 0.1;
export const MAX_RECENTES = 5;

export interface Periodo {
  n: number;
  acertos: number;
  taxa: number;
}

export interface Variacao {
  escopo: "disciplina" | "assunto";
  /** Chave da disciplina (ex.: "D07") ou id do item do edital (ex.: "D07:1.2"). */
  chave: string;
  rotulo: string;
  /** Nome da disciplina, para agrupar assuntos. */
  disciplina: string;
  antes: Periodo;
  depois: Periodo;
  /** Em fração (0,12 = 12 pontos percentuais). */
  delta: number;
  tendencia: Tendencia;
}

export interface PontoSerie {
  simuladoId: string;
  criadoEm: string;
  total: number;
  acertos: number;
  taxa: number;
}

export interface Progresso {
  /** Simulados finalizados considerados. */
  simulados: number;
  /** Um ponto por simulado, do mais antigo ao mais recente. */
  serie: PontoSerie[];
  /** Quantos simulados entraram em cada período; null com menos de 2 simulados. */
  janela: { anteriores: number; recentes: number } | null;
  geral: { antes: Periodo; depois: Periodo; delta: number; tendencia: Tendencia } | null;
  /** Ordenadas da maior piora para a maior melhora. */
  disciplinas: Variacao[];
  assuntos: Variacao[];
  frases: string[];
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const pontos = (d: number) => `${Math.round(Math.abs(d) * 100)} ponto${Math.round(Math.abs(d) * 100) === 1 ? "" : "s"} percentua${Math.round(Math.abs(d) * 100) === 1 ? "l" : "is"}`;

export function tendenciaDe(delta: number): Tendencia {
  // tolerância para erro de ponto flutuante em 0,1
  if (delta >= LIMIAR_VARIACAO - 1e-9) return "melhorou";
  if (delta <= -LIMIAR_VARIACAO + 1e-9) return "piorou";
  return "estavel";
}

const periodo = (n: number, acertos: number): Periodo => ({ n, acertos, taxa: n > 0 ? acertos / n : 0 });

function porData(sessoes: readonly Sessao[]): Sessao[] {
  return sessoes.slice().sort((a, b) => (a.simulado.criadoEm < b.simulado.criadoEm ? -1 : a.simulado.criadoEm > b.simulado.criadoEm ? 1 : a.simulado.id < b.simulado.id ? -1 : 1));
}

export function gerarProgresso(sessoes: readonly Sessao[], opc: OpcoesRelatorio = {}): Progresso {
  const minimo = opc.limiares?.minimoParaAvaliar ?? LIMIARES_PADRAO.minimoParaAvaliar;
  const ord = porData(sessoes);
  const serie: PontoSerie[] = ord.map((s) => {
    const c = corrigir(s.simulado, s.respostas, PONTUACAO_PADRAO);
    return { simuladoId: s.simulado.id, criadoEm: s.simulado.criadoEm, total: c.itens.length, acertos: c.acertos, taxa: c.itens.length ? c.acertos / c.itens.length : 0 };
  });
  const vazio: Progresso = { simulados: ord.length, serie, janela: null, geral: null, disciplinas: [], assuntos: [], frases: [] };
  if (ord.length < 2) {
    vazio.frases.push(ord.length === 0 ? "Faça e finalize um simulado para começar a acompanhar seu progresso." : "Faça mais um simulado para comparar seu desempenho com o anterior.");
    return vazio;
  }

  const recentes = Math.min(MAX_RECENTES, Math.ceil(ord.length / 2));
  const anteriores = ord.length - recentes;
  const antesSessoes = ord.slice(0, anteriores);
  const depoisSessoes = ord.slice(anteriores);
  const rAntes = gerarRelatorioAcumulado(antesSessoes, opc);
  const rDepois = gerarRelatorioAcumulado(depoisSessoes, opc);

  const geralAntes = periodo(rAntes.resumo.total, rAntes.resumo.acertos);
  const geralDepois = periodo(rDepois.resumo.total, rDepois.resumo.acertos);
  const deltaGeral = geralDepois.taxa - geralAntes.taxa;
  const geral = { antes: geralAntes, depois: geralDepois, delta: deltaGeral, tendencia: tendenciaDe(deltaGeral) };

  const comparar = <T extends { n: number; acertos: number }>(
    escopo: Variacao["escopo"],
    antes: readonly T[],
    depois: readonly T[],
    chaveDe: (x: T) => string,
    rotuloDe: (x: T) => string,
    disciplinaDe: (x: T) => string,
  ): Variacao[] => {
    const mapa = new Map(antes.map((x) => [chaveDe(x), x]));
    const out: Variacao[] = [];
    for (const d of depois) {
      const a = mapa.get(chaveDe(d));
      if (!a || a.n < minimo || d.n < minimo) continue;
      const pa = periodo(a.n, a.acertos);
      const pd = periodo(d.n, d.acertos);
      const delta = pd.taxa - pa.taxa;
      out.push({ escopo, chave: chaveDe(d), rotulo: rotuloDe(d), disciplina: disciplinaDe(d), antes: pa, depois: pd, delta, tendencia: tendenciaDe(delta) });
    }
    return out.sort((x, y) => x.delta - y.delta || (x.rotulo < y.rotulo ? -1 : 1));
  };

  const nomeDisc = new Map([...rAntes.porDisciplina, ...rDepois.porDisciplina].map((l) => [l.chave, l.nome]));
  const disciplinas = comparar("disciplina", rAntes.porDisciplina, rDepois.porDisciplina, (l) => l.chave, (l) => l.nome, (l) => l.nome);
  const folhas = (r: typeof rAntes) => r.porAssunto.filter((a) => !a.agregado);
  const assuntos = comparar("assunto", folhas(rAntes), folhas(rDepois), (a) => a.itemId, (a) => (a.numero ? `${a.numero} ${a.nome}` : a.nome), (a) => nomeDisc.get(a.disciplinaChave) ?? a.disciplinaChave);

  const frases: string[] = [];
  const rec = recentes === 1 ? "o simulado mais recente" : `os ${recentes} simulados mais recentes`;
  const ant = anteriores === 1 ? "o anterior" : `os ${anteriores} anteriores`;
  const verbo = { melhorou: "subiu", piorou: "caiu", estavel: "ficou estável" }[geral.tendencia];
  frases.push(
    geral.tendencia === "estavel"
      ? `Seu acerto ficou estável: ${pct(geralAntes.taxa)} antes e ${pct(geralDepois.taxa)} agora, comparando ${rec} com ${ant}.`
      : `Seu acerto ${verbo} de ${pct(geralAntes.taxa)} para ${pct(geralDepois.taxa)} (${pontos(deltaGeral)}), comparando ${rec} com ${ant}.`,
  );
  const alvo = [...assuntos, ...disciplinas];
  const melhor = alvo.filter((v) => v.tendencia === "melhorou").sort((x, y) => y.delta - x.delta)[0];
  const pior = alvo.filter((v) => v.tendencia === "piorou").sort((x, y) => x.delta - y.delta)[0];
  const trecho = (v: Variacao) => `${v.rotulo}: de ${v.antes.acertos}/${v.antes.n} (${pct(v.antes.taxa)}) para ${v.depois.acertos}/${v.depois.n} (${pct(v.depois.taxa)})`;
  if (melhor) frases.push(`Melhorou em ${trecho(melhor)}.`);
  if (pior) frases.push(`Piorou em ${trecho(pior)}: vale rever.`);
  if (disciplinas.length === 0 && assuntos.length === 0) {
    frases.push(`Ainda não há ${minimo} questões ou mais, nos dois períodos, em uma mesma disciplina ou assunto para comparar. Continue treinando que a comparação aparece.`);
  }
  if (geralDepois.n < 10) frases.push("Com poucas questões nos simulados recentes, a variação é só um indício.");

  return { simulados: ord.length, serie, janela: { anteriores, recentes }, geral, disciplinas, assuntos, frases };
}

export interface ParaRever {
  questaoId: string;
  disciplina: string;
  disciplinaChave: string;
  /** Cadeia de itens do edital (ids), do mais geral ao mais específico; vazia se a questão não foi classificada. */
  trilha: string[];
  ultimoResultado: "errou" | "branco";
  /** Quantas vezes já foi respondida errada ou em branco. */
  falhas: number;
}

/**
 * Questões que o aluno deve rever: as que erraram (ou deixaram em branco) na ÚLTIMA vez em que apareceram.
 * Quem errou e depois acertou a mesma questão sai da lista.
 */
export function questoesParaRever(sessoes: readonly Sessao[]): ParaRever[] {
  const estado = new Map<string, ParaRever & { ok: boolean }>();
  for (const s of porData(sessoes)) {
    const c = corrigir(s.simulado, s.respostas, PONTUACAO_PADRAO);
    c.itens.forEach((ci, i) => {
      const q = s.simulado.itens[i]?.snapshot;
      if (!q) return;
      const anterior = estado.get(ci.questaoId);
      estado.set(ci.questaoId, {
        questaoId: ci.questaoId,
        disciplina: q.classificacao.disciplina,
        disciplinaChave: chaveDisciplina(q),
        trilha: trilhaDaQuestao(q),
        ultimoResultado: ci.respondida ? "errou" : "branco",
        falhas: (anterior?.falhas ?? 0) + (ci.acertou ? 0 : 1),
        ok: ci.acertou,
      });
    });
  }
  return [...estado.values()]
    .filter((e) => !e.ok)
    .map(({ ok: _ok, ...resto }) => resto)
    .sort((a, b) => b.falhas - a.falhas || (a.questaoId < b.questaoId ? -1 : 1));
}
