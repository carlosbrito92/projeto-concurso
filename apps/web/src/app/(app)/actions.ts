"use server";
import { randomUUID, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { politicaQuestoes } from "@/lib/ambiente";
import { usuarioAtualId } from "@/lib/auth";
import { repoAtual } from "@/lib/repo/index";
import { apagarModeloSimulado, criarSimulado, criarSimuladoPorMateria, finalizarSimulado, MAX_MATERIAS_POR_SIMULADO, registrarResposta, reportarQuestao, salvarModeloSimulado } from "@/lib/servico";
import { SLUG_MATERIA } from "@/lib/materias";
import { configDoFormulario } from "@/lib/modelos";
import { FORMATOS } from "@/lib/simulado-materia";
import type { FormatoSimulado } from "@/lib/simulado-materia";
import { ehErroDeNegocio } from "@/lib/tipos";
import type { RespostaEntrada, ResultadoGravacao } from "@/lib/tipos";

export interface EstadoForm {
  erro: string | null;
}

const ID_VALIDO = /^[A-Za-z0-9-]{1,64}$/;

export async function criarSimuladoAction(_anterior: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const usuario = await usuarioAtualId();
  const slug = String(dados.get("concurso") ?? "");
  const n = Number(dados.get("n"));
  const disciplina = String(dados.get("disciplina") ?? "");
  const materia = String(dados.get("materia") ?? "");
  const fracos = dados.get("fracos") === "on";
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !Number.isInteger(n)) return { erro: "Não entendi o pedido. Recarregue a página e tente de novo." };
  if (disciplina && !/^D[0-9]{2}$/.test(disciplina)) return { erro: "Disciplina inválida." };
  if (materia && (materia.length > 80 || !SLUG_MATERIA.test(materia))) return { erro: "Matéria inválida." };

  let id: string;
  try {
    id = await criarSimulado(repoAtual(), usuario, { concursoSlug: slug, n, ...(materia ? { materia } : disciplina ? { disciplina } : {}), priorizarFracos: fracos }, politicaQuestoes(), {
      agora: () => new Date(),
      novoId: () => randomUUID(),
      aleatorio: () => randomBytes(6).toString("hex"),
    });
  } catch (e) {
    if (ehErroDeNegocio(e)) return { erro: e.message };
    console.error("criarSimuladoAction", e);
    return { erro: "Não foi possível montar o simulado agora. Isso costuma ser instabilidade passageira: tente de novo em instantes." };
  }
  redirect(`/simulado/${id}`);
}

/**
 * Treinar um ponto fraco ou refazer os erros, com um toque. `escopo` = "assunto" (item do edital), "disciplina" ou "erros"
 * (as questões que o aluno errou ou deixou em branco da última vez). Sempre 10 questões: é um treino curto.
 */
export async function treinarAction(_anterior: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const usuario = await usuarioAtualId();
  const slug = String(dados.get("concurso") ?? "");
  const escopo = String(dados.get("escopo") ?? "");
  const id = String(dados.get("id") ?? "");
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !["assunto", "disciplina", "erros"].includes(escopo)) return { erro: "Não entendi o pedido. Recarregue a página e tente de novo." };
  if (escopo !== "erros" && !/^[A-Za-z0-9:+._-]{1,80}$/.test(id)) return { erro: "Assunto inválido. Recarregue a página e tente de novo." };

  let simuladoId: string;
  try {
    simuladoId = await criarSimulado(
      repoAtual(),
      usuario,
      { concursoSlug: slug, n: 10, ...(escopo === "erros" ? { refazerErros: true } : { treino: { escopo: escopo as "assunto" | "disciplina", id } }) },
      politicaQuestoes(),
      { agora: () => new Date(), novoId: () => randomUUID(), aleatorio: () => randomBytes(6).toString("hex") },
    );
  } catch (e) {
    if (ehErroDeNegocio(e)) return { erro: e.message };
    console.error("treinarAction", e);
    return { erro: "Não foi possível montar o treino agora. Isso costuma ser instabilidade passageira: tente de novo em instantes." };
  }
  redirect(`/simulado/${simuladoId}`);
}

