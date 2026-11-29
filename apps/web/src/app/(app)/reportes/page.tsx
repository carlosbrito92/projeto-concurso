import Link from "next/link";
import { usuarioAtualId } from "@/lib/auth";
import { repoAtual } from "@/lib/repo/index";
import { ROTULO_MOTIVO, ROTULO_STATUS_REPORTE } from "@/lib/tipos";

export const metadata = { title: "Meus reportes" };
export const dynamic = "force-dynamic";

const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function Page() {
  const usuario = await usuarioAtualId();
  const itens = await repoAtual().meusReportes(usuario);
  return (
    <div className="pilha">
      <div>
        <h1>Meus reportes</h1>
        <p className="suave" style={{ marginBottom: 0 }}>Os problemas que você apontou nas questões e a resposta da revisão. Quando um reporte é aceito e a questão é corrigida, ela passa a aparecer com o aviso de corrigida e revisada.</p>
      </div>
      {itens.length === 0 ? (
        <section className="painel pilha-p">
          <h2 className="titulo-sec">Nenhum reporte ainda</h2>
          <p>Viu algo errado numa questão? Use &quot;Reportar problema nesta questão&quot; durante o simulado.</p>
          <div><Link className="btn" href="/painel">Voltar ao painel</Link></div>
        </section>
      ) : (
        <ul className="pilha" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {itens.map((r) => (
            <li key={r.id} className="painel pilha-p">
              <div className="linha entre">
                <strong>
                  {r.questao ? `Questão${r.questao.numeroNaProva ? ` nº ${r.questao.numeroNaProva}` : ""}${r.questao.banca || r.questao.ano ? ` da prova ${[r.questao.banca, r.questao.ano].filter(Boolean).join(" ")}` : ""}` : "Questão"}
                </strong>
                <small className="suave">{data(r.criadoEm)} · {ROTULO_STATUS_REPORTE[r.status]}</small>
              </div>
              <small className="suave">{ROTULO_MOTIVO[r.motivo]}</small>
              {r.respostaAluno ? (
                <div className="aviso aviso-info"><span>{r.respostaAluno}</span></div>
              ) : (
                <small className="suave">Ainda na fila de revisão.</small>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
