import type { Progresso as ProgressoDados, Variacao } from "@concurso/engine";
import { dataCurta, pct } from "@/lib/formatar";
import { Barra } from "./Barra";
import { BotaoTreino } from "./BotaoTreino";

const SIMBOLO = { melhorou: "[+]", piorou: "[-]", estavel: "[=]" } as const;
const TEXTO = { melhorou: "melhorou", piorou: "piorou", estavel: "estável" } as const;
const ULTIMOS = 8;

function Linha({ v, concursoSlug }: { v: Variacao; concursoSlug: string }) {
  const pontos = Math.round(v.delta * 100);
  return (
    <tr>
      <th scope="row" style={{ fontWeight: 400 }}>
        {v.rotulo}
        {v.escopo === "assunto" && <><br /><small className="suave">{v.disciplina}</small></>}
      </th>
      <td>{v.antes.acertos}/{v.antes.n} ({pct(v.antes.taxa)}) para {v.depois.acertos}/{v.depois.n} ({pct(v.depois.taxa)})</td>
      <td>
        <span className={`tendencia tendencia-${v.tendencia}`}><span aria-hidden="true">{SIMBOLO[v.tendencia]}</span> {TEXTO[v.tendencia]}{v.tendencia !== "estavel" && ` (${pontos > 0 ? "+" : ""}${pontos} p.p.)`}</span>
      </td>
      <td>
        {v.tendencia === "piorou" && <BotaoTreino concursoSlug={concursoSlug} escopo={v.escopo} id={v.chave} texto="Treinar" nome={v.rotulo} />}
      </td>
    </tr>
  );
}

/**
 * "Estou melhorando?": comparação dos simulados recentes com os anteriores, em frases simples, uma linha do tempo
 * e a tabela do que mudou (com o símbolo [+] [-] [=] além da cor).
 */
export function Progresso({ p, concursoSlug }: { p: ProgressoDados; concursoSlug: string }) {
  const ultimos = p.serie.slice(-ULTIMOS);
  const mudancas = [...p.assuntos, ...p.disciplinas].filter((v) => v.tendencia !== "estavel");
  const estaveis = p.disciplinas.filter((v) => v.tendencia === "estavel");
  const piorasPrimeiro = [...p.disciplinas, ...p.assuntos].sort((a, b) => a.delta - b.delta);
  return (
    <section className="painel pilha-p" aria-labelledby="sec-progresso">
      <h2 id="sec-progresso" className="titulo-sec">Meu progresso</h2>
      <ul style={{ margin: 0 }}>{p.frases.map((f, i) => <li key={i}>{f}</li>)}</ul>

      {ultimos.length > 0 && (
        <div className="pilha-p">
          <h3 style={{ fontSize: "var(--t-base)" }}>Seus últimos {ultimos.length === 1 ? "simulado" : `${ultimos.length} simulados`}</h3>
          <table>
            <caption className="so-leitor">Acerto em cada simulado finalizado, do mais antigo ao mais recente</caption>
            <thead><tr><th scope="col">Data</th><th scope="col">Acerto</th><th scope="col">Acertos</th></tr></thead>
            <tbody>
              {ultimos.map((x) => (
                <tr key={x.simuladoId}>
                  <td>{dataCurta(x.criadoEm)}</td>
                  <td><Barra fracao={x.taxa} rotulo={`Acerto em ${dataCurta(x.criadoEm)}`} largura={12} /></td>
                  <td>{x.acertos}/{x.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {piorasPrimeiro.length > 0 && (
        <details open={mudancas.length > 0}>
          <summary><strong>O que mudou por disciplina e assunto</strong> ({piorasPrimeiro.length})</summary>
          <div style={{ overflowX: "auto", marginTop: "var(--e3)" }}>
            <table>
              <caption className="so-leitor">Comparação dos simulados recentes com os anteriores</caption>
              <thead><tr><th scope="col">Disciplina ou assunto</th><th scope="col">Antes para agora</th><th scope="col">Tendência</th><th scope="col"><span className="so-leitor">Ação</span></th></tr></thead>
              <tbody>{piorasPrimeiro.map((v) => <Linha key={`${v.escopo}:${v.chave}`} v={v} concursoSlug={concursoSlug} />)}</tbody>
            </table>
          </div>
          {estaveis.length > 0 && mudancas.length === 0 && <small className="suave">Nenhuma disciplina variou 10 pontos percentuais ou mais.</small>}
        </details>
      )}
      <small className="suave">Compara os simulados mais recentes com os anteriores. Só entram disciplinas e assuntos com 3 ou mais questões nos dois períodos; &quot;p.p.&quot; é ponto percentual.</small>
    </section>
  );
}
