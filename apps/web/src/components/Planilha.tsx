"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ALTURA_LINHA, LARGURA_MINIMA_PLANILHA, TITULO_PLANILHA, contarLinhas, cookieVisual, letraColuna, normalizarVisual, type Visual,
} from "@/lib/visual";

/**
 * Modo planilha ("NSFW"): o app ganha cara de planilha para quem quer praticar sem chamar atenção no desktop.
 * O estado é o atributo `data-visual` do <html> (posto antes do primeiro paint por um script no <head>);
 * todo o visual é CSS em globals.css, só a partir de LARGURA_MINIMA_PLANILHA. Aqui ficam o botão de troca,
 * o cromado decorativo (barra de fórmulas, letras das colunas, números das linhas) e o título da aba.
 */
const EVENTO = "visual-mudou";

function assinar(aviso: () => void) {
  window.addEventListener(EVENTO, aviso);
  return () => window.removeEventListener(EVENTO, aviso);
}
function useVisual(): Visual {
  return useSyncExternalStore(assinar, () => normalizarVisual(document.documentElement.dataset.visual), () => "padrao");
}

/** Só vale como "ativo" onde o CSS aplica o visual (desktop). */
function useDesktop(): boolean {
  return useSyncExternalStore(
    (aviso) => {
      const m = matchMedia(`(min-width: ${LARGURA_MINIMA_PLANILHA}px)`);
      m.addEventListener("change", aviso);
      return () => m.removeEventListener("change", aviso);
    },
    () => matchMedia(`(min-width: ${LARGURA_MINIMA_PLANILHA}px)`).matches,
    () => false,
  );
}
function useAtivo(): boolean {
  const planilha = useVisual() === "planilha";
  const desktop = useDesktop(); // sempre chamados, na mesma ordem (regra dos hooks)
  return planilha && desktop;
}

export function AlternarVisual() {
  const visual = useVisual();
  const ligado = visual === "planilha";
  function alternar() {
    const proximo: Visual = ligado ? "padrao" : "planilha";
    try { document.cookie = cookieVisual(proximo); } catch { /* sem cookie: vale só até recarregar */ }
    if (proximo === "planilha") document.documentElement.dataset.visual = "planilha";
    else delete document.documentElement.dataset.visual;
    window.dispatchEvent(new Event(EVENTO));
  }
  return (
    <button type="button" role="switch" aria-checked={ligado} className="alternar-visual" onClick={alternar}
      title="Visual de planilha, discreto, só no computador (NSFW)">
      <span aria-hidden="true" className="alternar-marca">{ligado ? "[■]" : "[ ]"}</span> NSFW
      <span className="so-leitor">: visual de planilha, para uso discreto no computador</span>
    </button>
  );
}

/** Título da aba: "Pasta1 - Planilha" enquanto o modo está ativo; o título real volta ao sair ou ao navegar para fora do modo. */
function useTituloDaAba(ativo: boolean) {
  useEffect(() => {
    if (!ativo) return;
    let real = document.title === TITULO_PLANILHA ? "" : document.title;
    const mascarar = () => {
      if (document.title !== TITULO_PLANILHA) { real = document.title; document.title = TITULO_PLANILHA; }
    };
    mascarar();
    const obs = new MutationObserver(mascarar);
    // observa o <head> inteiro: ao navegar, o Next troca o próprio nó <title>, não só o texto dele
    obs.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => { obs.disconnect(); if (real) document.title = real; };
  }, [ativo]);
}

/** Barra de fórmulas e letras das colunas: só enfeite (aria-hidden); o CSS a mostra apenas no modo planilha. */
export function CromadoPlanilha() {
  const ativo = useAtivo();
  useTituloDaAba(ativo);
  const colunas = Array.from({ length: 26 }, (_, i) => letraColuna(i + 1));
  return (
    <div className="xl-cromado" aria-hidden="true">
      <div className="xl-formula">
        <span className="xl-nome">A1</span>
        <span className="xl-fx">fx</span>
        <span className="xl-conteudo">=SE(B2=C2;1;0)</span>
      </div>
      <div className="xl-colunas">
        <span className="xl-canto" />
        {colunas.map((l) => <span key={l} className="xl-coluna">{l}</span>)}
      </div>
    </div>
  );
}

/** Corpo da página: no modo planilha ganha a calha com os números das linhas e as linhas de grade (CSS). */
export function CorpoPlanilha({ children }: { children: React.ReactNode }) {
  const ativo = useAtivo();
  const corpo = useRef<HTMLDivElement>(null);
  const [linhas, setLinhas] = useState(0);
  useEffect(() => {
    if (!ativo || !corpo.current) { setLinhas(0); return; }
    const el = corpo.current;
    const medir = () => setLinhas(contarLinhas(el.scrollHeight));
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, [ativo]);
  return (
    <div className="xl-corpo" ref={corpo}>
      {ativo && (
        <div className="xl-linhas" aria-hidden="true">
          {Array.from({ length: linhas }, (_, i) => <span key={i} style={{ height: ALTURA_LINHA }}>{i + 1}</span>)}
        </div>
      )}
      {children}
    </div>
  );
}
