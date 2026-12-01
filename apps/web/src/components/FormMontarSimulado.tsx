"use client";
import { useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { criarSimuladoMateriaAction } from "@/app/(app)/actions";
import type { EstadoForm } from "@/app/(app)/actions";
import { contagemPorBanca, contagemPorConcurso, contagemPorMateria, totalDisponivel, totalNoOutroFormato } from "@/lib/filtro-simulado";
import type { FiltroSimulado, LinhaCatalogo } from "@/lib/filtro-simulado";
import { FORMATOS, ROTULO_FORMATO } from "@/lib/simulado-materia";
import type { FormatoSimulado } from "@/lib/simulado-materia";
import type { ConfigModelo, ModeloSalvo } from "@/lib/modelos";
import type { MateriaGeral } from "@/lib/tipos";
import { ListaModelos, SalvarModelo } from "./ModelosSimulado";
import { useEnvio } from "./useEnvio";
import { Spinner } from "./Spinner";

export interface GrupoOpcao {
  slug: string;
  nome: string;
  /** Slugs das matérias do grupo que existem no catálogo. */
  materias: string[];
}

export interface ConcursoOpcao {
  slug: string;
  rotulo: string;
  banca: string;
  ano: number;
}

function Enviar({ desabilitado, enviando }: { desabilitado: boolean; enviando: boolean }) {
  const { pending } = useFormStatus();
  const carregando = pending || enviando;
  const off = carregando || desabilitado;
  // Botão secundário: o primário da tela é "Começar simulado" do concurso.
  return (
    <button type="submit" className="btn" disabled={off} aria-disabled={off} data-carregando={carregando}>
      {carregando ? (<><Spinner /> Montando o simulado...</>) : "Começar este simulado"}
    </button>
  );
}

/** Caixa que marca/desmarca um grupo inteiro; fica "parcial" quando só parte das matérias está marcada. */
function CaixaGrupo({ id, marcadas, total, onChange, children }: { id: string; marcadas: number; total: number; onChange: (v: boolean) => void; children: React.ReactNode }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = marcadas > 0 && marcadas < total;
  }, [marcadas, total]);
  return (
    <div className="marcador">
      <input ref={ref} type="checkbox" id={id} checked={total > 0 && marcadas === total} disabled={total === 0} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}>{children}</label>
    </div>
  );
}

/**
 * Montar simulado por banca e matérias, de vários concursos. As matérias vêm agrupadas por disciplina (Português, Direito...)
 * e cada linha mostra quantas questões existem com os filtros atuais; os números mudam na hora. Múltipla escolha e
 * Certo/Errado não se misturam (regras de nota diferentes): o formato é uma escolha, e a tela avisa quando está vazio.
 */
