import { corrigir, gerarProgresso, gerarRelatorio, gerarRelatorioAcumulado, montarSimulado, motivoDeExclusao, pesosDoEdital, pontuacaoDoEdital, questoesParaRever, selecionar } from "@concurso/engine";
import type { Edital, Letra, PoliticaElegibilidade, Pontuacao, Progresso, Questao, Relatorio } from "@concurso/engine";
import { chavesDaMateria } from "./materias.ts";
import { validarConfigModelo, validarNomeModelo } from "./modelos.ts";
import type { ModeloSalvo } from "./modelos.ts";
import { chavePontuacao, comoMateria, editalDasMaterias, FORMATOS, formatoDa, paraSelecao, pontuacaoDoConfig, ROTULO_FORMATO } from "./simulado-materia.ts";
import type { FormatoSimulado } from "./simulado-materia.ts";
import { ErroDeNegocio, LIMITE_REGISTRO_RESUMO, LIMITE_REGISTRO_TITULO, LIMITE_REPORTE_TEXTO, MOTIVOS_REPORTE, TIPOS_PUBLICAVEIS } from "./tipos.ts";
import type { CorrecaoEntrada, MateriaGeral, MotivoReporte, TipoRegistro, Repositorio, RepositorioAdmin, ResolucaoReporte, RespostaEntrada, ResultadoGravacao, ResultadoReporte, SimuladoParaTela } from "./tipos.ts";

export const TAMANHOS_PERMITIDOS = [5, 10, 20, 30, 50] as const;

export interface PedidoSimulado {
  concursoSlug: string;
  n: number;
  /** Id de disciplina do edital (ex.: "D07"); vazio = todas. Mantido por compatibilidade: a tela agora manda `materia`. */
  disciplina?: string;
  /** Slug da matéria canônica (ex.: "direito-penal"); vale as disciplinas deste concurso ligadas a ela. Tem prioridade sobre `disciplina`. */
  materia?: string;
  priorizarFracos?: boolean;
  /** Treino de um ponto fraco: só questões deste item do edital (ou das que estão abaixo dele) ou desta disciplina. */
  treino?: { escopo: "assunto" | "disciplina"; id: string };
  /** Refazer o que errou: só as questões que o aluno errou (ou deixou em branco) da última vez em que apareceram. */
  refazerErros?: boolean;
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

  if (pedido.treino && pedido.refazerErros) throw new ErroDeNegocio("Escolha treinar um assunto ou refazer seus erros, não os dois ao mesmo tempo.");
  if (pedido.treino) {
    const { escopo, id } = pedido.treino;
    const existe = escopo === "assunto" ? edital.disciplinas.some((d) => d.itens.some((i) => i.id === id)) : id.split("+").every((x) => edital.disciplinas.some((d) => d.id === x));
    if (!existe) throw new ErroDeNegocio("Esse assunto não existe neste concurso. Volte ao painel e escolha de novo.");
  }

  const [pool, vistas, sessoes] = await Promise.all([
    repo.carregarPool(pedido.concursoSlug),
    repo.vistasDoUsuario(usuarioId, pedido.concursoSlug),
    pedido.priorizarFracos || pedido.refazerErros ? repo.sessoesFinalizadas(usuarioId, pedido.concursoSlug) : Promise.resolve([]),
  ]);
  const foco = pedido.priorizarFracos && sessoes.length > 0 ? fracosDoRelatorio(gerarRelatorioAcumulado(sessoes, { edital })) : undefined;
  let idsParaRever: string[] | undefined;
  if (pedido.refazerErros) {
    idsParaRever = questoesParaRever(sessoes).map((x) => x.questaoId);
    if (idsParaRever.length === 0) throw new ErroDeNegocio("Você não tem erros para refazer neste concurso. Quando errar ou deixar questões em branco, elas aparecem aqui.");
  }

