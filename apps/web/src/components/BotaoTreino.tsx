"use client";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { treinarAction } from "@/app/(app)/actions";
import type { EstadoForm } from "@/app/(app)/actions";
import { Spinner } from "./Spinner";
import { useEnvio } from "./useEnvio";

function Enviar({ enviando, texto, nome }: { enviando: boolean; texto: string; nome: string }) {
  const { pending } = useFormStatus();
  const carregando = pending || enviando;
  return (
    <button type="submit" className="btn" disabled={carregando} aria-disabled={carregando} data-carregando={carregando}>
      {carregando ? (<><Spinner /> Montando...</>) : texto}
      <span className="so-leitor">: {nome}</span>
    </button>
  );
}

/**
 * Cria, com um toque, um simulado curto (10 questões) para treinar um assunto/disciplina fraco ou refazer os erros.
 * `nome` diz ao leitor de tela do que se trata (vários botões iguais na mesma página).
 */
export function BotaoTreino({ concursoSlug, escopo, id = "", texto, nome }: { concursoSlug: string; escopo: "assunto" | "disciplina" | "erros"; id?: string; texto: string; nome: string }) {
  const [estado, acao] = useActionState<EstadoForm, FormData>(treinarAction, { erro: null });
  const { enviando, aoEnviar } = useEnvio(estado);
  return (
    <form action={acao} onSubmit={aoEnviar} className="treino-form">
      <input type="hidden" name="concurso" value={concursoSlug} />
      <input type="hidden" name="escopo" value={escopo} />
      <input type="hidden" name="id" value={id} />
      <Enviar enviando={enviando} texto={texto} nome={nome} />
      <span role="status" aria-live="polite">{enviando && <small>Montando o treino, aguarde...</small>}</span>
      {estado.erro && <div className="erro-campo" role="alert">{estado.erro}</div>}
    </form>
  );
}
