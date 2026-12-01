"use client";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { apagarModeloAction, criarSimuladoMateriaAction, salvarModeloAction } from "@/app/(app)/actions";
import type { EstadoForm, EstadoModelo } from "@/app/(app)/actions";
import { ajustarAoCatalogo, MAX_MODELOS, MAX_NOME_MODELO, resumoDoModelo } from "@/lib/modelos";
import type { ConfigModelo, ModeloSalvo } from "@/lib/modelos";
import { Spinner } from "./Spinner";

/** Campos escondidos que repetem os filtros de um modelo (ou os atuais) para as ações do servidor. */
export function CamposDoModelo({ c }: { c: ConfigModelo }) {
  return (
    <>
      {c.materias.map((m) => <input key={`m-${m}`} type="hidden" name="materias" value={m} />)}
      {c.bancas.map((b) => <input key={`b-${b}`} type="hidden" name="bancas" value={b} />)}
      {c.concursos.map((x) => <input key={`c-${x}`} type="hidden" name="concursos" value={x} />)}
      <input type="hidden" name="formato" value={c.formato} />
      <input type="hidden" name="n" value={c.n} />
      <input type="hidden" name="ano" value={c.ano ?? ""} />
    </>
  );
}

function Comecar({ desabilitado, enviando }: { desabilitado: boolean; enviando: boolean }) {
  const { pending } = useFormStatus();
  const carregando = pending || enviando;
  const off = carregando || desabilitado;
  return (
    <button type="submit" className="btn" disabled={off} aria-disabled={off} data-carregando={carregando}>
      {carregando ? (<><Spinner /> Montando...</>) : "Começar"}
    </button>
  );
}

function Apagar({ nome }: { nome: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-fantasma" disabled={pending} aria-disabled={pending} data-carregando={pending} aria-label={`Confirmar: apagar o modelo ${nome}`}>
      {pending ? (<><Spinner /> Apagando...</>) : "Confirmar apagar"}
    </button>
  );
}

/**
 * "Meus modelos": filtros salvos, com um toque para começar o simulado, ou para trazer os filtros de volta ao seletor e ajustar.
 * Modelo antigo se ajusta ao catálogo de hoje: matéria ou concurso que sumiu sai do modelo e a linha avisa.
 */
