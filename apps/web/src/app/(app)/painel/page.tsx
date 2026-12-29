import Link from "next/link";
import { FormNovoSimulado } from "@/components/FormNovoSimulado";
import { FormMontarSimulado } from "@/components/FormMontarSimulado";
import { Barra } from "@/components/Barra";
import { Aviso } from "@/components/Aviso";
import { SeletorConcurso } from "@/components/SeletorConcurso";
import { nomeDaArea } from "@/lib/areas";
import { usuarioAtualId } from "@/lib/auth";
import { politicaQuestoes, usandoPoliticaDeTeste } from "@/lib/ambiente";
import { catalogoCacheado } from "@/lib/catalogo-cache";
import { GRUPOS_MATERIAS, materiasSemGrupo } from "@/lib/grupos-materias";
import { dataCurta, pct, rotuloNivel } from "@/lib/formatar";
import { repoAtual } from "@/lib/repo/index";
import { simuladosParaRetomar } from "@/lib/retomar";
import { estudoDoAluno } from "@/lib/servico";
import { BotaoTreino } from "@/components/BotaoTreino";
import { Progresso } from "@/components/Progresso";

export const metadata = { title: "Painel" };
export const dynamic = "force-dynamic";

export default async function Painel({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  const usuario = await usuarioAtualId();
  const repo = repoAtual();
  const concursos = await repo.listarConcursos();

  if (concursos.length === 0) {
    return (
      <div className="painel pilha-p">
        <h1>Painel</h1>
        <p>Ainda não há concursos cadastrados. Assim que o primeiro edital for publicado, ele aparece aqui.</p>
      </div>
    );
  }
  const atual = concursos.find((x) => x.slug === c) ?? concursos[0]!;
  const [edital, materias, todasMaterias, simulados, recentes, estudo, catalogo, modelos] = await Promise.all([
    repo.obterEdital(atual.slug), repo.materiasDoConcurso(atual.slug), repo.listarMaterias(), repo.listarSimulados(usuario, atual.slug), repo.listarSimulados(usuario), estudoDoAluno(repo, usuario, atual.slug, politicaQuestoes()),
    catalogoCacheado(repo, politicaQuestoes()),
    repo.listarModelos(usuario),
  ]);
  const pan = estudo?.relatorio ?? null;
  // Simulados por matéria (sem concurso), entre os mais recentes do aluno.
  const porMateria = recentes.filter((s) => s.concursoSlug === null);
  const nomeMateria = new Map(todasMaterias.map((m) => [m.slug, m.nome]));
  const existentes = new Set(concursos.map((x) => x.slug));
  // Matérias que algum concurso cadastrado cobra, com as ligações só dos concursos que existem, e agrupadas por disciplina.
  const materiasOpcoes = todasMaterias
    .map((m) => ({ ...m, concursos: Object.fromEntries(Object.entries(m.concursos).filter(([s]) => existentes.has(s))) }))
    .filter((m) => Object.keys(m.concursos).length > 0);
  const slugsOpcoes = materiasOpcoes.map((m) => m.slug);
  const semGrupo = materiasSemGrupo(slugsOpcoes);
  const grupos = [
    ...GRUPOS_MATERIAS.map((g) => ({ slug: g.slug, nome: g.nome, materias: g.materias.filter((s) => slugsOpcoes.includes(s)) })),
    ...(semGrupo.length > 0 ? [{ slug: "outras", nome: "Outras matérias", materias: semGrupo }] : []),
  ].filter((g) => g.materias.length > 0);
  const temHistorico = simulados.some((s) => s.status === "finalizado");
  // Simulados pausados (em andamento) de qualquer concurso ou matéria, para retomar com um toque.
  const retomar = simuladosParaRetomar(recentes);
  const rotuloRetomada = (r: { concursoSlug: string | null; materiaSlug: string | null; materiasNomes: string[] }) => {
    const c = r.concursoSlug ? concursos.find((x) => x.slug === r.concursoSlug) : null;
    if (c) return `${c.orgao} (${c.uf}), ${c.banca} ${c.ano}`;
    const nomes = r.materiasNomes.length > 0 ? r.materiasNomes : [(r.materiaSlug && nomeMateria.get(r.materiaSlug)) || "vários concursos"];
    return `${nomes.length > 1 ? "Matérias" : "Matéria"}: ${nomes.join(", ")}`;
  };

  return (
    <div className="pilha">
      <div>
        <h1>Painel</h1>
        {usandoPoliticaDeTeste() && (
          <div style={{ marginTop: "var(--e4)" }}>
            <Aviso aviso={{ nivel: "atencao", texto: "Ambiente de teste: questões ainda não liberadas juridicamente estão visíveis só aqui. Não compartilhe este endereço." }} />
          </div>
        )}
      </div>

      {retomar.length > 0 && (
        <section className="painel pilha-p" aria-labelledby="sec-retomar">
          <h2 id="sec-retomar" className="titulo-sec">Continuar de onde parou</h2>
          {retomar.map((r) => (
            <div key={r.id} className="linha entre">
              <div className="pilha-p">
                <strong>{rotuloRetomada(r)}</strong>
                <div><Barra fracao={r.respondidas / r.total} rotulo="Questões respondidas" largura={12} /> <small>{r.respondidas} de {r.total} respondidas, faltam {r.restantes} · iniciado em {dataCurta(r.criadoEm)}</small></div>
              </div>
              <Link className="btn" href={`/simulado/${r.id}`}>Continuar</Link>
            </div>
          ))}
        </section>
      )}

      <section className="painel pilha-p" aria-labelledby="sec-concurso">
        <span className="rotulo" style={{ margin: 0 }}>Concurso · {nomeDaArea(atual.area)}</span>
        <h2 id="sec-concurso" className="titulo-sec">{atual.cargo}</h2>
        <p className="suave" style={{ marginBottom: 0 }}>{atual.orgao} ({atual.uf}), banca {atual.banca}, edital {atual.edital}. Prova com {atual.totalQuestoes} questões.</p>
        {concursos.length > 1 && <SeletorConcurso concursos={concursos} atualSlug={atual.slug} abertoInicial={!c} />}
      </section>

      <div className="grade">
        <section className="painel col-7" aria-labelledby="sec-novo">
          <h2 id="sec-novo" className="titulo-sec">Novo simulado</h2>
          <FormNovoSimulado concursoSlug={atual.slug} materias={materias.map((m) => ({ slug: m.slug, nome: m.nome }))} disciplinas={(edital?.disciplinas ?? []).map((d) => ({ id: d.id, nome: d.nome }))} temHistorico={temHistorico} />
        </section>

        <section className="painel col-5" aria-labelledby="sec-foco">
          <h2 id="sec-foco" className="titulo-sec">Onde focar</h2>
          {!pan ? (
            <div className="pilha-p">
              <p>Faça e finalize um simulado para ver aqui os assuntos do edital em que você mais perde pontos.</p>
              <p className="suave" style={{ marginBottom: 0 }}><small>O relatório melhora a cada simulado: assuntos só são avaliados com 3 ou mais questões.</small></p>
            </div>
          ) : (
            <div className="pilha-p">
              <p style={{ marginBottom: 0 }}>Com base em {pan.resumo.total} questões: <strong>{pct(pan.resumo.percentual)}</strong> de acerto.</p>
              {pan.focos.length === 0 ? <p>Ainda faltam questões por assunto para apontar o foco.</p> : (
                <ol style={{ paddingLeft: "var(--e5)" }}>
                  {pan.focos.slice(0, 5).map((f) => (
                    <li key={f.itemId} style={{ marginBottom: "var(--e3)" }}>
                      {f.rotulo}<br /><small>{f.motivo}</small>
                      <div style={{ marginTop: "var(--e2)" }}><BotaoTreino concursoSlug={atual.slug} escopo={f.escopo} id={f.itemId} texto="Treinar este ponto (10 questões)" nome={f.rotulo} /></div>
                    </li>
                  ))}
                </ol>
              )}
              <details>
                <summary>Por disciplina</summary>
                <table style={{ marginTop: "var(--e3)" }}>
                  <tbody>
                    {pan.porDisciplina.map((l) => (
                      <tr key={l.chave}><th scope="row" style={{ fontWeight: 400 }}>{l.nome}</th><td><Barra fracao={l.taxa} rotulo={l.nome} largura={8} /></td><td>{rotuloNivel[l.nivel]}</td></tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </div>
          )}
        </section>
      </div>

      {estudo && <Progresso p={estudo.progresso} concursoSlug={atual.slug} />}

      {estudo && (
        <section className="painel pilha-p" aria-labelledby="sec-erros">
          <h2 id="sec-erros" className="titulo-sec">Meus erros</h2>
          {estudo.rever.total === 0 ? (
            <p style={{ marginBottom: 0 }}>Nenhuma questão para rever agora: tudo o que você errou ou deixou em branco já foi acertado depois, ou não está mais disponível. Continue fazendo simulados.</p>
          ) : (
            <>
              <p style={{ marginBottom: 0 }}>
                <strong>{estudo.rever.total} {estudo.rever.total === 1 ? "questão" : "questões"} para rever</strong>: você errou ou deixou em branco na última vez em que {estudo.rever.total === 1 ? "ela apareceu" : "elas apareceram"}. Acertar de novo tira a questão da lista.
              </p>
              <ul style={{ margin: 0 }}>
                {estudo.rever.porDisciplina.map((d) => <li key={d.chave}>{d.nome}: {d.n}</li>)}
              </ul>
              <BotaoTreino concursoSlug={atual.slug} escopo="erros" texto={`Refazer meus erros (até 10)`} nome="questões que errei" />
            </>
          )}
        </section>
      )}

      {materiasOpcoes.length > 0 && (
        <section className="painel pilha-p" aria-labelledby="sec-materia">
          <h2 id="sec-materia" className="titulo-sec">Montar por banca e matérias, de vários concursos</h2>
          <FormMontarSimulado
            materias={materiasOpcoes}
            grupos={grupos}
            concursos={concursos.map((x) => ({ slug: x.slug, rotulo: `${x.orgao} (${x.uf}), ${x.banca} ${x.ano}`, banca: x.banca, ano: x.ano }))}
            catalogo={catalogo}
            modelos={modelos}
          />
          {porMateria.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table>
                <caption className="so-leitor">Seus simulados por matéria</caption>
                <thead><tr><th scope="col">Data</th><th scope="col">Matéria</th><th scope="col">Acertos</th><th scope="col">Situação</th><th scope="col"><span className="so-leitor">Ação</span></th></tr></thead>
                <tbody>
                  {porMateria.map((s) => (
                    <tr key={s.id}>
                      <td>{dataCurta(s.criadoEm)}</td>
                      <td>{s.materiasNomes && s.materiasNomes.length > 0 ? s.materiasNomes.join(", ") : ((s.materiaSlug && nomeMateria.get(s.materiaSlug)) ?? "Matéria")}</td>
                      <td>{s.acertos === null ? "n/d" : `${s.acertos}/${s.total}`}</td>
                      <td>{s.status === "finalizado" ? "finalizado" : s.status === "em_andamento" ? "em andamento" : "abandonado"}</td>
                      <td>{s.status === "finalizado" ? <Link href={`/simulado/${s.id}/resultado`}>Ver resultado</Link> : s.status === "em_andamento" ? <Link href={`/simulado/${s.id}`}>Continuar</Link> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="painel" aria-labelledby="sec-hist">
        <h2 id="sec-hist" className="titulo-sec">Seus simulados</h2>
        {simulados.length === 0 ? (
          <div className="pilha-p">
            <pre className="ascii-bloco" aria-hidden="true">{"[ ]  [ ]  [ ]  [ ]  [ ]\n ?    ?    ?    ?    ?"}</pre>
            <p>Você ainda não fez nenhum simulado neste concurso. Comece por um de 10 questões: leva cerca de 15 minutos e já mostra como o relatório funciona.</p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead><tr><th scope="col">Data</th><th scope="col">Questões</th><th scope="col">Acertos</th><th scope="col">Situação</th><th scope="col"><span className="so-leitor">Ação</span></th></tr></thead>
              <tbody>
                {simulados.map((s) => (
                  <tr key={s.id}>
                    <td>{dataCurta(s.criadoEm)}</td>
                    <td>{s.total}</td>
                    <td>{s.acertos === null ? "n/d" : `${s.acertos}/${s.total}`}</td>
                    <td>{s.status === "finalizado" ? "finalizado" : s.status === "em_andamento" ? "em andamento" : "abandonado"}</td>
                    <td>{s.status === "finalizado" ? <Link href={`/simulado/${s.id}/resultado`}>Ver resultado</Link> : s.status === "em_andamento" ? <Link href={`/simulado/${s.id}`}>Continuar</Link> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
