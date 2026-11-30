"use client";
import { useActionState, useId, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { criarSimuladoMateriaAction } from "@/app/(app)/actions";
import type { EstadoForm } from "@/app/(app)/actions";
import { FORMATOS, ROTULO_FORMATO } from "@/lib/simulado-materia";
import { Spinner } from "./Spinner";

export interface MateriaOpcao {
  slug: string;
  nome: string;
  /** Concursos que cobram a matéria. */
  concursos: string[];
}

export interface ConcursoOpcao {
  slug: string;
  rotulo: string;
  banca: string;
  ano: number;
}

function Enviar() {
  const { pending } = useFormStatus();
  // Botão secundário: o primário da tela é "Começar simulado" do concurso.
  return (
    <button type="submit" className="btn" disabled={pending} aria-disabled={pending} data-carregando={pending}>
      {pending ? (<><Spinner /> Montando o simulado...</>) : "Começar simulado por matéria"}
    </button>
  );
}

/**
 * Simulado por matéria com questões de vários concursos. Os concursos listados são os que cobram a matéria escolhida;
 * desmarcar um deles o tira do sorteio. Múltipla escolha e Certo/Errado não se misturam (regras de nota diferentes).
 */
export function FormSimuladoMateria({ materias, concursos }: { materias: MateriaOpcao[]; concursos: ConcursoOpcao[] }) {
  const id = useId();
  const [estado, acao] = useActionState<EstadoForm, FormData>(criarSimuladoMateriaAction, { erro: null });
  const [materia, setMateria] = useState("");
  const daMateria = useMemo(() => {
    const m = materias.find((x) => x.slug === materia);
    return m ? concursos.filter((c) => m.concursos.includes(c.slug)) : [];
  }, [materia, materias, concursos]);
  const bancas = useMemo(() => [...new Set(concursos.map((c) => c.banca))].sort(), [concursos]);
  const anos = useMemo(() => [...new Set(concursos.map((c) => c.ano))].sort((a, b) => a - b), [concursos]);

  return (
    <form action={acao} className="pilha" aria-describedby={estado.erro ? `${id}-erro` : undefined}>
      <div className="grade">
        <div className="campo col-6">
          <label htmlFor={`${id}-materia`}>Matéria</label>
          <select id={`${id}-materia`} name="materia" value={materia} onChange={(e) => setMateria(e.target.value)} required>
            <option value="">Escolha a matéria</option>
            {materias.map((m) => <option key={m.slug} value={m.slug}>{m.nome} ({m.concursos.length} {m.concursos.length === 1 ? "concurso" : "concursos"})</option>)}
          </select>
        </div>
        <div className="campo col-6">
          <label htmlFor={`${id}-formato`}>Formato</label>
          <select id={`${id}-formato`} name="formato" defaultValue="multipla">
            {FORMATOS.map((f) => <option key={f} value={f}>{ROTULO_FORMATO[f]}</option>)}
          </select>
        </div>
        <div className="campo col-4">
          <label htmlFor={`${id}-n`}>Quantas questões</label>
          <select id={`${id}-n`} name="n" defaultValue="10">
            {[5, 10, 20, 30, 50].map((n) => <option key={n} value={n}>{n} questões</option>)}
          </select>
        </div>
        <div className="campo col-4">
          <label htmlFor={`${id}-banca`}>Banca</label>
          <select id={`${id}-banca`} name="banca" defaultValue="">
            <option value="">Todas</option>
            {bancas.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        <div className="campo col-4">
          <label htmlFor={`${id}-ano`}>Provas a partir de</label>
          <select id={`${id}-ano`} name="ano" defaultValue="">
            <option value="">Qualquer ano</option>
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </div>
      {daMateria.length > 0 && (
        <div role="group" aria-labelledby={`${id}-conc`} className="pilha-p">
          <span id={`${id}-conc`} className="rotulo" style={{ margin: 0 }}>Concursos ({daMateria.length})</span>
          <input type="hidden" name="concursosListados" value="1" />
          {daMateria.map((c) => (
            <div key={`${materia}-${c.slug}`} className="marcador">
              <input type="checkbox" id={`${id}-c-${c.slug}`} name="concursos" value={c.slug} defaultChecked />
              <label htmlFor={`${id}-c-${c.slug}`}>{c.rotulo}</label>
            </div>
          ))}
        </div>
      )}
      <p className="suave" style={{ margin: 0 }}><small>As questões se espalham entre os concursos marcados. O relatório deste simulado fica separado do panorama de cada concurso.</small></p>
      {estado.erro && <div id={`${id}-erro`} className="erro-campo" role="alert">{estado.erro}</div>}
      <div><Enviar /></div>
    </form>
  );
}
