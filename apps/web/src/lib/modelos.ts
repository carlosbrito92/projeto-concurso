import { FORMATOS } from "./simulado-materia.ts";
import type { FormatoSimulado } from "./simulado-materia.ts";

/**
 * Modelos de simulado ("Meus modelos"): os filtros do seletor por banca e matérias que o aluno salva para refazer com um toque.
 * Guarda só filtros (nunca questão, gabarito nem resultado). A mesma validação roda no servidor (ações) e ao ler do banco.
 */
export const MAX_MODELOS = 20;
export const MAX_NOME_MODELO = 60;
const TAMANHOS = [5, 10, 20, 30, 50];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const BANCA = /^[A-Za-z0-9 -]{1,40}$/;

export interface ConfigModelo {
  materias: string[];
  /** Vazio = todas as bancas. */
  bancas: string[];
  /** Vazio = todos os concursos. */
  concursos: string[];
  formato: FormatoSimulado;
  n: number;
  ano: number | null;
}

export interface ModeloSalvo {
  id: string;
  nome: string;
  config: ConfigModelo;
  criadoEm: string;
}

export type Validado<T> = { ok: true; valor: T } | { ok: false; erro: string };

export function validarNomeModelo(nome: unknown): Validado<string> {
  const t = typeof nome === "string" ? nome.replace(/\s+/g, " ").trim() : "";
  if (t.length === 0) return { ok: false, erro: "Dê um nome ao modelo." };
  if (t.length > MAX_NOME_MODELO) return { ok: false, erro: `O nome pode ter no máximo ${MAX_NOME_MODELO} caracteres.` };
  return { ok: true, valor: t };
}

const lista = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]) : null);

/** Aceita o que veio do navegador ou do banco e devolve a configuração limpa, ou o motivo de recusa. */
export function validarConfigModelo(bruto: unknown): Validado<ConfigModelo> {
  if (typeof bruto !== "object" || bruto === null || Array.isArray(bruto)) return { ok: false, erro: "Modelo inválido." };
  const b = bruto as Record<string, unknown>;
  const materias = lista(b["materias"] ?? []);
  const bancas = lista(b["bancas"] ?? []);
  const concursos = lista(b["concursos"] ?? []);
  if (!materias || !bancas || !concursos) return { ok: false, erro: "Modelo inválido." };
  if (materias.length === 0) return { ok: false, erro: "Marque pelo menos uma matéria para salvar o modelo." };
  if (materias.length > 12 || materias.some((m) => !SLUG.test(m) || m.length > 80)) return { ok: false, erro: "Matérias inválidas no modelo." };
  if (bancas.length > 20 || bancas.some((x) => !BANCA.test(x))) return { ok: false, erro: "Bancas inválidas no modelo." };
  if (concursos.length > 50 || concursos.some((c) => !/^[a-z0-9-]{1,80}$/.test(c))) return { ok: false, erro: "Concursos inválidos no modelo." };
  const formato = (b["formato"] ?? "multipla") as FormatoSimulado;
  if (!FORMATOS.includes(formato)) return { ok: false, erro: "Formato inválido no modelo." };
  const n = Number(b["n"] ?? 10);
  if (!TAMANHOS.includes(n)) return { ok: false, erro: "Quantidade de questões inválida no modelo." };
  const anoBruto = b["ano"];
  const ano = anoBruto === undefined || anoBruto === null || anoBruto === "" ? null : Number(anoBruto);
  if (ano !== null && !(Number.isInteger(ano) && ano >= 1900 && ano <= 2099)) return { ok: false, erro: "Ano inválido no modelo." };
  return { ok: true, valor: { materias: [...new Set(materias)], bancas: [...new Set(bancas)], concursos: [...new Set(concursos)], formato, n, ano } };
}

/** Forma que vai para a coluna `config` (só as chaves que a tabela aceita; `ano` só quando existe). */
export function configParaBanco(c: ConfigModelo): Record<string, unknown> {
  return { materias: c.materias, bancas: c.bancas, concursos: c.concursos, formato: c.formato, n: c.n, ...(c.ano !== null ? { ano: c.ano } : {}) };
}

/** Lê os dados do formulário "Salvar como modelo" (campos repetidos materias, bancas, concursos). */
export function configDoFormulario(dados: FormData): unknown {
  return {
    materias: dados.getAll("materias").map(String).filter((s) => s !== ""),
    bancas: dados.getAll("bancas").map(String).filter((s) => s !== ""),
    concursos: dados.getAll("concursos").map(String).filter((s) => s !== ""),
    formato: String(dados.get("formato") ?? "multipla"),
    n: Number(dados.get("n") ?? 10),
    ano: String(dados.get("ano") ?? ""),
  };
}

export interface Disponiveis {
  materias: ReadonlySet<string>;
  concursos: ReadonlySet<string>;
}

/**
 * Ajusta um modelo antigo ao que existe hoje: matérias e concursos que sumiram saem do modelo (e são contados para a tela
 * avisar). Modelo sem nenhuma matéria que ainda exista não pode ser usado.
 */
export function ajustarAoCatalogo(c: ConfigModelo, d: Disponiveis): { config: ConfigModelo; descartadas: number; usavel: boolean } {
  const materias = c.materias.filter((m) => d.materias.has(m));
  const concursos = c.concursos.filter((x) => d.concursos.has(x));
  const descartadas = c.materias.length - materias.length + (c.concursos.length - concursos.length);
  return { config: { ...c, materias, concursos }, descartadas, usavel: materias.length > 0 };
}

/** Linha de resumo do modelo para a lista ("Direito Penal, Informática · FGV · 10 questões · desde 2020"). */
export function resumoDoModelo(c: ConfigModelo, nomeMateria: (slug: string) => string): string {
  const nomes = c.materias.map(nomeMateria);
  const materias = nomes.length <= 3 ? nomes.join(", ") : `${nomes.slice(0, 2).join(", ")} e mais ${nomes.length - 2}`;
  const partes = [materias, c.bancas.length > 0 ? c.bancas.join(", ") : "todas as bancas", c.formato === "certo_errado" ? "Certo ou Errado" : "múltipla escolha", `${c.n} questões`];
  if (c.concursos.length > 0) partes.push(`${c.concursos.length} ${c.concursos.length === 1 ? "concurso" : "concursos"}`);
  if (c.ano !== null) partes.push(`provas desde ${c.ano}`);
  return partes.join(" · ");
}