  // Matéria canônica: vira as disciplinas deste concurso ligadas a ela (tabelas materia/disciplina_materia).
  let disciplinasAlvo: string[] | undefined = pedido.disciplina ? [pedido.disciplina] : undefined;
  let materia: { slug: string; nome: string } | null = null;
  if (pedido.materia) {
    const m = (await repo.materiasDoConcurso(pedido.concursoSlug)).find((x) => x.slug === pedido.materia);
    if (!m) throw new ErroDeNegocio("Essa matéria não é cobrada neste concurso. Escolha outra na lista.");
    materia = { slug: m.slug, nome: m.nome };
    disciplinasAlvo = m.disciplinas;
  }
  if (pedido.treino?.escopo === "disciplina") disciplinasAlvo = pedido.treino.id.split("+");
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
    ...(pedido.treino?.escopo === "assunto" ? { assuntos: [pedido.treino.id] } : {}),
    ...(idsParaRever ? { somenteIds: idsParaRever } : {}),
  });
  if (sel.questoes.length === 0) {
    throw new ErroDeNegocio(
      idsParaRever
        ? "As questões que você errou não estão disponíveis agora para um novo simulado. Tente treinar por assunto ou fazer um simulado novo."
        : pedido.treino
          ? "Ainda não há questões liberadas deste assunto. Tente treinar a disciplina inteira ou outro assunto."
          : "Ainda não há questões liberadas para este concurso. Estamos validando o conteúdo; volte em breve.",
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
    modo: idsParaRever ? "revisao" : disciplinasAlvo || pedido.treino ? "disciplina" : "misto",
    config: {
      n: pedido.n,
      disciplina: materia ? null : (pedido.disciplina ?? null),
      materia: materia?.slug ?? null,
      ...(materia ? { materiaNome: materia.nome, disciplinas: disciplinasAlvo } : {}),
      priorizarFracos: !!pedido.priorizarFracos,
      ...(pedido.treino ? { treino: pedido.treino } : {}),
      ...(idsParaRever ? { revisao: true } : {}),
      avisos: sel.avisos,
    },
  });
  return simulado.id;
}

/** Quantas matérias cabem num simulado (a tela mostra todas; o limite evita pedido absurdo). */
export const MAX_MATERIAS_POR_SIMULADO = 12;

/** Salva os filtros atuais como modelo do aluno. Valida nome e filtros; o banco ainda confere dono, limite e nome repetido. */
export async function salvarModeloSimulado(repo: Repositorio, usuarioId: string, nome: unknown, configBruta: unknown): Promise<ModeloSalvo> {
  const n = validarNomeModelo(nome);
  if (!n.ok) throw new ErroDeNegocio(n.erro);
  const c = validarConfigModelo(configBruta);
  if (!c.ok) throw new ErroDeNegocio(c.erro);
  const materias = new Set((await repo.listarMaterias()).map((m) => m.slug));
  if (c.valor.materias.some((m) => !materias.has(m))) throw new ErroDeNegocio("Matéria não encontrada. Recarregue a página e tente de novo.");
  return repo.salvarModelo(usuarioId, n.valor, c.valor);
}

export async function apagarModeloSimulado(repo: Repositorio, usuarioId: string, id: string): Promise<void> {
  if (!(await repo.apagarModelo(usuarioId, id))) throw new ErroDeNegocio("Esse modelo não existe mais.");
}

export interface PedidoSimuladoMateria {
  /** Slugs das matérias canônicas (1 a MAX_MATERIAS_POR_SIMULADO). A questão entra se contar em qualquer uma. */
  materias: string[];
  n: number;
  /** Não se misturam: Certo/Errado tem outra regra de nota. */
  formato: FormatoSimulado;
  /** Restringe a estes concursos; vazio = todos os que cobram a matéria. */
  concursos?: string[];
  /** Restringe a estas bancas (ex.: "FGV"); vazio = todas. */
  bancas?: string[];
  /** Só provas deste ano em diante. */
  anoMinimo?: number;
}

/** Pontuação da questão: a do edital do concurso dela. */
type Candidata = { q: Questao; slug: string; pontuacao: Pontuacao; materia: MateriaGeral };

