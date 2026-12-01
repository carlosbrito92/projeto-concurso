import type { Correcao, Edital, ItemCliente, Letra, PoliticaElegibilidade, Questao, Relatorio, Resposta, Sessao, Simulado } from "@concurso/engine";
import type { LinhaCatalogo } from "./filtro-simulado.ts";
import type { ConfigModelo, ModeloSalvo } from "./modelos.ts";

export type StatusSimulado = "em_andamento" | "finalizado" | "abandonado";

export interface ConcursoResumo {
  slug: string;
  /** Identificador da área (ver lib/areas.ts). */
  area: string;
  uf: string;
  orgao: string;
  banca: string;
  cargo: string;
  ano: number;
  edital: string;
  totalQuestoes: number;
}

/**
 * Matéria canônica (igual entre concursos) e as disciplinas DESTE concurso que contam nela.
 * Fonte: conteudo/materias.json, carregado nas tabelas `materia` e `disciplina_materia`.
 */
export interface MateriaDoConcurso {
  slug: string;
  nome: string;
  /** Ids das disciplinas do edital (ex.: ["D07"]); uma disciplina pode contar em mais de uma matéria. */
  disciplinas: string[];
}

/** Matéria canônica com as disciplinas de TODOS os concursos que contam nela (chave = slug do concurso). */
export interface MateriaGeral {
  slug: string;
  nome: string;
  concursos: Record<string, string[]>;
}

export interface SimuladoResumo {
  id: string;
  /** null = simulado por matéria entre concursos (ver materiaSlug). */
  concursoSlug: string | null;
  materiaSlug: string | null;
  status: StatusSimulado;
  modo: string;
  criadoEm: string;
  finalizadoEm: string | null;
  total: number;
  acertos: number | null;
  /** Questões com resposta marcada (só preenchido para simulado em andamento). */
  respondidas?: number;
  /** Nomes das matérias de um simulado por matéria (modo "materia"); vem do config do simulado. */
  materiasNomes?: string[];
}

export interface RespostaSalva {
  letra: Letra | null;
  tempoMs: number | null;
  chute: boolean;
}

/** O que a tela da prova recebe: itens SEM gabarito + respostas já salvas. */
export interface SimuladoParaProva {
  id: string;
  concursoSlug: string | null;
  materiaSlug: string | null;
  /** Pedido gravado com o simulado (servidor). Não repassar ao navegador. */
  config: Record<string, unknown>;
  status: StatusSimulado;
  itens: ItemCliente[];
  respostas: Record<number, RespostaSalva>;
}

/** O que a tela da prova usa: o simulado (sem gabarito) + a regra de pontuação do concurso (para avisar do desconto por erro). */
export interface SimuladoParaTela extends Omit<SimuladoParaProva, "config"> {
  pontuacao: { acerto: number; erro: number };
}

export interface RespostaEntrada {
  posicao: number;
  letra: Letra | null;
  tempoMs?: number;
  chute?: boolean;
}

export interface SimuladoCompleto {
  simulado: Simulado;
  concursoSlug: string | null;
  materiaSlug: string | null;
  config: Record<string, unknown>;
  status: StatusSimulado;
  respostas: Resposta[];
}

export type ResultadoGravacao = "ok" | "finalizado" | "inexistente" | "posicao_invalida";

export const MOTIVOS_REPORTE = ["gabarito", "enunciado", "assunto", "vigencia", "imagem", "outro"] as const;
export type MotivoReporte = (typeof MOTIVOS_REPORTE)[number];
export const ROTULO_MOTIVO: Record<MotivoReporte, string> = {
  gabarito: "O gabarito parece errado",
  enunciado: "Erro ou ambiguidade no enunciado ou nas alternativas",
  assunto: "O assunto (item do edital) parece errado",
  vigencia: "A lei citada mudou ou não está vigente",
  imagem: "Imagem ou tabela ausente ou ilegível",
  outro: "Outro problema",
};
export const LIMITE_REPORTE_TEXTO = 2000;
/** Máximo de reportes por aluno nas últimas 24 horas (barra abuso sem atrapalhar uso normal). */
export const LIMITE_REPORTES_DIA = 20;

