"use client";
import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { reportarQuestaoAction } from "@/app/(app)/actions";
import { LIMITE_REPORTE_TEXTO, MOTIVOS_REPORTE, ROTULO_MOTIVO } from "@/lib/tipos";
import type { MotivoReporte } from "@/lib/tipos";
import { Spinner } from "./Spinner";

/**
 * Reporte de problema na questão em tela. Vai para o administrador; a resposta dele aparece para o aluno em Meus reportes.
 * `letras`: as letras que o aluno vê nesta questão (opcional dizer qual alternativa tem o problema; o banco converte para a original).
 */
export function ReportarProblema({ simuladoId, posicao, letras, rotulo }: { simuladoId: string; posicao: number; letras: string[]; rotulo?: (l: string) => string }) {
  const id = useId();
  const [motivo, setMotivo] = useState<MotivoReporte>("gabarito");
  const [letra, setLetra] = useState("");
  const [texto, setTexto] = useState("");
  const [retorno, setRetorno] = useState<{ ok: boolean; texto: string } | null>(null);
  const [enviando, iniciar] = useTransition();

  const enviar = () =>
    iniciar(async () => {
      const r = await reportarQuestaoAction(simuladoId, posicao, motivo, texto, letra);
      if (r.ok) {
        setRetorno({ ok: true, texto: r.mensagem });
        setTexto("");
        setLetra("");
      } else {
        setRetorno({ ok: false, texto: r.erro });
      }
    });

  return (
    <details className="reporte">
      <summary>[!] Reportar problema nesta questão</summary>
      <div className="pilha-p" style={{ marginTop: "var(--e3)" }}>
        <p style={{ margin: 0 }}><small>Viu algo errado? Conte aqui. O reporte vai para a revisão e não interrompe seu simulado.</small></p>
        <div className="campo">
          <label htmlFor={`${id}-motivo`}>O que há de errado?</label>
          <select id={`${id}-motivo`} value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoReporte)}>
            {MOTIVOS_REPORTE.map((m) => <option key={m} value={m}>{ROTULO_MOTIVO[m]}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor={`${id}-letra`}>Qual alternativa? (opcional)</label>
          <select id={`${id}-letra`} value={letra} onChange={(e) => setLetra(e.target.value)}>
            <option value="">Não sei / a questão toda</option>
            {letras.map((l) => <option key={l} value={l}>{rotulo ? rotulo(l) : l}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor={`${id}-texto`}>Detalhes {motivo === "outro" ? "" : "(opcional)"}</label>
          <textarea id={`${id}-texto`} value={texto} maxLength={LIMITE_REPORTE_TEXTO} onChange={(e) => setTexto(e.target.value)} aria-describedby={`${id}-ajuda`} />
          <small id={`${id}-ajuda`} className="suave">{texto.length}/{LIMITE_REPORTE_TEXTO}. Se souber, diga qual trecho.</small>
        </div>
        <div className="linha">
          <button type="button" className="btn" onClick={enviar} disabled={enviando} aria-disabled={enviando} data-carregando={enviando}>
            {enviando ? (<><Spinner /> Enviando...</>) : "Enviar reporte"}
          </button>
        </div>
        <div role="status" aria-live="polite">
          {retorno && <div className={retorno.ok ? "aviso aviso-info" : "erro-campo"}>{retorno.texto}{retorno.ok && <> <Link href="/reportes">Ver Meus reportes</Link></>}</div>}
        </div>
      </div>
    </details>
  );
}
