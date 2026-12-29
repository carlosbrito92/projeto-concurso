import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { BotaoTreino } from "@/components/BotaoTreino";
import { RelatorioView } from "@/components/RelatorioView";
import { TEXTO_CORRIGIDA_DEPOIS } from "@/lib/selo";
import { usuarioAtualId } from "@/lib/auth";
import { repoAtual } from "@/lib/repo/index";
import { relatorioDoSimulado, simuladoParaProva } from "@/lib/servico";

export const metadata = { title: "Resultado do simulado" };
export const dynamic = "force-dynamic";

export default async function Resultado({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const usuario = await usuarioAtualId();
  const repo = repoAtual();
  const rel = await relatorioDoSimulado(repo, usuario, id);
  if (!rel) {
    const s = await simuladoParaProva(repo, usuario, id);
    if (!s) notFound();
    redirect(`/simulado/${id}`);
  }
  const corrigidas = await repo.correcoesPosteriores(usuario, id);
  // Os botões de treino valem para simulados de um concurso (os por matéria entre concursos não têm edital único).
  const concursoSlug = (await repo.carregarSimuladoCompleto(usuario, id))?.concursoSlug ?? undefined;
  return (
    <div className="pilha">
      <div className="linha entre">
        <h1>Resultado do simulado</h1>
        <div className="linha">
          {concursoSlug && rel.cadernoDeErros.length > 0 && <BotaoTreino concursoSlug={concursoSlug} escopo="erros" texto="Refazer meus erros" nome="questões que errei, de todos os simulados" />}
          <Link className="btn btn-primario" href="/painel">Fazer outro simulado</Link>
        </div>
      </div>
      {corrigidas.length > 0 && (
        <section className="painel pilha-p" aria-labelledby="sec-corrigidas">
          <h2 id="sec-corrigidas" className="titulo-sec">Questões corrigidas depois deste simulado</h2>
          {corrigidas.map((c) => (
            <div key={c.posicao} className="pilha-p">
              <Aviso aviso={{ nivel: "atencao", texto: `Questão ${c.posicao}: ${TEXTO_CORRIGIDA_DEPOIS}${c.anulada ? " Ela foi anulada na revisão." : ""}` }} />
              <details>
                <summary>Ver a versão atual da questão {c.posicao}</summary>
                <div className="pilha-p" style={{ marginTop: "var(--e3)" }}>
                  {c.textoApoio && <div className="texto-apoio">{c.textoApoio}</div>}
                  <p className="enunciado" style={{ margin: 0 }}>{c.enunciado}</p>
                  <ul className="alternativas">
                    {c.alternativas.map((a) => <li key={a.letra}><strong>{a.letra}) </strong>{a.texto}</li>)}
                  </ul>
                </div>
              </details>
            </div>
          ))}
        </section>
      )}
      <RelatorioView r={rel} titulo="Resumo" {...(concursoSlug ? { concursoSlug } : {})} />
    </div>
  );
}