export type ResultadoReporte = "ok" | "ja_reportado" | "limite" | "inexistente" | "posicao_invalida";

export const STATUS_REPORTE = ["aberto", "em_analise", "procedente", "improcedente"] as const;
export type StatusReporte = (typeof STATUS_REPORTE)[number];
export const ROTULO_STATUS_REPORTE: Record<StatusReporte, string> = { aberto: "Na fila", em_analise: "Em análise", procedente: "Procedente", improcedente: "Improcedente" };

/** Decisões possíveis. "justificado" e "questao_retirada" passam por resolver_reporte; corrigida e anulada, por corrigir_questao. */
export type ResolucaoReporte = "justificado" | "questao_retirada" | "questao_corrigida" | "questao_anulada";
export const ROTULO_RESOLUCAO: Record<ResolucaoReporte, string> = {
  justificado: "justificado (questão mantida)",
  questao_retirada: "questão retirada",
  questao_corrigida: "questão corrigida",
  questao_anulada: "questão anulada",
};

/** Conteúdo versionado da questão, como o administrador edita ao corrigir. `correta` é o índice original (0 = primeira alternativa). */
export interface ConteudoQuestao {
  tipo: string;
  enunciado: string;
  textoApoio: string | null;
  alternativas: string[];
  correta: number | null;
  anulada: boolean;
  comentario: string | null;
}
export type CorrecaoEntrada = Omit<ConteudoQuestao, "tipo">;

/** Visão do administrador. Não inclui quem reportou: o conteúdo do reporte basta para decidir. */
export interface ReporteAdmin {
  id: number;
  questaoId: string;
  motivo: MotivoReporte;
  texto: string | null;
  criadoEm: string;
  status: StatusReporte;
  analiseEm: string | null;
  resolvidoEm: string | null;
  resolucao: ResolucaoReporte | null;
  justificativa: string | null;
  resolvidoPor: string | null;
  respostaAluno: string | null;
  /** Versão que o aluno viu (null: reporte anterior ao versionamento). */
  versaoVista: number | null;
  versaoCorrigida: number | null;
  /** Letra que o aluno viu e o índice original correspondente (as alternativas são embaralhadas por simulado). */
  reportada: { letra: Letra; indiceOriginal: number } | null;
  /** Alternativa que o aluno marcou, em índice original. */
  marcadaIndice: number | null;
  questao: { concursoSlug: string; numeroNaProva: number | null; banca: string | null; ano: number | null; disciplina: string; status: string; enunciado: string; versaoAtual: number; conteudo: ConteudoQuestao | null } | null;
}

/** O que o aluno vê dos próprios reportes: status e a resposta escrita para ele (nunca a nota interna nem o revisor). */
export interface ReporteAluno {
  id: number;
  criadoEm: string;
  motivo: MotivoReporte;
  status: StatusReporte;
  resolvidoEm: string | null;
  respostaAluno: string | null;
  questao: { concursoSlug: string; numeroNaProva: number | null; banca: string | null; ano: number | null } | null;
}

/** Questão do simulado que foi corrigida depois que o aluno a viu (para o aviso no resultado). Alternativas na ordem em que o aluno as viu. */
export interface CorrecaoPosterior {
  posicao: number;
  versaoVista: number | null;
  versaoAtual: number;
  anulada: boolean;
  enunciado: string;
  textoApoio: string | null;
  alternativas: Array<{ letra: Letra; texto: string }>;
}