export function ListaModelos({ modelos, nomeMateria, materiasExistentes, concursosExistentes, onAjustar }: {
  modelos: ModeloSalvo[];
  nomeMateria: (slug: string) => string;
  materiasExistentes: ReadonlySet<string>;
  concursosExistentes: ReadonlySet<string>;
  onAjustar: (c: ConfigModelo) => void;
}) {
  const [estadoIniciar, iniciar] = useActionState<EstadoForm, FormData>(criarSimuladoMateriaAction, { erro: null });
  const [estadoApagar, apagar] = useActionState<EstadoModelo, FormData>(apagarModeloAction, { ok: null, erro: null });
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [iniciando, setIniciando] = useState<string | null>(null); // modelo cujo simulado está sendo montado (até a página mudar)
  useEffect(() => {
    setIniciando(null); // erro devolvido pela ação libera os botões
  }, [estadoIniciar]);

  if (modelos.length === 0) return null;
  return (
    <section className="pilha-p" aria-labelledby="meus-modelos">
      <h3 id="meus-modelos" className="rotulo" style={{ margin: 0 }}>Meus modelos ({modelos.length} de {MAX_MODELOS})</h3>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, maxWidth: "none" }} className="pilha-p">
        {modelos.map((m) => {
          const aj = ajustarAoCatalogo(m.config, { materias: materiasExistentes, concursos: concursosExistentes });
          return (
            <li key={m.id} className="pilha-p" style={{ borderTop: "1px dashed var(--linha)", paddingTop: "var(--e3)" }}>
              <div>
                <strong>{m.nome}</strong>
                <br />
                <small className="suave">{resumoDoModelo(aj.config, nomeMateria)}</small>
                {aj.descartadas > 0 && <><br /><small>[!] {aj.descartadas} {aj.descartadas === 1 ? "item deste modelo não existe mais e foi" : "itens deste modelo não existem mais e foram"} deixados de fora.</small></>}
                {!aj.usavel && <><br /><small>[!] Nenhuma das matérias deste modelo existe mais. Apague-o e salve outro.</small></>}
              </div>
              <div className="linha" style={{ gap: "var(--e2)" }}>
                <form action={iniciar} onSubmit={(e) => { if (iniciando) e.preventDefault(); else setIniciando(m.id); }}>
                  <CamposDoModelo c={aj.config} />
                  <Comecar desabilitado={!aj.usavel || (iniciando !== null && iniciando !== m.id)} enviando={iniciando === m.id} />
                </form>
                <button type="button" className="btn btn-fantasma" disabled={!aj.usavel} aria-disabled={!aj.usavel} onClick={() => onAjustar(aj.config)} aria-label={`Ajustar os filtros do modelo ${m.nome}`}>Ajustar</button>
                {confirmando === m.id ? (
                  <form action={apagar} onSubmit={() => setConfirmando(null)} className="linha">
                    <input type="hidden" name="id" value={m.id} />
                    <Apagar nome={m.nome} />
                    <button type="button" className="btn btn-fantasma" onClick={() => setConfirmando(null)}>Cancelar</button>
                  </form>
                ) : (
                  <button type="button" className="btn btn-fantasma" onClick={() => setConfirmando(m.id)} aria-label={`Apagar o modelo ${m.nome}`}>Apagar</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div role="status" aria-live="polite">
        {iniciando && <small>Montando o simulado, aguarde...</small>}
        {estadoApagar.ok && <small>{estadoApagar.ok}</small>}
      </div>
      {(estadoIniciar.erro || estadoApagar.erro) && <div className="erro-campo" role="alert">{estadoIniciar.erro ?? estadoApagar.erro}</div>}
    </section>
  );
}

function Salvar({ desabilitado }: { desabilitado: boolean }) {
  const { pending } = useFormStatus();
  const off = pending || desabilitado;
  return (
    <button type="submit" className="btn btn-fantasma" disabled={off} aria-disabled={off} data-carregando={pending}>
      {pending ? (<><Spinner /> Salvando...</>) : "Salvar como modelo"}
    </button>
  );
}

/** Salva os filtros atuais do seletor com um nome. Fica fora do <form> principal (formulários não se aninham). */
export function SalvarModelo({ atual, total }: { atual: ConfigModelo; total: number }) {
  const [estado, salvar] = useActionState<EstadoModelo, FormData>(salvarModeloAction, { ok: null, erro: null });
  const cheio = total >= MAX_MODELOS;
  const semMateria = atual.materias.length === 0;
  return (
    <form action={salvar} className="pilha-p" aria-label="Salvar como modelo">
      <CamposDoModelo c={atual} />
      <div className="campo">
        <label htmlFor="nome-modelo">Nome do modelo <small className="suave">(para refazer depois com um toque)</small></label>
        <input id="nome-modelo" name="nome" type="text" maxLength={MAX_NOME_MODELO} autoComplete="off" disabled={cheio} placeholder="Ex.: Português + Informática, 20 questões" />
      </div>
      <div className="linha">
        <Salvar desabilitado={semMateria || cheio} />
        {cheio && <small>Você já tem {MAX_MODELOS} modelos. Apague um para salvar outro.</small>}
        {!cheio && semMateria && <small className="suave">Marque pelo menos uma matéria para salvar.</small>}
      </div>
      <div role="status" aria-live="polite">{estado.ok && <small>{estado.ok}</small>}</div>
      {estado.erro && <div className="erro-campo" role="alert">{estado.erro}</div>}
    </form>
  );
}