/**
 * Simulado por matéria ENTRE concursos (modo "materia", sem concurso). As questões vêm de todos os concursos ligados à
 * matéria, filtradas por formato, concurso, banca e ano, espalhadas igualmente entre os concursos. Questões de regras
 * de nota diferentes não se misturam: fica a regra com mais questões disponíveis e o aviso diz quantas ficaram de fora.
 */
export async function criarSimuladoPorMateria(
  repo: Repositorio,
  usuarioId: string,
  pedido: PedidoSimuladoMateria,
  politica: PoliticaElegibilidade,
  contexto: { agora: () => Date; novoId: () => string; aleatorio: () => string },
): Promise<string> {
  if (!(TAMANHOS_PERMITIDOS as readonly number[]).includes(pedido.n)) throw new ErroDeNegocio("Escolha uma quantidade de questões válida.");
  if (!FORMATOS.includes(pedido.formato)) throw new ErroDeNegocio("Escolha o formato: múltipla escolha ou certo/errado.");
  const pedidas = [...new Set(pedido.materias)];
  if (pedidas.length === 0) throw new ErroDeNegocio("Escolha pelo menos uma matéria.");
  if (pedidas.length > MAX_MATERIAS_POR_SIMULADO) throw new ErroDeNegocio(`Escolha no máximo ${MAX_MATERIAS_POR_SIMULADO} matérias por simulado.`);
  const todasMaterias = await repo.listarMaterias();
  const materias = pedidas.map((s) => todasMaterias.find((m) => m.slug === s));
  if (materias.some((m) => !m)) throw new ErroDeNegocio("Matéria não encontrada. Escolha uma da lista.");
  const escolhidas = materias as MateriaGeral[];
  const nomes = escolhidas.map((m) => m.nome).join(", ");
  const filtroConcursos = pedido.concursos?.length ? new Set(pedido.concursos) : null;
  const filtroBancas = pedido.bancas?.length ? new Set(pedido.bancas.map((b) => b.toUpperCase())) : null;
  const slugs = [...new Set(escolhidas.flatMap((m) => Object.keys(m.concursos)))].filter((s) => !filtroConcursos || filtroConcursos.has(s)).sort();
  if (slugs.length === 0) throw new ErroDeNegocio(`Nenhum dos concursos escolhidos cobra ${nomes}.`);

  const editais = new Map<string, Edital>();
  const candidatas: Candidata[] = [];
  await Promise.all(slugs.map(async (slug) => {
    const [edital, pool] = await Promise.all([repo.obterEdital(slug), repo.carregarPool(slug)]);
    if (!edital) return;
    editais.set(slug, edital);
    const pontuacao = pontuacaoDoEdital(edital.prova);
    const chavesPorMateria = escolhidas.map((m) => ({ m, chaves: new Set(chavesDaMateria(pool, m.concursos[slug] ?? [])) }));
    for (const q of pool) {
      const k = q.classificacao.disciplinaIds?.length ? q.classificacao.disciplinaIds.join("+") : (q.classificacao.disciplinaId ?? q.classificacao.disciplina);
      const dona = chavesPorMateria.find((x) => x.chaves.has(k)); // a 1ª matéria marcada que a questão conta (na ordem do pedido)
      if (!dona) continue;
      if (formatoDa(q) !== pedido.formato) continue;
      const banca = (q.concurso?.banca ?? edital.concurso.banca).toUpperCase();
      if (filtroBancas && !filtroBancas.has(banca)) continue;
      const ano = q.concurso?.ano ?? edital.concurso.ano;
      if (pedido.anoMinimo && ano < pedido.anoMinimo) continue;
      candidatas.push({ q, slug, pontuacao, materia: dona.m });
    }
  }));
  if (candidatas.length === 0) {
    throw new ErroDeNegocio(`Não há questões de ${nomes} em ${ROTULO_FORMATO[pedido.formato].toLowerCase()} com esses filtros. Tente outro formato, banca ou ano.`);
  }

  // Uma regra de nota por simulado: fica a que tem mais questões (empate: a de menor desconto).
  const porRegra = new Map<string, Candidata[]>();
  for (const c of candidatas) {
    const k = chavePontuacao(c.pontuacao);
    porRegra.set(k, [...(porRegra.get(k) ?? []), c]);
  }
  const [, escolhidaRegra] = [...porRegra.entries()].sort((a, b) => b[1].length - a[1].length || (b[1][0]?.pontuacao.erro ?? 0) - (a[1][0]?.pontuacao.erro ?? 0))[0] as [string, Candidata[]];
  const pontuacao = (escolhidaRegra[0] as Candidata).pontuacao;
  const foraDaRegra = candidatas.length - escolhidaRegra.length;

  const vistas = await repo.vistasDoUsuario(usuarioId);
  const seed = `${usuarioId}:${contexto.agora().toISOString()}:${contexto.aleatorio()}`;
  const sel = selecionar(escolhidaRegra.map((c) => paraSelecao(c.q, c.slug)), { n: pedido.n, seed, politica, vistas });
  if (sel.questoes.length === 0) {
    throw new ErroDeNegocio(`Ainda não há questões liberadas de ${nomes} com esses filtros. Estamos validando o conteúdo; volte em breve.`);
  }
  const origem = new Map(escolhidaRegra.map((c) => [c.q.id, c.slug]));
  const usados = [...new Set(sel.questoes.map((q) => origem.get(q.id) as string))].sort();
  const avisos = [...sel.avisos];
  if (foraDaRegra > 0) avisos.push(`${foraDaRegra} questão(ões) de concursos com outra regra de nota ficaram de fora deste simulado.`);

  const materiaDe = new Map(escolhidaRegra.map((c) => [c.q.id, c.materia]));
  const simulado = montarSimulado(sel.questoes.map((q) => comoMateria(q, materiaDe.get(q.id) as MateriaGeral)), {
    id: contexto.novoId(),
    seed,
    criadoEm: contexto.agora().toISOString(),
    embaralharAlternativas: true,
    embaralharQuestoes: true,
  });
  await repo.criarSimulado(usuarioId, null, simulado, {
    modo: "materia",
    materiaSlug: (escolhidas[0] as MateriaGeral).slug, // o esquema exige uma matéria; a lista completa fica em config.materias
    config: {
      n: pedido.n,
      materia: (escolhidas[0] as MateriaGeral).slug,
      materiaNome: nomes,
      materias: escolhidas.map((m) => ({ slug: m.slug, nome: m.nome })),
      formato: pedido.formato,
      concursos: usados,
      filtros: { concursos: pedido.concursos ?? [], bancas: pedido.bancas ?? [], anoMinimo: pedido.anoMinimo ?? null },
      pontuacao,
      avisos,
    },
  });
  return simulado.id;
}

