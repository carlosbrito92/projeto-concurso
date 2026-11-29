import type { Aviso } from "@concurso/engine";

export const CODIGO_CORRIGIDA = "corrigida_revisada";
export const CODIGO_CORRIGIDA_DEPOIS = "corrigida_depois";
export const TEXTO_CORRIGIDA = "Esta questão foi corrigida e revisada após um reporte de aluno.";
export const TEXTO_CORRIGIDA_DEPOIS = "Esta questão foi corrigida depois deste simulado. Sua nota não muda.";

/**
 * Selo da questão no simulado, a partir da versão que o aluno viu e das versões criadas por correção de reporte procedente.
 * versaoVista null = simulado anterior ao versionamento (vale como "antes de qualquer correção").
 * Reporte improcedente não cria versão e retirada não aparece em simulado novo, então nenhum dos dois gera selo.
 */
export function avisosDeVersao(versaoVista: number | null, versoesCorrecao: readonly number[]): Aviso[] {
  const out: Aviso[] = [];
  if (versaoVista !== null && versoesCorrecao.some((v) => v <= versaoVista)) out.push({ codigo: CODIGO_CORRIGIDA, nivel: "info", texto: TEXTO_CORRIGIDA });
  if (versoesCorrecao.some((v) => versaoVista === null || v > versaoVista)) out.push({ codigo: CODIGO_CORRIGIDA_DEPOIS, nivel: "atencao", texto: TEXTO_CORRIGIDA_DEPOIS });
  return out;
}
