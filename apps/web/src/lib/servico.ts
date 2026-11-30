import { corrigir, gerarRelatorio, gerarRelatorioAcumulado, montarSimulado, pesosDoEdital, pontuacaoDoEdital, selecionar } from "@concurso/engine";
import type { Letra, PoliticaElegibilidade, Relatorio } from "@concurso/engine";
import { chavesDaMateria } from "./materias.ts";
import { ErroDeNegocio, LIMITE_REGISTRO_RESUMO, LIMITE_REGISTRO_TITULO, LIMITE_REPORTE_TEXTO, MOTIVOS_REPORTE, TIPOS_PUBLICAVEIS } from "./tipos.ts";
import type { CorrecaoEntrada, MotivoReporte, TipoRegistro, Repositorio, RepositorioAdmin, ResolucaoReporte, RespostaEntrada, ResultadoGravacao, ResultadoReporte, SimuladoParaTela } from "./tipos.ts";

export const TAMANHOS_PERMITIDOS = [5, 10, 20, 30, 50] as const;

export interface PedidoSimulado {
  concursoSlug: string;
  n: number;
  /** Id de disciplina do edital (ex.: "D07"); vazio = todas. Mantido por compatibilidade: a tela agora manda `materia`. */
  disciplina?: string;
  /** Slug da matéria canônica (ex.: "direito-penal"); vale as disciplinas deste concurso ligadas a ela. Tem prioridade sobre `disciplina`. */
  materia?: string;
  priorizarFracos?: boolean;
}

/** Reforço: o que o aluno já errou vira "fraqueza" por item do edital (0 domina, 1 fraco), via relatório acumulado. */
export function fracosDoRelatorio(r: Relatorio): Record<string, number> {
  const foco: Record<string, number> = {};
  for (const a of r.porAssunto) {
    if (a.nivel === "critico" || a.nivel === "atencao") foco[a.itemId] = Math.round((1 - a.taxaSuavizada) * 1000) / 1000;
  }
  return foco;
}

export async function criarSimulado(
  repo: Repositorio,
  usuarioId: string,
  pedido: PedidoSimulado,
  politica: PoliticaElegibilidade,
  contexto: { agora: () => Date; novoId: () => string; aleatorio: () => string },
): Promise<string> {
  if (!(TAMANHOS_PERMITIDOS as readonly number[]).includes(pedido.n)) throw new ErroDeNegocio("Escolha uma quantidade de questões válida.");
  const edital = await repo.obterEdital(pedido.concursoSlug);
  if (!edital) throw new ErroDeNegocio("Concurso não encontrado.");

  const [pool, vistas, sessoes] = await Promise.all([
    repo.carregarPool(pedido.concursoSlug),
    repo.vistasDoUsuario(usuarioId, pedido.concursoSlug),
    pedido.priorizarFracos ? repo.sessoesFinalizadas(usuarioId, pedido.concursoSlug) : Promise.resolve([]),
  ]);
  const foco = sessoes.length > 0 ? fracosDoRelatorio(gerarRelatorioAcumulado(sessoes, { edital })) : undefined;

  // Matéria canônica: vira as disciplinas deste concurso ligadas a ela (tabelas materia/disciplina_materia).
  let disciplinasAlvo: string[] | undefined = pedido.disciplina ? [pedido.disciplina] : undefined;
  let materia: { slug: string; nome: string } | null = null;
  if (pedido.materia) {
    const m = (await repo.materiasDoConcurso(pedido.concursoSlug)).find((x) => x.slug === pedido.materia);
    if (!m) throw new ErroDeNegocio("Essa matéria não é cobrada neste concurso. Escolha outra na lista.");
    materia = { slug: m.slug, nome: m.nome };
    disciplinasAlvo = m.disciplinas;
  }
  // A prova pode ter disciplinas agrupadas (ex.: "D07+D08"): vale toda chave que contenha uma das disciplinas escolhidas.
  const chaves = disciplinasAlvo ? chavesDaMateria(pool, disciplinasAlvo) : undefined;

  const seed = `${usuarioId}:${contexto.agora().toISOString()}:${contexto.aleatorio()}`;
  const sel = selecionar(pool, {
    n: pedido.n,
    seed,
    politica,
    pesos: pesosDoEdital(edital, new Set(pool.flatMap((q) => q.classificacao.disciplinaIds ?? (q.classificacao.disciplinaId ? [q.classificacao.disciplinaId] : [])))),
    vistas,
    ...(foco ? { foco } : {}),
    ...(chaves ? { disciplinas: chaves } : {}),
  });
  if (sel.questoes.length === 0) {
    throw new ErroDeNegocio(
      "Ainda não há questões liberadas para este concurso. Estamos validando o conteúdo; volte em breve.",
    );
  }
  const simulado = montarSimulado(sel.questoes, {
    id: contexto.novoId(),
    seed,
    criadoEm: contexto.agora().toISOString(),
    embaralharAlternativas: true,
    embaralharQuestoes: false,
  });
  await repo.criarSimulado(usuarioId, pedido.concursoSlug, simulado, {
    // O banco aceita os modos misto/disciplina/revisao: simulado por matéria (dentro do concurso) é gravado como "disciplina".
    modo: disciplinasAlvo ? "disciplina" : "misto",
    config: {
      n: pedido.n,
      disciplina: materia ? null : (pedido.disciplina ?? null),
      materia: materia?.slug ?? null,
      ...(materia ? { materiaNome: materia.nome, disciplinas: disciplinasAlvo } : {}),
      priorizarFracos: !!pedido.priorizarFracos,
      avisos: sel.avisos,
    },
  });
  return simulado.id;
}

