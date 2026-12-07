/**
 * Disciplinas (grandes áreas) que agrupam as matérias no seletor do painel: Português, Matemática, Informática, Direito...
 * A matéria continua sendo a unidade do simulado (conteudo/materias.json); o grupo só organiza a lista e marca todas de uma vez.
 * Toda matéria de conteudo/materias.json precisa estar em exatamente um grupo (o teste `grupos-materias.test.ts` confere).
 */
export interface GrupoMaterias {
  slug: string;
  nome: string;
  materias: readonly string[];
}

export const GRUPOS_MATERIAS: readonly GrupoMaterias[] = [
  { slug: "portugues", nome: "Português", materias: ["lingua-portuguesa"] },
  { slug: "matematica", nome: "Matemática e raciocínio", materias: ["raciocinio-logico-matematico", "matematica-financeira", "matematica"] },
  { slug: "informatica", nome: "Informática", materias: ["informatica"] },
  {
    slug: "direito",
    nome: "Direito",
    materias: ["direito-constitucional", "direito-administrativo", "licitacoes-contratos", "legislacao-tributaria", "direito-penal", "direito-processual-penal", "legislacao-penal-extravagante", "direitos-humanos", "nocoes-direito-geral"],
  },
  {
    slug: "legislacao-especifica",
    nome: "Legislação do órgão e ética",
    materias: ["legislacao-etica-administracao-publica", "legislacao-sistema-cfc-crc", "legislacao-aplicada-contabilidade", "lei-organica-pcmg", "legislacao-estadual-maranhao"],
  },
  { slug: "contabilidade", nome: "Contabilidade e auditoria", materias: ["contabilidade-geral", "contabilidade-publica", "auditoria", "controladoria"] },
  { slug: "gestao", nome: "Gestão, regulação e proteção de dados", materias: ["nocoes-administracao", "gestao-regulacao-protecao-dados"] },
  { slug: "seguranca-publica", nome: "Segurança pública e perícia", materias: ["medicina-legal", "criminologia"] },
  { slug: "gerais", nome: "Conhecimentos gerais", materias: ["atualidades", "geografia-historia-amazonas"] },
  { slug: "ensino-medio", nome: "Ensino médio (Enem)", materias: ["linguagens-codigos", "lingua-inglesa", "lingua-espanhola", "ciencias-humanas", "ciencias-natureza"] },
];

/** Matérias que ainda não estão em nenhum grupo (a tela as mostra em "Outras" para nada sumir). */
export function materiasSemGrupo(slugs: readonly string[]): string[] {
  const dentro = new Set(GRUPOS_MATERIAS.flatMap((g) => g.materias));
  return slugs.filter((s) => !dentro.has(s));
}