export function FormMontarSimulado({ materias, grupos, concursos, catalogo, modelos }: { materias: MateriaGeral[]; grupos: GrupoOpcao[]; concursos: ConcursoOpcao[]; catalogo: LinhaCatalogo[]; modelos: ModeloSalvo[] }) {
  const id = useId();
  const [estado, acao] = useActionState<EstadoForm, FormData>(criarSimuladoMateriaAction, { erro: null });
  const { enviando, aoEnviar } = useEnvio(estado);
  const [formato, setFormato] = useState<FormatoSimulado>("multipla");
  const [ano, setAno] = useState("");
  const [bancas, setBancas] = useState<string[]>([]);
  const [marcadosConcursos, setMarcadosConcursos] = useState<string[]>(() => concursos.map((c) => c.slug));
  const [sel, setSel] = useState<string[]>([]);
  const [n, setN] = useState("10");
  const topo = useRef<HTMLDivElement>(null);

  const todosConcursos = marcadosConcursos.length === concursos.length;
  const filtro: FiltroSimulado = useMemo(
    () => ({ formato, bancas, concursos: todosConcursos ? [] : marcadosConcursos, anoMinimo: ano ? Number(ano) : null }),
    [formato, bancas, todosConcursos, marcadosConcursos, ano],
  );
  const porSlug = useMemo(() => new Map(materias.map((m) => [m.slug, m])), [materias]);
  const selecionadas = useMemo(() => sel.map((s) => porSlug.get(s)).filter((m): m is MateriaGeral => !!m), [sel, porSlug]);

  const nMateria = useMemo(() => contagemPorMateria(catalogo, materias, filtro), [catalogo, materias, filtro]);
  const nBanca = useMemo(() => contagemPorBanca(catalogo, selecionadas.length > 0 ? selecionadas : materias, filtro), [catalogo, selecionadas, materias, filtro]);
  const nConcurso = useMemo(() => contagemPorConcurso(catalogo, selecionadas.length > 0 ? selecionadas : materias, filtro), [catalogo, selecionadas, materias, filtro]);
  // Os mesmos números no OUTRO formato: quando algo zera por causa do formato (ex.: CRC é Certo ou Errado e o padrão é múltipla
  // escolha), a tela diz onde estão as questões em vez de mostrar um 0 sem explicação.
  const outroFormato: FormatoSimulado = formato === "multipla" ? "certo_errado" : "multipla";
  const filtroOutro = useMemo(() => ({ ...filtro, formato: outroFormato }), [filtro, outroFormato]);
  const baseContagem = selecionadas.length > 0 ? selecionadas : materias;
  const nMateriaO = useMemo(() => contagemPorMateria(catalogo, materias, filtroOutro), [catalogo, materias, filtroOutro]);
  const nBancaO = useMemo(() => contagemPorBanca(catalogo, baseContagem, filtroOutro), [catalogo, baseContagem, filtroOutro]);
  const nConcursoO = useMemo(() => contagemPorConcurso(catalogo, baseContagem, filtroOutro), [catalogo, baseContagem, filtroOutro]);
  const rotuloOutro = ROTULO_FORMATO[outroFormato].toLowerCase();
  const etiqueta = (n: number, o: number, unidade = "") => (n === 0 && o > 0 ? `(0${unidade} · ${o} em ${rotuloOutro})` : `(${n}${unidade})`);
  const total = useMemo(() => totalDisponivel(catalogo, selecionadas, filtro), [catalogo, selecionadas, filtro]);
  const outro = useMemo(() => totalNoOutroFormato(catalogo, selecionadas, filtro), [catalogo, selecionadas, filtro]);

  const nomesBancas = useMemo(() => [...new Set(concursos.map((c) => c.banca))].sort((a, b) => a.localeCompare(b, "pt-BR")), [concursos]);
  const anos = useMemo(() => [...new Set(concursos.map((c) => c.ano))].sort((a, b) => a - b), [concursos]);

  const alternar = (lista: string[], valor: string, ligado: boolean) => (ligado ? [...new Set([...lista, valor])] : lista.filter((x) => x !== valor));
  const marcaveis = (g: GrupoOpcao) => g.materias.filter((s) => (nMateria[s] ?? 0) > 0 || sel.includes(s));

  const nomeMateria = (slug: string) => porSlug.get(slug)?.nome ?? slug;
  const materiasExistentes = useMemo(() => new Set(materias.map((m) => m.slug)), [materias]);
  const concursosExistentes = useMemo(() => new Set(concursos.map((c) => c.slug)), [concursos]);
  /** Traz os filtros de um modelo de volta ao seletor, para o aluno ajustar antes de começar. */
  const aplicarModelo = (c: ConfigModelo) => {
    setFormato(c.formato);
    setAno(c.ano !== null ? String(c.ano) : "");
    setBancas(c.bancas);
    setMarcadosConcursos(c.concursos.length > 0 ? c.concursos : concursos.map((x) => x.slug));
    setSel(c.materias);
    setN(String(c.n));
    topo.current?.scrollIntoView({ block: "start" });
  };
  const atual: ConfigModelo = { materias: sel, bancas, concursos: todosConcursos ? [] : marcadosConcursos, formato, n: Number(n), ano: ano ? Number(ano) : null };

  const semMateria = selecionadas.length === 0;
  const vazio = !semMateria && total === 0;

  return (
    <div className="pilha" ref={topo}>
      <ListaModelos modelos={modelos} nomeMateria={nomeMateria} materiasExistentes={materiasExistentes} concursosExistentes={concursosExistentes} onAjustar={aplicarModelo} />
      <form action={acao} onSubmit={aoEnviar} className="pilha" aria-describedby={estado.erro ? `${id}-erro` : undefined}>
      <input type="hidden" name="concursosListados" value="1" />

      <fieldset className="pilha-p" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="rotulo" style={{ margin: 0 }}>1. Banca <span className="suave">(vazio = todas)</span></legend>
        <div className="linha">
          {nomesBancas.map((b) => (
            <div key={b} className="marcador">
              <input type="checkbox" id={`${id}-b-${b}`} name="bancas" value={b} checked={bancas.includes(b)} onChange={(e) => setBancas((l) => alternar(l, b, e.target.checked))} />
              <label htmlFor={`${id}-b-${b}`}>{b} <small>{etiqueta(nBanca[b] ?? 0, nBancaO[b] ?? 0)}</small></label>
            </div>
          ))}
        </div>
      </fieldset>

      <fieldset className="pilha-p" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="rotulo" style={{ margin: 0 }}>2. Matérias, por disciplina</legend>
        {grupos.map((g) => {
          const marcadas = g.materias.filter((s) => sel.includes(s)).length;
          const ativas = marcaveis(g);
          return (
            <details key={g.slug} className="catalogo" open={marcadas > 0 || undefined}>
              <summary>{g.nome} <small className="suave">({marcadas} de {g.materias.length} marcadas)</small></summary>
              <div className="pilha-p" style={{ marginTop: "var(--e3)" }}>
                {g.materias.length > 1 && (
                  <CaixaGrupo
                    id={`${id}-g-${g.slug}`}
                    marcadas={g.materias.filter((s) => sel.includes(s)).length}
                    total={ativas.length}
                    onChange={(v) => setSel((l) => (v ? [...new Set([...l, ...ativas])] : l.filter((s) => !g.materias.includes(s))))}
                  >
                    <strong>Todas de {g.nome}</strong>
                  </CaixaGrupo>
                )}
                {g.materias.map((s) => {
                  const m = porSlug.get(s);
                  if (!m) return null;
                  const n = nMateria[s] ?? 0;
                  return (
                    <div key={s} className="marcador">
                      <input type="checkbox" id={`${id}-m-${s}`} name="materias" value={s} checked={sel.includes(s)} disabled={n === 0 && !sel.includes(s)} onChange={(e) => setSel((l) => alternar(l, s, e.target.checked))} />
                      <label htmlFor={`${id}-m-${s}`}>{m.nome} <small>{etiqueta(n, nMateriaO[s] ?? 0, n === 1 ? " questão" : " questões")}</small></label>
                    </div>
                  );
                })}
              </div>
            </details>
          );
        })}
      </fieldset>

      <div className="grade">
        <div className="campo col-4">
          <label htmlFor={`${id}-formato`}>Formato</label>
          <select id={`${id}-formato`} name="formato" value={formato} onChange={(e) => setFormato(e.target.value as FormatoSimulado)}>
            {FORMATOS.map((f) => <option key={f} value={f}>{ROTULO_FORMATO[f]}</option>)}
          </select>
        </div>
        <div className="campo col-4">
          <label htmlFor={`${id}-n`}>Quantas questões</label>
          <select id={`${id}-n`} name="n" value={n} onChange={(e) => setN(e.target.value)}>
            {[5, 10, 20, 30, 50].map((n) => <option key={n} value={n}>{n} questões</option>)}
          </select>
        </div>
        <div className="campo col-4">
          <label htmlFor={`${id}-ano`}>Provas a partir de</label>
          <select id={`${id}-ano`} name="ano" value={ano} onChange={(e) => setAno(e.target.value)}>
            <option value="">Qualquer ano</option>
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </div>

      <details className="catalogo">
        <summary>Concursos ({marcadosConcursos.length} de {concursos.length})</summary>
        <div className="pilha-p" style={{ marginTop: "var(--e3)" }}>
          {concursos.map((c) => (
            <div key={c.slug} className="marcador">
              <input type="checkbox" id={`${id}-c-${c.slug}`} name="concursos" value={c.slug} checked={marcadosConcursos.includes(c.slug)} onChange={(e) => setMarcadosConcursos((l) => alternar(l, c.slug, e.target.checked))} />
              <label htmlFor={`${id}-c-${c.slug}`}>{c.rotulo} <small>{etiqueta(nConcurso[c.slug] ?? 0, nConcursoO[c.slug] ?? 0)}</small></label>
            </div>
          ))}
        </div>
      </details>

      <div role="status" aria-live="polite">
        {semMateria ? (
          <p className="suave" style={{ margin: 0 }}>Marque pelo menos uma matéria para ver quantas questões há.</p>
        ) : vazio ? (
          <p style={{ margin: 0 }}>
            <strong>[!] Nenhuma questão</strong> de {selecionadas.map((m) => m.nome).join(", ")} em {ROTULO_FORMATO[formato].toLowerCase()} com esses filtros.
            {outro.total > 0 ? ` Há ${outro.total} em ${ROTULO_FORMATO[outro.formato].toLowerCase()}: troque o formato.` : " Tente outra banca, concurso ou ano."}
          </p>
        ) : (
          <p style={{ margin: 0 }}><strong>{total} {total === 1 ? "questão disponível" : "questões disponíveis"}</strong> em {selecionadas.length} {selecionadas.length === 1 ? "matéria" : "matérias"}. As questões se espalham entre os concursos marcados.</p>
        )}
      </div>

      {estado.erro && <div id={`${id}-erro`} className="erro-campo" role="alert">{estado.erro}</div>}
      <div className="linha">
        <Enviar desabilitado={semMateria || vazio} enviando={enviando} />
        <span role="status" aria-live="polite">{enviando && <small>Montando o simulado, aguarde...</small>}</span>
        <small className="suave">O relatório deste simulado fica separado do panorama de cada concurso.</small>
      </div>
      </form>
      <SalvarModelo atual={atual} total={modelos.length} />
    </div>
  );
}