export interface QuestaoAdmin {
  id: string;
  concursoSlug: string;
  numeroNaProva: number | null;
  banca: string | null;
  ano: number | null;
  disciplina: string;
  assunto: string | null;
  status: string;
  direitos: string;
  revisao: string;
  anulada: boolean;
  enunciado: string;
  alternativas: string[];
  /** Letra do gabarito (o administrador vê). */
  correta: Letra | null;
  reportesAbertos: number;
  reportesTotal: number;
}

export interface FiltroQuestoesAdmin {
  concurso?: string;
  status?: string;
  busca?: string;
  soComReporteAberto?: boolean;
  pagina: number;
}
export const TAMANHO_PAGINA_ADMIN = 25;

export const TIPOS_REGISTRO = ["novidade", "conteudo", "correcao", "questao_retirada"] as const;
export type TipoRegistro = (typeof TIPOS_REGISTRO)[number];
export const ROTULO_TIPO_REGISTRO: Record<TipoRegistro, string> = { novidade: "Novidade", conteudo: "Conteúdo", correcao: "Correção", questao_retirada: "Questão retirada" };
/** "questao_retirada" é sempre automático (gerado ao retirar uma questão); o administrador publica os demais. */
export const TIPOS_PUBLICAVEIS = ["novidade", "conteudo", "correcao"] as const;
export const LIMITE_REGISTRO_TITULO = 120;
export const LIMITE_REGISTRO_RESUMO = 1000;

/** Entrada do registro de alterações: texto voltado ao aluno, somente leitura e imutável depois de publicada. */
export interface RegistroAlteracao {
  id: number;
  criadoEm: string;
  tipo: TipoRegistro;
  titulo: string;
  resumo: string | null;
  concursoSlug: string | null;
}

/** Operações do administrador. Só chamar depois de `exigirAdmin()` (ver lib/admin.ts). */
export interface RepositorioAdmin {
  listarReportes(estado: "abertos" | "resolvidos"): Promise<ReporteAdmin[]>;
  listarQuestoesAdmin(f: FiltroQuestoesAdmin): Promise<{ itens: QuestaoAdmin[]; total: number }>;
  /** Devolve quantos reportes foram fechados (0 = já estava resolvido). Retirar a questão fecha todos os reportes abertos dela. */
  resolverReporte(id: number, adminId: string, resolucao: "justificado" | "questao_retirada", justificativa: string, respostaAluno: string | null): Promise<number>;
  /** Aberto vira em análise. Devolve 1 se mudou, 0 se já não estava aberto. */
  iniciarAnalise(id: number, adminId: string): Promise<number>;
  /** Grava a versão nova da questão, fecha o reporte como procedente e publica no registro. Devolve a versão nova (0 = reporte já resolvido). */
  corrigirQuestao(id: number, adminId: string, conteudo: CorrecaoEntrada, respostaAluno: string, nota: string | null): Promise<number>;
  /** Documento de auditoria (schemas/reporte-auditoria.schema.json). Null se o reporte não existe. */
  auditoriaReporte(id: number): Promise<Record<string, unknown> | null>;
  contagemReportesAbertos(): Promise<number>;
  /** Registro de alterações (mais recentes primeiro). O aluno lê o mesmo registro, pela política de leitura. */
  listarRegistro(limite: number): Promise<RegistroAlteracao[]>;
  /** Só inclusão: entradas nunca são editadas nem apagadas. */
  publicarRegistro(adminId: string, tipo: TipoRegistro, titulo: string, resumo: string | null): Promise<void>;
}

/**
 * Acesso a dados. Todas as funções rodam NO SERVIDOR e recebem o usuário já autenticado.
 * Implementações: memória (demo/testes) e Supabase (RLS do aluno + chave de servidor para o que é do servidor).
 */
