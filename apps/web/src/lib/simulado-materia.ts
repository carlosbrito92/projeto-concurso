import type { Edital, Pontuacao, Questao } from "@concurso/engine";
import type { MateriaGeral } from "./tipos.ts";

/**
 * Simulado por matéria ENTRE concursos (modo "materia", simulado.concurso_slug null).
 *
 * Ids de disciplina (D07) e de item do edital (D07:1.2) se repetem entre concursos. Por isso a questão entra no
 * simulado com os itens do edital prefixados pelo concurso ("pc-mg-fgv-2024/D07:1.2") e, no snapshot, com a disciplina
 * trocada pela matéria: o relatório sai com uma linha da matéria e assuntos que não se misturam entre editais.
 */

export const SEP_CONCURSO = "/";

export type FormatoSimulado = "multipla" | "certo_errado";
export const FORMATOS: readonly FormatoSimulado[] = ["multipla", "certo_errado"];
export const ROTULO_FORMATO: Record<FormatoSimulado, string> = { multipla: "Múltipla escolha", certo_errado: "Certo ou Errado" };

export const formatoDa = (q: Questao): FormatoSimulado => (q.tipo === "CertoErrado" ? "certo_errado" : "multipla");

const prefixo = (slug: string, id: string) => `${slug}${SEP_CONCURSO}${id}`;

/**
 * Para a seleção: itens do edital prefixados e a chave de disciplina = concurso (o motor reparte por chave, então o
 * simulado se espalha igualmente pelos concursos, limitado ao que cada um tem).
 */
export function paraSelecao(q: Questao, concursoSlug: string): Questao {
  const c = q.classificacao;
  const { disciplinaId: _d, disciplinaIds: _ds, ...resto } = c;
  return {
    ...q,
    classificacao: {
      ...resto,
      disciplinaIds: [concursoSlug],
      ...(c.editalItemId ? { editalItemId: prefixo(concursoSlug, c.editalItemId) } : {}),
      ...(c.editalItemTrilha ? { editalItemTrilha: c.editalItemTrilha.map((id) => prefixo(concursoSlug, id)) } : {}),
    },
  };
}

/** Para o snapshot: a disciplina vira a matéria (uma linha no relatório); o concurso de origem continua no prefixo do item. */
export function comoMateria(q: Questao, materia: { slug: string; nome: string }): Questao {
  const { disciplinaIds: _ds, ...resto } = q.classificacao;
  return { ...q, classificacao: { ...resto, disciplina: materia.nome, disciplinaId: materia.slug } };
}

/**
 * Edital "da matéria", só para o relatório dar nome aos itens prefixados. Sem peso (questoes null): a matéria não tem
 * prova própria, então o relatório não fala em "% da prova".
 */
export function editalDaMateria(materia: MateriaGeral, editais: ReadonlyArray<Edital>, n: number): Edital {
  return editalDasMaterias([materia], editais, n);
}

/** Igual a `editalDaMateria` para um simulado com várias matérias: uma disciplina (uma linha do relatório) por matéria. */
export function editalDasMaterias(materias: ReadonlyArray<MateriaGeral>, editais: ReadonlyArray<Edital>, n: number): Edital {
  const disciplinas = materias.map((materia) => {
    const itens = editais.flatMap((e) => {
      const ids = new Set(materia.concursos[e.concurso.slug] ?? []);
      return e.disciplinas
        .filter((d) => ids.has(d.id))
        .flatMap((d) => d.itens.map((i) => ({ ...i, id: prefixo(e.concurso.slug, i.id), pai: i.pai ? prefixo(e.concurso.slug, i.pai) : null })));
    });
    return { id: materia.slug, nome: materia.nome, questoes: null, peso: null, itens };
  });
  return {
    concurso: { slug: `materia:${materias.map((m) => m.slug).join("+")}`, banca: "várias", ano: Math.max(0, ...editais.map((e) => e.concurso.ano)), cargo: materias.map((m) => m.nome).join(", ") },
    prova: { totalQuestoes: n },
    disciplinas,
  };
}

/** Nomes das matérias de um simulado por matéria: config.materias (novo) ou config.materiaNome (simulados de uma matéria). */
export function nomesDeMaterias(config: Record<string, unknown>): string[] {
  const lista = config["materias"];
  if (Array.isArray(lista)) {
    const nomes = lista.map((m) => (m as { nome?: unknown })?.nome).filter((n): n is string => typeof n === "string");
    if (nomes.length > 0) return nomes;
  }
  return typeof config["materiaNome"] === "string" ? [config["materiaNome"] as string] : [];
}

/** Pontuação gravada no config do simulado (a mesma para todas as questões dele). */
export function pontuacaoDoConfig(config: Record<string, unknown>): Pontuacao | null {
  const p = config["pontuacao"] as Partial<Pontuacao> | undefined;
  if (!p || typeof p.acerto !== "number" || typeof p.erro !== "number") return null;
  return { acerto: p.acerto, erro: p.erro, branco: typeof p.branco === "number" ? p.branco : 0 };
}

export const chavePontuacao = (p: Pontuacao) => `${p.acerto}|${p.erro}|${p.branco}`;