/** Regra de nota do simulado: a do concurso, ou a gravada no pedido quando é por matéria entre concursos. */
async function pontuacaoDoSimulado(repo: Repositorio, s: { concursoSlug: string | null; config: Record<string, unknown> }): Promise<Pontuacao> {
  if (s.concursoSlug === null) return pontuacaoDoConfig(s.config) ?? pontuacaoDoEdital(undefined);
  return pontuacaoDoEdital((await repo.obterEdital(s.concursoSlug))?.prova);
}

export async function simuladoParaProva(repo: Repositorio, usuarioId: string, id: string): Promise<SimuladoParaTela | null> {
  const sim = await repo.obterSimuladoParaProva(usuarioId, id);
  if (!sim) return null;
  const p = await pontuacaoDoSimulado(repo, sim);
  const { config: _config, ...semConfig } = sim; // o pedido fica no servidor
  return { ...semConfig, pontuacao: { acerto: p.acerto, erro: p.erro } };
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
  const edital = completo.concursoSlug !== null ? await repo.obterEdital(completo.concursoSlug) : await editalDoSimuladoPorMateria(repo, completo);
  const opc = edital ? { edital } : {};
  const pontuacao = await pontuacaoDoSimulado(repo, completo);
  const correcao = corrigir(completo.simulado, completo.respostas, pontuacao);
  const relatorio = gerarRelatorio(completo.simulado, completo.respostas, { ...opc, pontuacao });
  await repo.finalizar(usuarioId, id, correcao, relatorio);
  return relatorio;
}

