import type { FormatoSimulado } from "./simulado-materia.ts";
import type { MateriaGeral } from "./tipos.ts";

/**
 * Catálogo enxuto das questões que o aluno PODE receber (já aplicada a política de elegibilidade no servidor):
 * uma linha por (concurso, banca, ano, formato, disciplina do edital) com a quantidade. Vai ao navegador para os números
 * do seletor mudarem na hora; não tem texto de questão nem gabarito.
 */
export interface LinhaCatalogo {
  concurso: string;
  banca: string;
  ano: number;
  formato: FormatoSimulado;
  /** Chave de disciplina do edital ("D07" ou "D07+D08" quando a prova junta duas). */
  chave: string;
  n: number;
}

export interface FiltroSimulado {
  formato: FormatoSimulado;
  /** Vazio = todas as bancas. */
  bancas: readonly string[];
  /** Vazio = todos os concursos. */
  concursos: readonly string[];
  anoMinimo?: number | null;
}

const norm = (s: string) => s.toUpperCase();

/** A linha passa pelos filtros de formato, banca, concurso e ano (a matéria é decidida à parte). */
export function passaFiltros(l: LinhaCatalogo, f: FiltroSimulado, ignorar: { banca?: boolean; concurso?: boolean } = {}): boolean {
  if (l.formato !== f.formato) return false;
  if (!ignorar.banca && f.bancas.length > 0 && !f.bancas.some((b) => norm(b) === norm(l.banca))) return false;
  if (!ignorar.concurso && f.concursos.length > 0 && !f.concursos.includes(l.concurso)) return false;
  if (f.anoMinimo && l.ano < f.anoMinimo) return false;
  return true;
}

/** A linha (concurso + disciplina) conta na matéria? Disciplina agrupada ("D07+D08") conta se qualquer parte conta. */
export function contaNaMateria(l: LinhaCatalogo, m: MateriaGeral): boolean {
  const ids = m.concursos[l.concurso];
  return !!ids && l.chave.split("+").some((d) => ids.includes(d));
}

/** Questões por matéria com os filtros atuais (a mesma questão pode contar em duas matérias, como no simulado). */
export function contagemPorMateria(catalogo: readonly LinhaCatalogo[], materias: readonly MateriaGeral[], f: FiltroSimulado): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of materias) out[m.slug] = 0;
  for (const l of catalogo) {
    if (!passaFiltros(l, f)) continue;
    for (const m of materias) if (contaNaMateria(l, m)) out[m.slug] = (out[m.slug] ?? 0) + l.n;
  }
  return out;
}

/** Questões por banca, ignorando o filtro de banca (para o aluno ver quanto cada uma traria) e respeitando as matérias marcadas. */
export function contagemPorBanca(catalogo: readonly LinhaCatalogo[], materias: readonly MateriaGeral[], f: FiltroSimulado): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of catalogo) {
    out[l.banca] ??= 0;
    if (!passaFiltros(l, f, { banca: true })) continue;
    if (materias.some((m) => contaNaMateria(l, m))) out[l.banca] = (out[l.banca] ?? 0) + l.n;
  }
  return out;
}

/** Questões por concurso, ignorando o filtro de concurso e respeitando banca e matérias marcadas. */
export function contagemPorConcurso(catalogo: readonly LinhaCatalogo[], materias: readonly MateriaGeral[], f: FiltroSimulado): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of catalogo) {
    out[l.concurso] ??= 0;
    if (!passaFiltros(l, f, { concurso: true })) continue;
    if (materias.some((m) => contaNaMateria(l, m))) out[l.concurso] = (out[l.concurso] ?? 0) + l.n;
  }
  return out;
}

/** Total de questões que atendem a todos os filtros e a pelo menos uma das matérias marcadas (cada questão conta uma vez). */
export function totalDisponivel(catalogo: readonly LinhaCatalogo[], materias: readonly MateriaGeral[], f: FiltroSimulado): number {
  let t = 0;
  for (const l of catalogo) if (passaFiltros(l, f) && materias.some((m) => contaNaMateria(l, m))) t += l.n;
  return t;
}

/** Quantas questões existem no outro formato com os mesmos filtros (para sugerir a troca quando o escolhido está vazio). */
export function totalNoOutroFormato(catalogo: readonly LinhaCatalogo[], materias: readonly MateriaGeral[], f: FiltroSimulado): { formato: FormatoSimulado; total: number } {
  const outro: FormatoSimulado = f.formato === "multipla" ? "certo_errado" : "multipla";
  return { formato: outro, total: totalDisponivel(catalogo, materias, { ...f, formato: outro }) };
}

/** Agrega linhas soltas (uma por questão) no catálogo enxuto. */
export function agregarCatalogo(linhas: ReadonlyArray<Omit<LinhaCatalogo, "n">>): LinhaCatalogo[] {
  const m = new Map<string, LinhaCatalogo>();
  for (const l of linhas) {
    const k = `${l.concurso}|${l.banca}|${l.ano}|${l.formato}|${l.chave}`;
    const atual = m.get(k);
    if (atual) atual.n += 1;
    else m.set(k, { ...l, n: 1 });
  }
  return [...m.values()].sort((a, b) => (a.concurso + a.chave).localeCompare(b.concurso + b.chave));
}
