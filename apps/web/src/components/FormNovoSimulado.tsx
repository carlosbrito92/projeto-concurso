"use client";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { criarSimuladoAction } from "@/app/(app)/actions";
import type { EstadoForm } from "@/app/(app)/actions";
import { Spinner } from "./Spinner";
import { useEnvio } from "./useEnvio";

function Enviar({ enviando }: { enviando: boolean }) {
  const { pending } = useFormStatus();
  const carregando = pending || enviando;
  return (
    <button type="submit" className="btn btn-primario" disabled={carregando} aria-disabled={carregando} data-carregando={carregando}>
      {carregando ? (<><Spinner /> Montando o simulado...</>) : "Começar simulado"}
    </button>
  );
}

/**
 * Filtro por matéria canônica (a mesma em todos os concursos). Concurso sem matérias ligadas (ex.: entradas da
 * demonstração) continua com o filtro pela disciplina do edital.
 */
export function FormNovoSimulado({ concursoSlug, materias, disciplinas, temHistorico }: { concursoSlug: string; materias: Array<{ slug: string; nome: string }>; disciplinas: Array<{ id: string; nome: string }>; temHistorico: boolean }) {
  const [estado, acao] = useActionState<EstadoForm, FormData>(criarSimuladoAction, { erro: null });
  const { enviando, aoEnviar } = useEnvio(estado);
  return (
    <form action={acao} onSubmit={aoEnviar} className="pilha" aria-describedby={estado.erro ? "erro-form" : undefined}>
      <input type="hidden" name="concurso" value={concursoSlug} />
      <div className="grade">
        <div className="campo col-6">
          <label htmlFor="n">Quantas questões</label>
          <select id="n" name="n" defaultValue="10">
            {[5, 10, 20, 30, 50].map((n) => <option key={n} value={n}>{n} questões</option>)}
          </select>
        </div>
        {materias.length > 0 ? (
          <div className="campo col-6">
            <label htmlFor="materia">Matéria</label>
            <select id="materia" name="materia" defaultValue="">
              <option value="">Todas, na proporção da prova</option>
              {materias.map((m) => <option key={m.slug} value={m.slug}>{m.nome}</option>)}
            </select>
          </div>
        ) : (
          <div className="campo col-6">
            <label htmlFor="disciplina">Disciplina</label>
            <select id="disciplina" name="disciplina" defaultValue="">
              <option value="">Todas, na proporção da prova</option>
              {disciplinas.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="marcador">
        <input type="checkbox" id="fracos" name="fracos" disabled={!temHistorico} aria-describedby="fracos-ajuda" />
        <div>
          <label htmlFor="fracos"><strong>Priorizar meus pontos fracos</strong></label>
          <div id="fracos-ajuda"><small>{temHistorico ? "Dá mais peso aos assuntos em que você mais errou nos simulados anteriores." : "Disponível depois do seu primeiro simulado finalizado."}</small></div>
        </div>
      </div>
      {estado.erro && <div id="erro-form" className="erro-campo" role="alert">{estado.erro}</div>}
      <div className="linha"><Enviar enviando={enviando} /><span role="status" aria-live="polite">{enviando && <small>Montando o simulado, aguarde...</small>}</span></div>
    </form>
  );
}
