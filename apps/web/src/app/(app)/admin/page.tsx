import Link from "next/link";
import { repoAdmin } from "@/lib/admin";
import { FormCorrigirQuestao } from "@/components/FormCorrigirQuestao";
import { FormResolverReporte } from "@/components/FormResolverReporte";
import { iniciarAnaliseAction } from "./actions";
import { ROTULO_MOTIVO, ROTULO_STATUS_REPORTE } from "@/lib/tipos";
import type { ReporteAdmin } from "@/lib/tipos";

export const metadata = { title: "Reportes abertos" };
export const dynamic = "force-dynamic";

const data = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const resumo = (t: string, n = 320) => (t.length > n ? `${t.slice(0, n).trimEnd()}...` : t);
const LETRAS = "ABCDE";

/** O que o aluno viu: versão, alternativa que ele apontou e a que ele marcou, já convertidas para a ordem original da prova. */
function contexto(r: ReporteAdmin): string {
  const partes: string[] = [];
  if (r.versaoVista !== null) partes.push(`viu a versão ${r.versaoVista}${r.questao && r.questao.versaoAtual !== r.versaoVista ? ` (atual: ${r.questao.versaoAtual})` : ""}`);
  else partes.push("reporte anterior ao versionamento");
  if (r.reportada) partes.push(`apontou a letra ${r.reportada.letra} da tela = alternativa ${LETRAS[r.reportada.indiceOriginal]} original`);
  if (r.marcadaIndice !== null) partes.push(`marcou a alternativa ${LETRAS[r.marcadaIndice]} original`);
  return partes.join(" · ");
}

export default async function Page() {
  const { repo } = await repoAdmin();
  const reportes = await repo.listarReportes("abertos");
  if (reportes.length === 0) {
    return (
      <section className="painel pilha-p">
        <h2 className="titulo-sec">Nenhum reporte aberto</h2>
        <p>Quando um aluno apontar um problema numa questão, ele aparece aqui.</p>
        <div><Link className="btn" href="/admin/questoes">Ver o banco de questões</Link></div>
      </section>
    );
  }
  return (
    <div className="pilha">
      <p className="suave" style={{ margin: 0 }}>Mais antigos primeiro. Para cada reporte: mantenha com justificativa, corrija (vira uma versão nova da questão, e quem reportou vê a resposta) ou retire.</p>
      {reportes.map((r) => (
        <article key={r.id} className="painel pilha-p" aria-labelledby={`rep-${r.id}`}>
          <div className="linha entre">
            <h2 id={`rep-${r.id}`} style={{ fontSize: "var(--t-lg)", margin: 0 }}>
              {r.questaoId}{r.questao?.numeroNaProva ? ` (Q${r.questao.numeroNaProva})` : ""}
            </h2>
            <small className="suave">{data(r.criadoEm)} · {ROTULO_STATUS_REPORTE[r.status]}</small>
          </div>
          {r.questao && <small className="suave">{[r.questao.banca, r.questao.ano, r.questao.disciplina, `situação: ${r.questao.status}`].filter(Boolean).join(" · ")}</small>}
          <p style={{ margin: 0 }}><strong>[!] {ROTULO_MOTIVO[r.motivo]}</strong></p>
          <small className="suave">{contexto(r)}</small>
          {r.texto ? <blockquote className="texto-apoio" style={{ margin: 0 }}>{r.texto}</blockquote> : <small className="suave">(sem detalhes)</small>}
          {r.questao && (
            <details>
              <summary>Ver o enunciado</summary>
              <p className="enunciado" style={{ marginTop: "var(--e3)" }}>{resumo(r.questao.enunciado, 900)}</p>
            </details>
          )}
          <div className="linha">
            <Link href={`/admin/questoes?busca=${encodeURIComponent(r.questaoId)}`}>Abrir no banco de questões</Link>
            <a href={`/admin/auditoria/${r.id}`}>Baixar auditoria (JSON)</a>
            {r.status === "aberto" && (
              <form action={iniciarAnaliseAction}>
                <input type="hidden" name="id" value={r.id} />
                <button type="submit" className="btn btn-fantasma">Marcar como em análise</button>
              </form>
            )}
          </div>
          {r.questao?.conteudo && (
            <details>
              <summary>Corrigir a questão</summary>
              <div style={{ marginTop: "var(--e3)" }}><FormCorrigirQuestao id={r.id} conteudo={r.questao.conteudo} /></div>
            </details>
          )}
          <details>
            <summary>Manter ou retirar</summary>
            <div style={{ marginTop: "var(--e3)" }}><FormResolverReporte id={r.id} /></div>
          </details>
        </article>
      ))}
    </div>
  );
}
