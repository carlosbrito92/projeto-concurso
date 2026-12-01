import type { SimuladoResumo } from "./tipos.ts";

export interface Retomada {
  id: string;
  concursoSlug: string | null;
  materiaSlug: string | null;
  materiasNomes: string[];
  respondidas: number;
  total: number;
  restantes: number;
  criadoEm: string;
}

/** Simulados em andamento do aluno, do mais recente ao mais antigo, para o cartão "Continuar de onde parou". */
export function simuladosParaRetomar(resumos: readonly SimuladoResumo[], limite = 3): Retomada[] {
  return resumos
    .filter((s) => s.status === "em_andamento" && s.total > 0)
    .sort((a, b) => (a.criadoEm < b.criadoEm ? 1 : -1))
    .slice(0, limite)
    .map((s) => {
      const respondidas = Math.min(s.respondidas ?? 0, s.total);
      return { id: s.id, concursoSlug: s.concursoSlug, materiaSlug: s.materiaSlug, materiasNomes: s.materiasNomes ?? [], respondidas, total: s.total, restantes: s.total - respondidas, criadoEm: s.criadoEm };
    });
}
