import type { Correcao, Edital, Letra, Questao, Relatorio, Resposta, Sessao, Simulado } from "@concurso/engine";
import { avisosDeVersao } from "../selo.ts";
import { materiasDoJson, materiasGerais } from "../materias.ts";
import type { MateriaJson } from "../materias.ts";
import { ErroDeNegocio, LIMITE_REPORTES_DIA } from "../tipos.ts";
import type { ConteudoQuestao, CorrecaoPosterior, ReporteAluno, StatusReporte, ConcursoResumo, FiltroQuestoesAdmin, RegistroAlteracao, TipoRegistro, MotivoReporte, QuestaoAdmin, Repositorio, ReporteAdmin, ResolucaoReporte, RespostaEntrada, RespostaSalva, ResultadoGravacao, SimuladoCompleto, SimuladoParaProva, SimuladoResumo, StatusSimulado } from "../tipos.ts";
import { TAMANHO_PAGINA_ADMIN } from "../tipos.ts";
import { chaveDisciplina, motivoDeExclusao, paraCliente } from "@concurso/engine";
import { agregarCatalogo } from "../filtro-simulado.ts";
import { MAX_MODELOS } from "../modelos.ts";
import type { ConfigModelo, ModeloSalvo } from "../modelos.ts";
import { formatoDa, nomesDeMaterias } from "../simulado-materia.ts";

interface Reg {
  usuarioId: string;
  /** null = simulado por matéria entre concursos. */
  concursoSlug: string | null;
  materiaSlug: string | null;
  config: Record<string, unknown>;
  modo: string;
  status: StatusSimulado;
  criadoEm: string;
  finalizadoEm: string | null;
  simulado: Simulado;
  respostas: Map<number, RespostaSalva>;
  relatorio: Relatorio | null;
  correcao: Correcao | null;
  /** Versão de cada item quando o simulado foi criado (mesma ordem dos itens). */
  versoes: number[];
}

interface Versao {
  versao: number;
  origem: "carga" | "correcao_reporte";
  conteudo: ConteudoQuestao;
  criadoEm: string;
  criadoPor: string;
  reporteId: number | null;
}

interface Evento {
  tipo: string;
  em: string;
  autor: string;
  nota: string | null;
}

interface RegReporte {
  id: number;
  usuarioId: string;
  questaoId: string;
  concursoSlug: string;
  motivo: MotivoReporte;
  texto: string | null;
  criadoEm: string;
  resolvidoEm: string | null;
  resolucao: ResolucaoReporte | null;
  justificativa: string | null;
  resolvidoPor: string | null;
  status: StatusReporte;
  analiseEm: string | null;
  analisePor: string | null;
  respostaAluno: string | null;
  simuladoId: string;
  posicao: number;
  versaoVista: number;
  ordem: number[];
  letra: Letra | null;
  indiceReportado: number | null;
  indiceMarcado: number | null;
  versaoCorrigida: number | null;
  eventos: Evento[];
}

const conteudoDe = (q: Questao): ConteudoQuestao => ({
  tipo: q.tipo, enunciado: q.enunciado, textoApoio: q.textoApoio ?? null, alternativas: [...q.alternativas], correta: q.correta ?? null, anulada: q.anulada, comentario: q.comentario ?? null,
});

export interface DadosMemoria {
  concursos: Array<{ resumo: ConcursoResumo; edital: Edital; pool: Questao[] }>;
  /** Como em conteudo/materias.json; sem isto, nenhum concurso tem matérias (o filtro cai para a disciplina do edital). */
  materias?: MateriaJson[];
}

