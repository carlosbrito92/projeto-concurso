"use client";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { corrigirQuestaoAction } from "@/app/(app)/admin/actions";
import type { EstadoCorrecao } from "@/app/(app)/admin/actions";
import { LIMITE_REPORTE_TEXTO } from "@/lib/tipos";
import type { ConteudoQuestao } from "@/lib/tipos";
import { Spinner } from "./Spinner";

const LETRAS = "ABCDE";

function Enviar() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primario" disabled={pending} aria-disabled={pending} data-carregando={pending}>
      {pending ? (<><Spinner /> Salvando...</>) : "Salvar correção e fechar o reporte"}
    </button>
  );
}

/**
 * Corrige a questão a partir do reporte: grava a versão nova (as anteriores ficam), fecha o reporte como procedente e publica uma
 * entrada genérica no registro. Mesmo número de alternativas, na ordem original (A = primeira alternativa da prova).
 */
export function FormCorrigirQuestao({ id, conteudo }: { id: number; conteudo: ConteudoQuestao }) {
  const [estado, acao] = useActionState<EstadoCorrecao, FormData>(corrigirQuestaoAction, { erro: null, versao: null });
  const [anulada, setAnulada] = useState(conteudo.anulada);
  const ce = conteudo.tipo === "CertoErrado";
  return (
    <form action={acao} className="pilha-p">
      <input type="hidden" name="id" value={id} />
      <div className="campo">
        <label htmlFor={`ce${id}`}>Enunciado</label>
        <textarea id={`ce${id}`} name="enunciado" required defaultValue={conteudo.enunciado} rows={6} />
      </div>
      <div className="campo">
        <label htmlFor={`ct${id}`}>Texto de apoio (opcional)</label>
        <textarea id={`ct${id}`} name="textoApoio" defaultValue={conteudo.textoApoio ?? ""} rows={3} />
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="pilha-p">
        <legend className="rotulo">Alternativas (ordem original da prova) e gabarito</legend>
        {conteudo.alternativas.map((alt, i) => (
          <div key={i} className="linha" style={{ alignItems: "flex-start" }}>
            <input type="radio" id={`cg${id}-${i}`} name="correta" value={i} defaultChecked={conteudo.correta === i} disabled={anulada} aria-label={`Gabarito: alternativa ${LETRAS[i]}`} />
            <label htmlFor={`cg${id}-${i}`}><strong>{LETRAS[i]})</strong></label>
            {ce ? (
              <><input type="hidden" name="alternativa" value={alt} /><span>{alt}</span></>
            ) : (
              <textarea name="alternativa" defaultValue={alt} required rows={2} aria-label={`Texto da alternativa ${LETRAS[i]}`} style={{ flex: 1 }} />
            )}
          </div>
        ))}
        {anulada && <input type="hidden" name="correta" value={conteudo.correta ?? ""} />}
      </fieldset>
      <div className="marcador">
        <input type="checkbox" id={`ca${id}`} name="anulada" checked={anulada} onChange={(e) => setAnulada(e.target.checked)} />
        <label htmlFor={`ca${id}`}>Anular a questão (vale ponto para todos; o gabarito fica só como registro)</label>
      </div>
      <div className="campo">
        <label htmlFor={`cc${id}`}>Comentário do gabarito (opcional)</label>
        <textarea id={`cc${id}`} name="comentario" defaultValue={conteudo.comentario ?? ""} rows={3} />
      </div>
      <div className="campo">
        <label htmlFor={`cr${id}`}>Resposta ao aluno (obrigatória)</label>
        <textarea id={`cr${id}`} name="resposta" required minLength={3} maxLength={LIMITE_REPORTE_TEXTO} aria-describedby={`cr${id}-ajuda`} />
        <small id={`cr${id}-ajuda`} className="suave">Quem reportou lê isso em Meus reportes. Explique o que mudou sem colar o gabarito.</small>
      </div>
      <div className="campo">
        <label htmlFor={`cn${id}`}>Nota interna (opcional, só administradores veem)</label>
        <textarea id={`cn${id}`} name="nota" maxLength={LIMITE_REPORTE_TEXTO} />
      </div>
      {estado.erro && <div className="erro-campo" role="alert">{estado.erro}</div>}
      {estado.versao !== null && <div className="aviso aviso-info" role="status">Correção salva como versão {estado.versao}.</div>}
      <div><Enviar /></div>
    </form>
  );
}
