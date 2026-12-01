import type { PoliticaElegibilidade } from "@concurso/engine";
import type { LinhaCatalogo } from "./filtro-simulado.ts";
import type { Repositorio } from "./tipos.ts";

/**
 * Catálogo de questões elegíveis para os números do seletor. Muda só quando entra conteúdo novo, então um minuto de cache
 * por instância evita reler o banco a cada abertura do painel. Não guarda nada do aluno.
 */
const TTL_MS = 60_000;
let guardado: { chave: string; em: number; linhas: LinhaCatalogo[] } | null = null;

export async function catalogoCacheado(repo: Repositorio, politica: PoliticaElegibilidade, agora: () => number = Date.now): Promise<LinhaCatalogo[]> {
  const chave = JSON.stringify(politica);
  if (guardado && guardado.chave === chave && agora() - guardado.em < TTL_MS) return guardado.linhas;
  const linhas = await repo.catalogoQuestoes(politica);
  guardado = { chave, em: agora(), linhas };
  return linhas;
}

/** Só para testes. */
export function limparCatalogoCache(): void {
  guardado = null;
}