/** Repositório em memória: demonstração local e testes. Mesmo contrato do Supabase, incluindo isolamento por usuário. */
export function criarRepoMemoria(dados: DadosMemoria, agora: () => Date = () => new Date()): Repositorio {
  const simulados = new Map<string, Reg>();
  const modelos = new Map<string, ModeloSalvo[]>();
  let seqModelo = 0;
  const dono = (usuarioId: string, id: string): Reg | null => {
    const r = simulados.get(id);
    return r && r.usuarioId === usuarioId ? r : null;
  };
  const achar = (slug: string) => dados.concursos.find((c) => c.resumo.slug === slug);
  const reportes: RegReporte[] = [];
  const registro: RegistroAlteracao[] = [];
  let proximoRegistro = 1;
  const incluirRegistro = (tipo: TipoRegistro, titulo: string, resumo: string | null, concursoSlug: string | null) => {
    registro.push({ id: proximoRegistro++, criadoEm: agora().toISOString(), tipo, titulo, resumo, concursoSlug });
  };
  let proximoReporte = 1;
  const questaoPorId = (id: string) => {
    for (const c of dados.concursos) {
      const q = c.pool.find((x) => x.id === id);
      if (q) return { q, slug: c.resumo.slug };
    }
    return null;
  };
  // Versões da questão (como questao_versao): a primeira consulta grava a versão 1 da carga.
  const versoes = new Map<string, Versao[]>();
  const historico = (id: string): Versao[] => {
    let v = versoes.get(id);
    if (!v) {
      const f = questaoPorId(id);
      v = f ? [{ versao: 1, origem: "carga", conteudo: conteudoDe(f.q), criadoEm: agora().toISOString(), criadoPor: "sistema", reporteId: null }] : [];
      versoes.set(id, v);
    }
    return v;
  };
  const versaoAtual = (id: string) => historico(id).length || 1;
  const correcoesDe = (id: string) => historico(id).filter((v) => v.origem === "correcao_reporte").map((v) => v.versao);
  const resumoQuestao = (id: string): ReporteAdmin["questao"] => {
    const f = questaoPorId(id);
    if (!f) return null;
    return {
      concursoSlug: f.slug, numeroNaProva: f.q.origem.questaoNumero ?? null, banca: f.q.concurso?.banca ?? null, ano: f.q.concurso?.ano ?? null, disciplina: f.q.classificacao.disciplina,
      status: f.q.status, enunciado: f.q.enunciado, versaoAtual: versaoAtual(id), conteudo: conteudoDe(f.q),
    };
  };
  const paraAdmin = (x: RegReporte): ReporteAdmin => ({
    id: x.id, questaoId: x.questaoId, motivo: x.motivo, texto: x.texto, criadoEm: x.criadoEm, status: x.status, analiseEm: x.analiseEm, resolvidoEm: x.resolvidoEm,
    resolucao: x.resolucao, justificativa: x.justificativa, resolvidoPor: x.resolvidoPor, respostaAluno: x.respostaAluno, versaoVista: x.versaoVista, versaoCorrigida: x.versaoCorrigida,
    reportada: x.letra && x.indiceReportado !== null ? { letra: x.letra, indiceOriginal: x.indiceReportado } : null, marcadaIndice: x.indiceMarcado, questao: resumoQuestao(x.questaoId),
  });
  const evento = (x: RegReporte, tipo: string, autor: string, nota: string | null = null) => x.eventos.push({ tipo, em: agora().toISOString(), autor, nota });
  const textoProva = (q: Questao) => {
    const prova = [q.concurso?.banca, q.concurso?.ano].filter(Boolean).join(" ");
    const num = q.origem.questaoNumero ? ` (nº ${q.origem.questaoNumero})` : "";
    return `Uma questão ${prova ? `da prova ${prova}` : "de prova anterior"}${num}`;
  };

  return {
    async listarMaterias() {
      const ms = dados.materias ?? [];
      return materiasGerais(ms, ms.flatMap((m) => Object.entries(m.disciplinas).flatMap(([c, ids]) => ids.map((d) => ({ concurso_slug: c, disciplina_id: d, materia_slug: m.slug })))));
    },
    async materiasDoConcurso(slug) {
      return achar(slug) ? materiasDoJson(dados.materias ?? [], slug) : [];
    },

    async listarConcursos() {
      return dados.concursos.map((c) => c.resumo);
    },
    async obterEdital(slug) {
      return achar(slug)?.edital ?? null;
    },
    async carregarPool(slug) {
      return structuredClone(achar(slug)?.pool ?? []);
    },
    async catalogoQuestoes(politica) {
      const linhas = dados.concursos.flatMap((c) =>
        c.pool
          .filter((q) => motivoDeExclusao(q, politica) === null)
          .map((q) => ({ concurso: c.resumo.slug, banca: q.concurso?.banca ?? c.resumo.banca, ano: q.concurso?.ano ?? c.resumo.ano, formato: formatoDa(q), chave: chaveDisciplina(q) })),
      );
      return agregarCatalogo(linhas);
    },
    async listarModelos(usuarioId) {
      return structuredClone(modelos.get(usuarioId) ?? []);
    },
    async salvarModelo(usuarioId, nome, config: ConfigModelo) {
      const meus = modelos.get(usuarioId) ?? [];
      const chave = nome.trim().toLowerCase();
      if (meus.some((m) => m.nome.trim().toLowerCase() === chave)) throw new ErroDeNegocio("Você já tem um modelo com esse nome.");
      if (meus.length >= MAX_MODELOS) throw new ErroDeNegocio(`Você já tem ${MAX_MODELOS} modelos. Apague um para salvar outro.`);
      const novo: ModeloSalvo = { id: `modelo-${++seqModelo}`, nome, config: structuredClone(config), criadoEm: new Date().toISOString() };
      modelos.set(usuarioId, [...meus, novo]);
      return structuredClone(novo);
    },
    async apagarModelo(usuarioId, id) {
      const meus = modelos.get(usuarioId) ?? [];
      if (!meus.some((m) => m.id === id)) return false;
      modelos.set(usuarioId, meus.filter((m) => m.id !== id));
      return true;
    },
    async vistasDoUsuario(usuarioId, slug) {
      const v: Record<string, number> = {};
      for (const r of simulados.values()) {
        if (r.usuarioId !== usuarioId || (slug !== undefined && r.concursoSlug !== slug)) continue;
        for (const it of r.simulado.itens) v[it.questaoId] = (v[it.questaoId] ?? 0) + 1;
      }
      return v;
    },
    async criarSimulado(usuarioId, concursoSlug, simulado, meta) {
      // Mesmas regras do banco (simulado_modo_check e simulado_escopo).
      const materiaSlug = meta.materiaSlug ?? null;
      if (meta.modo === "materia" ? concursoSlug !== null || materiaSlug === null : concursoSlug === null) throw new Error("simulado: modo e escopo incoerentes");
      simulados.set(simulado.id, {
        usuarioId, concursoSlug, materiaSlug, config: structuredClone(meta.config), modo: meta.modo, status: "em_andamento", criadoEm: simulado.criadoEm, finalizadoEm: null,
        simulado: structuredClone(simulado), respostas: new Map(), relatorio: null, correcao: null,
        versoes: simulado.itens.map((it) => versaoAtual(it.questaoId)),
      });
    },
    async listarSimulados(usuarioId, slug) {
      return [...simulados.entries()]
        .filter(([, r]) => r.usuarioId === usuarioId && (!slug || r.concursoSlug === slug))
        .map<SimuladoResumo>(([id, r]) => ({
          id, concursoSlug: r.concursoSlug, materiaSlug: r.materiaSlug, status: r.status, modo: r.modo, criadoEm: r.criadoEm, finalizadoEm: r.finalizadoEm,
          total: r.simulado.itens.length, acertos: r.relatorio ? r.relatorio.resumo.acertos : null,
          respondidas: [...r.respostas.values()].filter((x) => x.letra !== null).length,
          ...(r.modo === "materia" ? { materiasNomes: nomesDeMaterias(r.config) } : {}),
        }))
        .sort((a, b) => (a.criadoEm < b.criadoEm ? 1 : -1));
    },
    async obterSimuladoParaProva(usuarioId, id): Promise<SimuladoParaProva | null> {
      const r = dono(usuarioId, id);
      if (!r) return null;
      return {
        id, concursoSlug: r.concursoSlug, materiaSlug: r.materiaSlug, config: structuredClone(r.config), status: r.status,
        itens: paraCliente(r.simulado).itens.map((it, i) => {
          const selo = avisosDeVersao(r.versoes[i] ?? null, correcoesDe(it.questaoId));
          return selo.length ? { ...it, avisos: [...selo, ...it.avisos] } : it;
        }),
        respostas: Object.fromEntries(r.respostas),
      };
    },
    async gravarResposta(usuarioId, id, e: RespostaEntrada): Promise<ResultadoGravacao> {
      const r = dono(usuarioId, id);
      if (!r) return "inexistente";
      if (r.status !== "em_andamento") return "finalizado";
      if (!Number.isInteger(e.posicao) || e.posicao < 1 || e.posicao > r.simulado.itens.length) return "posicao_invalida";
      const ant = r.respostas.get(e.posicao);
      r.respostas.set(e.posicao, { letra: e.letra, tempoMs: e.tempoMs ?? ant?.tempoMs ?? null, chute: e.chute ?? ant?.chute ?? false });
      return "ok";
    },
    async carregarSimuladoCompleto(usuarioId, id): Promise<SimuladoCompleto | null> {
      const r = dono(usuarioId, id);
      if (!r) return null;
      const respostas: Resposta[] = [];
      for (const [pos, s] of r.respostas) {
        const item = r.simulado.itens[pos - 1];
        if (item) respostas.push({ questaoId: item.questaoId, letra: s.letra as Letra | null, ...(s.tempoMs !== null ? { tempoMs: s.tempoMs } : {}), chute: s.chute });
      }
      return { simulado: structuredClone(r.simulado), concursoSlug: r.concursoSlug, materiaSlug: r.materiaSlug, config: structuredClone(r.config), status: r.status, respostas };
    },
    async finalizar(usuarioId, id, correcao, relatorio) {
      const r = dono(usuarioId, id);
      if (!r) throw new Error("simulado inexistente");
      r.status = "finalizado";
      r.finalizadoEm = agora().toISOString();
      r.correcao = correcao;
      r.relatorio = relatorio;
    },
    async obterRelatorio(usuarioId, id) {
      return dono(usuarioId, id)?.relatorio ?? null;
    },
    async sessoesFinalizadas(usuarioId, slug): Promise<Sessao[]> {
      const out: Sessao[] = [];
      for (const [id, r] of simulados) {
        if (r.usuarioId !== usuarioId || r.concursoSlug !== slug || r.status !== "finalizado") continue;
        const c = await this.carregarSimuladoCompleto(usuarioId, id);
        if (c) out.push({ simulado: c.simulado, respostas: c.respostas });
      }
      return out;
    },

    async reportarQuestao(usuarioId, simuladoId, posicao, motivo, texto, letra) {
      const r = dono(usuarioId, simuladoId);
      if (!r) return "inexistente";
      const item = r.simulado.itens[posicao - 1];
      if (!Number.isInteger(posicao) || !item) return "posicao_invalida";
      const idx = (l: Letra) => l.charCodeAt(0) - 65;
      if (letra && idx(letra) >= item.ordem.length) throw new ErroDeNegocio("Essa alternativa não existe nesta questão. Escolha uma das letras que aparecem nela.");
      const desde = agora().getTime() - 24 * 3600 * 1000;
      if (reportes.filter((x) => x.usuarioId === usuarioId && Date.parse(x.criadoEm) >= desde).length >= LIMITE_REPORTES_DIA) return "limite";
      if (reportes.some((x) => x.usuarioId === usuarioId && x.questaoId === item.questaoId && x.motivo === motivo && x.resolvidoEm === null)) return "ja_reportado";
      const marcada = r.respostas.get(posicao)?.letra ?? null;
      const novo: RegReporte = {
        id: proximoReporte++, usuarioId, questaoId: item.questaoId, concursoSlug: questaoPorId(item.questaoId)?.slug ?? r.concursoSlug ?? "", motivo, texto, criadoEm: agora().toISOString(), resolvidoEm: null, resolucao: null,
        justificativa: null, resolvidoPor: null, status: "aberto", analiseEm: null, analisePor: null, respostaAluno: null, simuladoId, posicao,
        versaoVista: r.versoes[posicao - 1] ?? 1, ordem: [...item.ordem], letra, indiceReportado: letra ? (item.ordem[idx(letra)] ?? null) : null,
        indiceMarcado: marcada ? (item.ordem[idx(marcada as Letra)] ?? null) : null, versaoCorrigida: null, eventos: [],
      };
      evento(novo, "aberto", "aluno");
      reportes.push(novo);
      return "ok";
    },

    async meusReportes(usuarioId): Promise<ReporteAluno[]> {
      return reportes
        .filter((x) => x.usuarioId === usuarioId)
        .sort((a, b) => b.id - a.id)
        .map((x) => {
          const q = resumoQuestao(x.questaoId);
          return { id: x.id, criadoEm: x.criadoEm, motivo: x.motivo, status: x.status, resolvidoEm: x.resolvidoEm, respostaAluno: x.respostaAluno, questao: q ? { concursoSlug: q.concursoSlug, numeroNaProva: q.numeroNaProva, banca: q.banca, ano: q.ano } : null };
        });
    },

    async correcoesPosteriores(usuarioId, simuladoId): Promise<CorrecaoPosterior[]> {
      const r = dono(usuarioId, simuladoId);
      if (!r) return [];
      return r.simulado.itens.flatMap((it, i) => {
        const vista = r.versoes[i] ?? null;
        if (!correcoesDe(it.questaoId).some((v) => vista === null || v > vista)) return [];
        const f = questaoPorId(it.questaoId);
        if (!f) return [];
        return [{
          posicao: i + 1, versaoVista: vista, versaoAtual: versaoAtual(it.questaoId), anulada: f.q.anulada, enunciado: f.q.enunciado, textoApoio: f.q.textoApoio ?? null,
          alternativas: it.ordem.map((orig, pos) => ({ letra: "ABCDE"[pos] as Letra, texto: f.q.alternativas[orig] ?? "" })),
        }];
      });
    },

    async listarReportes(estado) {
      return reportes
        .filter((x) => (estado === "abertos") === (x.resolvidoEm === null))
        .map(paraAdmin)
        .sort((a, b) => (estado === "abertos" ? (a.criadoEm < b.criadoEm ? -1 : 1) : (a.resolvidoEm ?? "") < (b.resolvidoEm ?? "") ? 1 : -1));
    },

    async contagemReportesAbertos() {
      return reportes.filter((x) => x.resolvidoEm === null).length;
    },

    async listarQuestoesAdmin(f: FiltroQuestoesAdmin) {
      const busca = f.busca?.trim().toLowerCase();
      const todas = dados.concursos
        .filter((c) => !f.concurso || c.resumo.slug === f.concurso)
        .flatMap((c) => c.pool.map((q) => ({ q, slug: c.resumo.slug })))
        .filter(({ q }) => !f.status || q.status === f.status)
        .filter(({ q }) => !busca || q.id.toLowerCase().includes(busca) || q.enunciado.toLowerCase().includes(busca))
        .map<QuestaoAdmin>(({ q, slug }) => ({
          id: q.id, concursoSlug: slug, numeroNaProva: q.origem.questaoNumero ?? null, banca: q.concurso?.banca ?? null, ano: q.concurso?.ano ?? null,
          disciplina: q.classificacao.disciplina, assunto: q.classificacao.assunto ?? null, status: q.status, direitos: q.direitos.status, revisao: q.revisao.status,
          anulada: q.anulada, enunciado: q.enunciado, alternativas: q.alternativas, correta: q.correta === undefined ? null : (("ABCDE"[q.correta] as Letra | undefined) ?? null),
          reportesAbertos: reportes.filter((x) => x.questaoId === q.id && x.resolvidoEm === null).length,
          reportesTotal: reportes.filter((x) => x.questaoId === q.id).length,
        }))
        .filter((x) => !f.soComReporteAberto || x.reportesAbertos > 0)
        .sort((a, b) => (a.id < b.id ? -1 : 1));
      const de = Math.max(0, f.pagina - 1) * TAMANHO_PAGINA_ADMIN;
      return { itens: todas.slice(de, de + TAMANHO_PAGINA_ADMIN), total: todas.length };
    },

    async resolverReporte(id, adminId, resolucao, justificativa, respostaAluno) {
      const alvo = reportes.find((x) => x.id === id && x.resolvidoEm === null);
      if (!alvo) return 0;
      const retirar = resolucao === "questao_retirada";
      const fechar = retirar ? reportes.filter((x) => x.questaoId === alvo.questaoId && x.resolvidoEm === null) : [alvo];
      if (retirar) {
        const f = questaoPorId(alvo.questaoId);
        if (f) {
          f.q.status = "inativa";
          incluirRegistro("questao_retirada", "Questão retirada após revisão", `${textoProva(f.q)} foi retirada dos novos simulados depois de um reporte. Simulados já feitos não mudam.`, f.slug);
        }
      }
      const resposta = respostaAluno ?? (retirar ? "Seu reporte foi aceito e a questão foi retirada dos novos simulados." : "Analisamos seu reporte e a questão foi mantida.");
      for (const x of fechar) {
        Object.assign(x, { resolvidoEm: agora().toISOString(), resolucao, justificativa, resolvidoPor: adminId, status: retirar ? "procedente" : "improcedente", respostaAluno: resposta });
        evento(x, retirar ? "procedente" : "improcedente", adminId);
        if (retirar) evento(x, "questao_retirada", adminId);
      }
      return fechar.length;
    },

    async iniciarAnalise(id, adminId) {
      const x = reportes.find((r) => r.id === id && r.status === "aberto");
      if (!x) return 0;
      Object.assign(x, { status: "em_analise", analiseEm: agora().toISOString(), analisePor: adminId });
      evento(x, "em_analise", adminId);
      return 1;
    },

    async corrigirQuestao(id, adminId, c, respostaAluno, nota) {
      const x = reportes.find((r) => r.id === id && r.resolvidoEm === null);
      if (!x) return 0;
      const f = questaoPorId(x.questaoId);
      if (!f) return 0;
      const q = f.q;
      if (c.alternativas.length !== q.alternativas.length) throw new ErroDeNegocio(`Alternativas devem ser ${q.alternativas.length} textos não vazios.`);
      if (q.tipo === "CertoErrado" && c.alternativas.some((a, i) => a !== q.alternativas[i])) throw new ErroDeNegocio("Item Certo/Errado mantém as alternativas Certo e Errado.");
      const hist = historico(q.id);
      const antes = JSON.stringify(conteudoDe(q));
      const novo: ConteudoQuestao = { tipo: q.tipo, enunciado: c.enunciado, textoApoio: c.textoApoio, alternativas: [...c.alternativas], correta: c.correta, anulada: c.anulada, comentario: c.comentario };
      if (JSON.stringify(novo) === antes) throw new ErroDeNegocio('Nada mudou na questão: use "manter com justificativa".');
      const anterior = hist.length;
      Object.assign(q, { enunciado: c.enunciado, alternativas: [...c.alternativas], anulada: c.anulada, comentario: c.comentario });
      if (c.textoApoio) q.textoApoio = c.textoApoio;
      else delete q.textoApoio;
      if (c.correta === null) delete q.correta;
      else q.correta = c.correta;
      const versao = anterior + 1;
      hist.push({ versao, origem: "correcao_reporte", conteudo: novo, criadoEm: agora().toISOString(), criadoPor: adminId, reporteId: id });
      const anulada = c.anulada;
      Object.assign(x, {
        status: "procedente", resolvidoEm: agora().toISOString(), resolvidoPor: adminId, versaoCorrigida: versao, resolucao: anulada ? "questao_anulada" : "questao_corrigida",
        justificativa: nota ?? `Questão ${anulada ? "anulada" : "corrigida"} (versão ${versao}).`, respostaAluno,
      });
      evento(x, "procedente", adminId);
      evento(x, anulada ? "questao_anulada" : "questao_corrigida", adminId, `versão ${anterior} -> ${versao}`);
      incluirRegistro("correcao", anulada ? "Questão anulada após revisão" : "Questão corrigida e revisada",
        `${textoProva(q)}${anulada ? " foi anulada" : " foi corrigida e revisada"} depois de um reporte. Simulados já feitos não mudam.`, f.slug);
      return versao;
    },

    async auditoriaReporte(id) {
      const r = reportes.find((x) => x.id === id);
      if (!r) return null;
      const f = questaoPorId(r.questaoId);
      const hist = historico(r.questaoId);
      const edital = achar(r.concursoSlug)?.edital;
      const letras = "ABCDE";
      let correcao: Record<string, unknown> | null = null;
      if (r.versaoCorrigida !== null) {
        const ant = hist[r.versaoCorrigida - 2]?.conteudo;
        const nov = hist[r.versaoCorrigida - 1];
        const mudancas: Array<Record<string, unknown>> = [];
        if (ant && nov) {
          for (const campo of ["enunciado", "textoApoio", "comentario", "anulada"] as const) {
            if (ant[campo] !== nov.conteudo[campo]) mudancas.push({ campo, antes: ant[campo], depois: nov.conteudo[campo] });
          }
          if (ant.correta !== nov.conteudo.correta) mudancas.push({ campo: "gabarito", antes: ant.correta, depois: nov.conteudo.correta });
          ant.alternativas.forEach((t, i) => { if (t !== nov.conteudo.alternativas[i]) mudancas.push({ campo: "alternativa", indice: i, antes: t, depois: nov.conteudo.alternativas[i] }); });
        }
        correcao = { versaoAnterior: r.versaoCorrigida - 1, versaoNova: r.versaoCorrigida, hashNovo: null, corrigidaEm: nov?.criadoEm ?? null, revisorId: nov?.criadoPor ?? null, mudancas };
      }
      return {
        schemaVersion: "1",
        reporteId: r.id,
        status: r.status,
        criadoEm: r.criadoEm,
        reportante: { usuarioId: r.usuarioId },
        concurso: { slug: r.concursoSlug, orgao: achar(r.concursoSlug)?.resumo.orgao ?? null, banca: edital?.concurso.banca ?? null, cargo: edital?.concurso.cargo ?? null, ano: edital?.concurso.ano ?? null, provaSlug: f?.q.origem.provaSlug ?? null, numeroNaProva: f?.q.origem.questaoNumero ?? null },
        questao: { id: r.questaoId, versaoVista: r.versaoVista, hashVersao: null, tipo: f?.q.tipo ?? null, origemTipo: f?.q.origem.tipo ?? null },
        contextoSimulado: {
          simuladoId: r.simuladoId, posicao: r.posicao, ordemExibida: r.ordem,
          marcada: r.indiceMarcado === null ? null : { letraExibida: letras[r.ordem.indexOf(r.indiceMarcado)] ?? null, indiceOriginal: r.indiceMarcado },
        },
        alternativaReportada: r.letra && r.indiceReportado !== null ? { letraExibida: r.letra, indiceOriginal: r.indiceReportado } : null,
        motivo: r.motivo,
        texto: r.texto,
        analise: r.analiseEm ? { iniciadaEm: r.analiseEm, revisorId: r.analisePor } : null,
        decisao: r.resolvidoEm
          ? { resultado: r.status, ...(r.resolucao && r.resolucao !== "justificado" ? { acao: r.resolucao } : {}), decididaEm: r.resolvidoEm, revisorId: r.resolvidoPor, respostaAoAluno: r.respostaAluno, notaInterna: r.justificativa }
          : null,
        correcao,
        eventos: r.eventos.map((e) => ({ ...e })),
      };
    },

    async listarRegistro(limite) {
      return [...registro].sort((a, b) => b.id - a.id).slice(0, Math.max(1, limite));
    },

    async publicarRegistro(_adminId, tipo, titulo, resumo) {
      incluirRegistro(tipo, titulo, resumo, null);
    },
  };
}