export async function simuladoParaProva(repo: Repositorio, usuarioId: string, id: string): Promise<SimuladoParaTela | null> {
  const sim = await repo.obterSimuladoParaProva(usuarioId, id);
  if (!sim) return null;
  const p = pontuacaoDoEdital((await repo.obterEdital(sim.concursoSlug))?.prova);
  return { ...sim, pontuacao: { acerto: p.acerto, erro: p.erro } };
}

export async function registrarResposta(repo: Repositorio, usuarioId: string, id: string, r: RespostaEntrada): Promise<ResultadoGravacao> {
  if (r.letra !== null && !["A", "B", "C", "D", "E"].includes(r.letra)) return "posicao_invalida";
  if (r.tempoMs !== undefined && (!Number.isFinite(r.tempoMs) || r.tempoMs < 0 || r.tempoMs > 6 * 60 * 60 * 1000)) {
    return repo.gravarResposta(usuarioId, id, { posicao: r.posicao, letra: r.letra, chute: r.chute ?? false });
  }
  return repo.gravarResposta(usuarioId, id, r);
}

/** Corrige no servidor e grava resultado + relatório. Idempotente: finalizar de novo devolve o que já existe. */
export async function finalizarSimulado(repo: Repositorio, usuarioId: string, id: string): Promise<Relatorio> {
  const existente = await repo.obterRelatorio(usuarioId, id);
  if (existente) return existente;
  const completo = await repo.carregarSimuladoCompleto(usuarioId, id);
  if (!completo) throw new ErroDeNegocio("Simulado não encontrado.");
  const edital = await repo.obterEdital(completo.concursoSlug);
  const opc = edital ? { edital } : {};
  const pontuacao = pontuacaoDoEdital(edital?.prova);
  const correcao = corrigir(completo.simulado, completo.respostas, pontuacao);
  const relatorio = gerarRelatorio(completo.simulado, completo.respostas, { ...opc, pontuacao });
  await repo.finalizar(usuarioId, id, correcao, relatorio);
  return relatorio;
}

export async function relatorioDoSimulado(repo: Repositorio, usuarioId: string, id: string): Promise<Relatorio | null> {
  return repo.obterRelatorio(usuarioId, id);
}

/** Panorama do aluno em um concurso: relatório acumulado de todos os simulados finalizados (null se não há nenhum). */
export async function panorama(repo: Repositorio, usuarioId: string, slug: string): Promise<Relatorio | null> {
  const sessoes = await repo.sessoesFinalizadas(usuarioId, slug);
  if (sessoes.length === 0) return null;
  const edital = await repo.obterEdital(slug);
  return gerarRelatorioAcumulado(sessoes, edital ? { edital, pontuacao: pontuacaoDoEdital(edital.prova) } : {});
}

/**
 * Reporte do aluno: valida a entrada e grava. A questão é derivada do próprio simulado (o cliente só diz a posição e,
 * se quiser, a letra que viu); versão, ordem exibida e alternativa marcada são lidas no banco, nunca do navegador.
 */
export async function reportarQuestao(repo: Repositorio, usuarioId: string, simuladoId: string, posicao: number, motivo: string, texto: string, letra = ""): Promise<ResultadoReporte> {
  if (!(MOTIVOS_REPORTE as readonly string[]).includes(motivo)) throw new ErroDeNegocio("Escolha o motivo do reporte.");
  const limpo = texto.trim();
  if (limpo.length > LIMITE_REPORTE_TEXTO) throw new ErroDeNegocio(`Descreva em até ${LIMITE_REPORTE_TEXTO} caracteres.`);
  if (motivo === "outro" && limpo.length < 5) throw new ErroDeNegocio("Em \"Outro problema\", conte em poucas palavras o que você viu.");
  if (letra !== "" && !["A", "B", "C", "D", "E"].includes(letra)) throw new ErroDeNegocio("Escolha uma das alternativas da questão, ou deixe em branco.");
  if (!Number.isInteger(posicao) || posicao < 1) return "posicao_invalida";
  return repo.reportarQuestao(usuarioId, simuladoId, posicao, motivo as MotivoReporte, limpo === "" ? null : limpo, letra === "" ? null : (letra as Letra));
}

