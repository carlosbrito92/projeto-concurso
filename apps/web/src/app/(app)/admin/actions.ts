"use server";
import { revalidatePath } from "next/cache";
import { repoAdmin } from "@/lib/admin";
import { corrigirQuestao, iniciarAnalise, publicarRegistro, resolverReporte } from "@/lib/servico";
import { ErroDeNegocio } from "@/lib/tipos";

export type EstadoResolucao = { erro: string | null; feito: boolean };

export async function resolverReporteAction(_anterior: EstadoResolucao, dados: FormData): Promise<EstadoResolucao> {
  const { repo, adminId } = await repoAdmin(); // 404 para quem não é admin
  try {
    const n = await resolverReporte(repo, adminId, Number(dados.get("id")), String(dados.get("resolucao") ?? ""), String(dados.get("justificativa") ?? ""), String(dados.get("resposta") ?? ""));
    revalidatePath("/admin", "layout");
    return n === 0 ? { erro: "Esse reporte já tinha sido resolvido. A lista foi atualizada.", feito: true } : { erro: null, feito: true };
  } catch (e) {
    if (e instanceof ErroDeNegocio) return { erro: e.message, feito: false };
    console.error("resolverReporteAction", e);
    return { erro: "Não consegui salvar a resolução. Nada foi alterado: tente de novo.", feito: false };
  }
}

export async function iniciarAnaliseAction(dados: FormData): Promise<void> {
  const { repo, adminId } = await repoAdmin(); // 404 para quem não é admin
  try {
    await iniciarAnalise(repo, adminId, Number(dados.get("id")));
  } catch (e) {
    console.error("iniciarAnaliseAction", e);
  }
  revalidatePath("/admin", "layout");
}

export type EstadoCorrecao = { erro: string | null; versao: number | null };

export async function corrigirQuestaoAction(_anterior: EstadoCorrecao, dados: FormData): Promise<EstadoCorrecao> {
  const { repo, adminId } = await repoAdmin(); // 404 para quem não é admin
  const alternativas = dados.getAll("alternativa").map((x) => String(x));
  const anulada = dados.get("anulada") === "on";
  const c = String(dados.get("correta") ?? "");
  try {
    const v = await corrigirQuestao(repo, adminId, Number(dados.get("id")), {
      enunciado: String(dados.get("enunciado") ?? ""),
      textoApoio: String(dados.get("textoApoio") ?? ""),
      alternativas,
      correta: c === "" ? null : Number(c),
      anulada,
      comentario: String(dados.get("comentario") ?? ""),
    }, String(dados.get("resposta") ?? ""), String(dados.get("nota") ?? ""));
    revalidatePath("/admin", "layout");
    revalidatePath("/novidades");
    return v === 0 ? { erro: "Esse reporte já tinha sido resolvido. A lista foi atualizada.", versao: null } : { erro: null, versao: v };
  } catch (e) {
    if (e instanceof ErroDeNegocio) return { erro: e.message, versao: null };
    console.error("corrigirQuestaoAction", e);
    return { erro: "Não consegui salvar a correção. Nada foi alterado: tente de novo.", versao: null };
  }
}

export type EstadoPublicacao = { erro: string | null; publicado: number };

export async function publicarRegistroAction(anterior: EstadoPublicacao, dados: FormData): Promise<EstadoPublicacao> {
  const { repo, adminId } = await repoAdmin(); // 404 para quem não é admin
  try {
    await publicarRegistro(repo, adminId, String(dados.get("tipo") ?? ""), String(dados.get("titulo") ?? ""), String(dados.get("resumo") ?? ""));
    revalidatePath("/novidades");
    revalidatePath("/admin/registro");
    return { erro: null, publicado: anterior.publicado + 1 };
  } catch (e) {
    if (e instanceof ErroDeNegocio) return { erro: e.message, publicado: anterior.publicado };
    console.error("publicarRegistroAction", e);
    return { erro: "Não consegui publicar agora. Nada foi registrado: tente de novo.", publicado: anterior.publicado };
  }
}