export interface Repositorio extends RepositorioAdmin {
  listarConcursos(): Promise<ConcursoResumo[]>;
  obterEdital(slug: string): Promise<Edital | null>;
  /** Todas as matérias canônicas, na ordem da tabela `materia`, com as disciplinas de cada concurso ligadas a elas. */
  listarMaterias(): Promise<MateriaGeral[]>;
  /** Matérias canônicas com questão possível neste concurso, na ordem da tabela `materia`. Vazio se o concurso não tem mapeamento. */
  materiasDoConcurso(slug: string): Promise<MateriaDoConcurso[]>;
  /** Servidor: banco de questões COM gabarito. Nunca devolver ao navegador. */
  carregarPool(slug: string): Promise<Questao[]>;
  /** Questões que a política deixa chegar ao aluno, agregadas por concurso, banca, ano, formato e disciplina (sem texto nem gabarito). */
  catalogoQuestoes(politica: PoliticaElegibilidade): Promise<LinhaCatalogo[]>;
  /** Modelos de simulado salvos pelo aluno (filtros), do mais antigo ao mais novo. */
  listarModelos(usuarioId: string): Promise<ModeloSalvo[]>;
  /** Salva um modelo (config já validada). Lança ErroDeNegocio se o nome já existe ou se passou do limite. */
  salvarModelo(usuarioId: string, nome: string, config: ConfigModelo): Promise<ModeloSalvo>;
  /** Apaga um modelo do próprio aluno; false se não existe (ou não é dele). */
  apagarModelo(usuarioId: string, id: string): Promise<boolean>;
  /** Quantas vezes o aluno viu cada questão; sem slug, em todos os simulados dele (inclusive por matéria). */
  vistasDoUsuario(usuarioId: string, slug?: string): Promise<Record<string, number>>;
  /** concursoSlug null exige meta.materiaSlug (modo "materia", simulado entre concursos). */
  criarSimulado(usuarioId: string, concursoSlug: string | null, simulado: Simulado, meta: { modo: string; config: Record<string, unknown>; materiaSlug?: string | null }): Promise<void>;
  listarSimulados(usuarioId: string, slug?: string): Promise<SimuladoResumo[]>;
  obterSimuladoParaProva(usuarioId: string, id: string): Promise<SimuladoParaProva | null>;
  gravarResposta(usuarioId: string, id: string, r: RespostaEntrada): Promise<ResultadoGravacao>;
  /** Servidor: simulado com snapshots (gabarito) para corrigir. */
  carregarSimuladoCompleto(usuarioId: string, id: string): Promise<SimuladoCompleto | null>;
  finalizar(usuarioId: string, id: string, correcao: Correcao, relatorio: Relatorio): Promise<void>;
  obterRelatorio(usuarioId: string, id: string): Promise<Relatorio | null>;
  sessoesFinalizadas(usuarioId: string, slug: string): Promise<Sessao[]>;
  /** O aluno reporta problema numa questão DO PRÓPRIO simulado (a questão é derivada do simulado, nunca informada pelo cliente). */
  reportarQuestao(usuarioId: string, simuladoId: string, posicao: number, motivo: MotivoReporte, texto: string | null, letra: Letra | null): Promise<ResultadoReporte>;
  /** Reportes do próprio aluno, mais recentes primeiro. */
  meusReportes(usuarioId: string): Promise<ReporteAluno[]>;
  /** Questões deste simulado (do próprio aluno) corrigidas depois que ele as viu. */
  correcoesPosteriores(usuarioId: string, simuladoId: string): Promise<CorrecaoPosterior[]>;
}

/** Erro cuja mensagem pode ser mostrada ao aluno. */
export class ErroDeNegocio extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroDeNegocio";
  }
}

/**
 * `instanceof ErroDeNegocio` falha quando o erro nasce em outra cópia do módulo (o Next compila ações e repositório em camadas
 * separadas no desenvolvimento): a mensagem clara virava "não foi possível agora". Por isso as ações usam esta checagem pelo nome.
 */
export function ehErroDeNegocio(e: unknown): e is ErroDeNegocio {
  return e instanceof Error && e.name === "ErroDeNegocio";
}