/** Simulado por matérias (uma ou várias), de vários concursos: matérias, formato, quantidade e filtros (concursos, bancas, ano). */
export async function criarSimuladoMateriaAction(_anterior: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const usuario = await usuarioAtualId();
  const materias = dados.getAll("materias").map(String).filter((s) => s !== "");
  const n = Number(dados.get("n"));
  const formato = String(dados.get("formato") ?? "") as FormatoSimulado;
  const concursos = dados.getAll("concursos").map(String).filter((s) => s !== "");
  const bancas = dados.getAll("bancas").map(String).filter((s) => s !== "");
  const anoTexto = String(dados.get("ano") ?? "");
  if (materias.length === 0) return { erro: "Marque pelo menos uma matéria." };
  if (dados.get("concursosListados") && concursos.length === 0) return { erro: "Marque pelo menos um concurso." };
  if (materias.length > MAX_MATERIAS_POR_SIMULADO || materias.some((m) => m.length > 80 || !SLUG_MATERIA.test(m)) || !Number.isInteger(n) || !FORMATOS.includes(formato)) return { erro: "Não entendi o pedido. Recarregue a página e tente de novo." };
  if (concursos.length > 50 || concursos.some((s) => !/^[a-z0-9-]{1,80}$/.test(s))) return { erro: "Concurso inválido." };
  if (bancas.length > 20 || bancas.some((b) => !/^[A-Za-z0-9 -]{1,40}$/.test(b))) return { erro: "Banca inválida." };
  if (anoTexto && !/^(19|20)[0-9]{2}$/.test(anoTexto)) return { erro: "Ano inválido." };

  let id: string;
  try {
    id = await criarSimuladoPorMateria(
      repoAtual(),
      usuario,
      { materias, n, formato, concursos, bancas, ...(anoTexto ? { anoMinimo: Number(anoTexto) } : {}) },
      politicaQuestoes(),
      { agora: () => new Date(), novoId: () => randomUUID(), aleatorio: () => randomBytes(6).toString("hex") },
    );
  } catch (e) {
    if (ehErroDeNegocio(e)) return { erro: e.message };
    console.error("criarSimuladoMateriaAction", e);
    return { erro: "Não foi possível montar o simulado agora. Isso costuma ser instabilidade passageira: tente de novo em instantes." };
  }
  redirect(`/simulado/${id}`);
}

/** Resposta das ações de modelo: `ok` é a mensagem de sucesso (para a tela anunciar), `erro` o motivo da recusa. */
export interface EstadoModelo {
  ok: string | null;
  erro: string | null;
}

/** "Salvar como modelo": guarda os filtros atuais com o nome dado. */
export async function salvarModeloAction(_anterior: EstadoModelo, dados: FormData): Promise<EstadoModelo> {
  const usuario = await usuarioAtualId();
  try {
    const m = await salvarModeloSimulado(repoAtual(), usuario, dados.get("nome"), configDoFormulario(dados));
    revalidatePath("/painel");
    return { ok: `Modelo “${m.nome}” salvo.`, erro: null };
  } catch (e) {
    if (ehErroDeNegocio(e)) return { ok: null, erro: e.message };
    console.error("salvarModeloAction", e);
    return { ok: null, erro: "Não foi possível salvar o modelo agora. Tente de novo em instantes." };
  }
}

export async function apagarModeloAction(_anterior: EstadoModelo, dados: FormData): Promise<EstadoModelo> {
  const usuario = await usuarioAtualId();
  const id = String(dados.get("id") ?? "");
  if (!ID_VALIDO.test(id) && !/^modelo-[0-9]{1,6}$/.test(id)) return { ok: null, erro: "Modelo inválido." };
  try {
    await apagarModeloSimulado(repoAtual(), usuario, id);
    revalidatePath("/painel");
    return { ok: "Modelo apagado.", erro: null };
  } catch (e) {
    if (ehErroDeNegocio(e)) return { ok: null, erro: e.message };
    console.error("apagarModeloAction", e);
    return { ok: null, erro: "Não foi possível apagar o modelo agora. Tente de novo em instantes." };
  }
}

export async function registrarRespostaAction(id: string, r: RespostaEntrada): Promise<ResultadoGravacao> {
  if (!ID_VALIDO.test(id)) return "inexistente";
  const usuario = await usuarioAtualId();
  return registrarResposta(repoAtual(), usuario, id, r);
}

export async function finalizarAction(id: string): Promise<void> {
  if (!ID_VALIDO.test(id)) redirect("/painel");
  const usuario = await usuarioAtualId();
  try {
    await finalizarSimulado(repoAtual(), usuario, id);
  } catch (e) {
    console.error("finalizarAction", e);
    redirect(`/simulado/${id}?erro=finalizar`);
  }
  redirect(`/simulado/${id}/resultado`);
}

export type EstadoReporte = { ok: true; mensagem: string } | { ok: false; erro: string };

const MENSAGEM_REPORTE: Record<string, string> = {
  ok: "Reporte enviado. Obrigado: a questão entra na fila de revisão, e a resposta aparece em Meus reportes.",
  ja_reportado: "Você já reportou esse problema nesta questão. Ele continua na fila de revisão.",
};

export async function reportarQuestaoAction(simuladoId: string, posicao: number, motivo: string, texto: string, letra = ""): Promise<EstadoReporte> {
  if (!ID_VALIDO.test(simuladoId)) return { ok: false, erro: "Não encontrei esse simulado. Recarregue a página." };
  const usuario = await usuarioAtualId();
  try {
    const r = await reportarQuestao(repoAtual(), usuario, simuladoId, posicao, motivo, texto, typeof letra === "string" ? letra : "");
    const msg = MENSAGEM_REPORTE[r];
    if (msg) return { ok: true, mensagem: msg };
    if (r === "limite") return { ok: false, erro: "Você já enviou muitos reportes hoje. Tente de novo amanhã; os que já enviou serão revisados." };
    return { ok: false, erro: "Não encontrei essa questão no seu simulado. Recarregue a página e tente de novo." };
  } catch (e) {
    if (ehErroDeNegocio(e)) return { ok: false, erro: e.message };
    console.error("reportarQuestaoAction", e);
    return { ok: false, erro: "Não consegui enviar o reporte agora. Seu simulado não foi afetado: tente de novo em instantes." };
  }
}