/** Edital "da matéria" (só nomes dos itens) para o relatório de um simulado entre concursos. */
async function editalDoSimuladoPorMateria(repo: Repositorio, s: { materiaSlug: string | null; config: Record<string, unknown>; simulado: { itens: readonly unknown[] } }): Promise<Edital | null> {
  const todas = await repo.listarMaterias();
  // Simulados novos guardam a lista em config.materias; os antigos (uma matéria) só têm materiaSlug.
  const cfg = Array.isArray(s.config["materias"]) ? (s.config["materias"] as unknown[]).map((x) => (x as { slug?: unknown })?.slug).filter((x): x is string => typeof x === "string") : [];
  const materias = (cfg.length > 0 ? cfg : s.materiaSlug ? [s.materiaSlug] : []).map((slug) => todas.find((m) => m.slug === slug)).filter((m): m is MateriaGeral => !!m);
  if (materias.length === 0) return null;
  const slugs = Array.isArray(s.config["concursos"]) ? (s.config["concursos"] as unknown[]).filter((x): x is string => typeof x === "string") : [...new Set(materias.flatMap((m) => Object.keys(m.concursos)))];
  const editais = (await Promise.all(slugs.map((x) => repo.obterEdital(x)))).filter((e): e is Edital => e !== null);
  return editalDasMaterias(materias, editais, s.simulado.itens.length);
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

export interface ResumoParaRever {
  /** Questões que o aluno errou (ou deixou em branco) na última vez e que ainda podem ser servidas. */
  total: number;
  porDisciplina: Array<{ chave: string; nome: string; n: number }>;
}

export interface EstudoDoAluno {
  relatorio: Relatorio;
  progresso: Progresso;
  rever: ResumoParaRever;
}

/**
 * Tudo o que o painel de estudo precisa de um concurso, lendo os simulados do aluno UMA vez: relatório acumulado (onde focar),
 * progresso (recentes x anteriores) e o que falta rever. null se o aluno ainda não finalizou nenhum simulado.
 * Em `rever` só entram questões que a política ainda deixa servir: o botão "refazer" nunca promete o que não pode entregar.
 */
export async function estudoDoAluno(repo: Repositorio, usuarioId: string, slug: string, politica: PoliticaElegibilidade): Promise<EstudoDoAluno | null> {
  const sessoes = await repo.sessoesFinalizadas(usuarioId, slug);
  if (sessoes.length === 0) return null;
  const edital = await repo.obterEdital(slug);
  const opc = edital ? { edital, pontuacao: pontuacaoDoEdital(edital.prova) } : {};
  let rever = questoesParaRever(sessoes);
  if (rever.length > 0) {
    const servivel = new Set((await repo.carregarPool(slug)).filter((q) => motivoDeExclusao(q, politica) === null).map((q) => q.id));
    rever = rever.filter((r) => servivel.has(r.questaoId));
  }
  const porDisc = new Map<string, { chave: string; nome: string; n: number }>();
  for (const r of rever) {
    const x = porDisc.get(r.disciplinaChave) ?? { chave: r.disciplinaChave, nome: r.disciplina, n: 0 };
    x.n += 1;
    porDisc.set(r.disciplinaChave, x);
  }
  return {
    relatorio: gerarRelatorioAcumulado(sessoes, opc),
    progresso: gerarProgresso(sessoes, opc),
    rever: { total: rever.length, porDisciplina: [...porDisc.values()].sort((a, b) => b.n - a.n || (a.nome < b.nome ? -1 : 1)) },
  };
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
