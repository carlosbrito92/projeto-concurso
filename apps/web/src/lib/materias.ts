import { chaveDisciplina } from "@concurso/engine";
import type { Questao } from "@concurso/engine";
import type { MateriaDoConcurso, MateriaGeral } from "./tipos.ts";

/** Uma matéria como está em conteudo/materias.json (todas as ligações, de todos os concursos). */
export interface MateriaJson {
  slug: string;
  nome: string;
  ordem: number;
  disciplinas: Record<string, string[]>;
}

export const SLUG_MATERIA = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Junta as matérias com as ligações de um concurso (linhas das tabelas `materia` e `disciplina_materia`, ou o JSON).
 * Só entram matérias com pelo menos uma disciplina no concurso; ordem da matéria, depois nome.
 */
export function materiasDoConcurso(
  materias: ReadonlyArray<{ slug: string; nome: string; ordem: number }>,
  ligacoes: ReadonlyArray<{ disciplina_id: string; materia_slug: string }>,
): MateriaDoConcurso[] {
  const porMateria = new Map<string, Set<string>>();
  for (const l of ligacoes) {
    const s = porMateria.get(l.materia_slug) ?? new Set<string>();
    s.add(l.disciplina_id);
    porMateria.set(l.materia_slug, s);
  }
  return [...materias]
    .filter((m) => porMateria.has(m.slug))
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((m) => ({ slug: m.slug, nome: m.nome, disciplinas: [...(porMateria.get(m.slug) ?? [])].sort() }));
}

/** Todas as matérias, na ordem da tabela, com as disciplinas de cada concurso (linhas de `materia` e `disciplina_materia`). */
export function materiasGerais(
  materias: ReadonlyArray<{ slug: string; nome: string; ordem: number }>,
  ligacoes: ReadonlyArray<{ concurso_slug: string; disciplina_id: string; materia_slug: string }>,
): MateriaGeral[] {
  return [...materias]
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((m) => {
      const concursos: Record<string, string[]> = {};
      for (const l of ligacoes) if (l.materia_slug === m.slug) (concursos[l.concurso_slug] ??= []).push(l.disciplina_id);
      for (const k of Object.keys(concursos)) concursos[k] = [...new Set(concursos[k])].sort();
      return { slug: m.slug, nome: m.nome, concursos };
    });
}

/** Mesmo resultado a partir do conteudo/materias.json (demonstração e testes). */
export function materiasDoJson(materias: readonly MateriaJson[], concursoSlug: string): MateriaDoConcurso[] {
  const ligacoes = materias.flatMap((m) => (m.disciplinas[concursoSlug] ?? []).map((d) => ({ disciplina_id: d, materia_slug: m.slug })));
  return materiasDoConcurso(materias, ligacoes);
}

/**
 * Chaves de disciplina do pool (ex.: "D07", "D07+D08") que pertencem à matéria. Questão agrupada em várias disciplinas
 * entra se qualquer uma delas conta na matéria (ex.: penal e processual penal na mesma questão entram nas duas).
 */
export function chavesDaMateria(pool: readonly Questao[], disciplinas: readonly string[]): string[] {
  const alvo = new Set(disciplinas);
  return [...new Set(pool.map(chaveDisciplina).filter((k) => k.split("+").some((d) => alvo.has(d))))];
}