function textoOpcional(t: string | null | undefined, nome: string): string | null {
  const x = (t ?? "").trim();
  if (x === "") return null;
  if (x.length < 3) throw new ErroDeNegocio(`${nome}: escreva pelo menos algumas palavras, ou deixe em branco.`);
  if (x.length > LIMITE_REPORTE_TEXTO) throw new ErroDeNegocio(`${nome}: até ${LIMITE_REPORTE_TEXTO} caracteres.`);
  return x;
}

function validarId(id: number) {
  if (!Number.isInteger(id) || id < 1) throw new ErroDeNegocio("Reporte inválido.");
}

/**
 * Resolução sem mudar o conteúdo: manter (improcedente) ou retirar (procedente). A justificativa é a nota interna, obrigatória.
 * A resposta ao aluno é opcional: sem ela, quem reportou lê um texto padrão.
 */
export async function resolverReporte(repo: RepositorioAdmin, adminId: string, id: number, resolucao: string, justificativa: string, respostaAluno = ""): Promise<number> {
  if (resolucao !== "justificado" && resolucao !== "questao_retirada") throw new ErroDeNegocio("Escolha: manter a questão com justificativa ou retirá-la.");
  const j = justificativa.trim();
  if (j.length < 3) throw new ErroDeNegocio("Escreva a justificativa (pelo menos algumas palavras).");
  if (j.length > LIMITE_REPORTE_TEXTO) throw new ErroDeNegocio(`A justificativa pode ter até ${LIMITE_REPORTE_TEXTO} caracteres.`);
  validarId(id);
  return repo.resolverReporte(id, adminId, resolucao, j, textoOpcional(respostaAluno, "Resposta ao aluno"));
}

export async function iniciarAnalise(repo: RepositorioAdmin, adminId: string, id: number): Promise<number> {
  validarId(id);
  return repo.iniciarAnalise(id, adminId);
}

/**
 * Correção a partir de um reporte procedente. Mesmo número de alternativas da versão atual (a ordem embaralhada dos
 * simulados já feitos continua valendo); gabarito obrigatório, a não ser que a questão seja anulada.
 */
export async function corrigirQuestao(repo: RepositorioAdmin, adminId: string, id: number, entrada: CorrecaoEntrada, respostaAluno: string, nota = ""): Promise<number> {
  validarId(id);
  const enunciado = entrada.enunciado.trim();
  if (enunciado === "") throw new ErroDeNegocio("O enunciado não pode ficar vazio.");
  const alternativas = entrada.alternativas.map((a) => a.trim());
  if (alternativas.length < 2 || alternativas.some((a) => a === "")) throw new ErroDeNegocio("Preencha todas as alternativas.");
  const anulada = !!entrada.anulada;
  const correta = entrada.correta;
  if (correta !== null && (!Number.isInteger(correta) || correta < 0 || correta >= alternativas.length)) throw new ErroDeNegocio("O gabarito precisa ser uma das alternativas.");
  if (!anulada && correta === null) throw new ErroDeNegocio("Escolha o gabarito, ou marque a questão como anulada.");
  const resposta = textoOpcional(respostaAluno, "Resposta ao aluno");
  if (!resposta) throw new ErroDeNegocio("Escreva a resposta ao aluno: ele vê essa mensagem nos reportes dele.");
  const limpo: CorrecaoEntrada = {
    enunciado,
    textoApoio: (entrada.textoApoio ?? "").trim() || null,
    alternativas,
    correta,
    anulada,
    comentario: (entrada.comentario ?? "").trim() || null,
  };
  return repo.corrigirQuestao(id, adminId, limpo, resposta, textoOpcional(nota, "Nota interna"));
}

/** Publica no registro de alterações (só administrador). Texto para o aluno: não colar enunciado, gabarito nem justificativas internas. */
export async function publicarRegistro(repo: RepositorioAdmin, adminId: string, tipo: string, titulo: string, resumo: string): Promise<void> {
  if (!(TIPOS_PUBLICAVEIS as readonly string[]).includes(tipo)) throw new ErroDeNegocio("Escolha o tipo da entrada: novidade, conteúdo ou correção.");
  const t = titulo.trim();
  const r = resumo.trim();
  if (t.length < 3) throw new ErroDeNegocio("Escreva um título com pelo menos 3 caracteres.");
  if (t.length > LIMITE_REGISTRO_TITULO) throw new ErroDeNegocio(`O título pode ter até ${LIMITE_REGISTRO_TITULO} caracteres.`);
  if (r.length > LIMITE_REGISTRO_RESUMO) throw new ErroDeNegocio(`O resumo pode ter até ${LIMITE_REGISTRO_RESUMO} caracteres.`);
  await repo.publicarRegistro(adminId, tipo as TipoRegistro, t, r === "" ? null : r);
}
