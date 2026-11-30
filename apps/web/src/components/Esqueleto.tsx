"use client";
import { useEffect, useState } from "react";

const CABECA = ["▒", "▓", "▓", "▒"]; // ░ → ▒ → ▓ → ▒ → ░ da esquerda para a direita

/** Linha de esqueleto: `░` com uma varredura que passa da esquerda para a direita (ASCII v2). Estática com movimento reduzido. */
function linhaVarrida(n: number, passo: number | null): string {
  const base = Array.from({ length: n }, () => "░");
  if (passo === null) return base.join("");
  const pos = passo % (n + CABECA.length * 2) - CABECA.length;
  CABECA.forEach((c, i) => { const j = pos + i; if (j >= 0 && j < n) base[j] = c; });
  return base.join("");
}

/** Esqueleto ASCII para páginas (skeleton > spinner em página inteira), com varredura a cada ~1,2 s. */
export function Esqueleto({ linhas = 4, titulo = true }: { linhas?: number; titulo?: boolean }) {
  const [passo, setPasso] = useState<number | null>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let i = 0;
    setPasso(0);
    const t = setInterval(() => setPasso(++i), 60);
    return () => clearInterval(t);
  }, []);
  const tamanhos = [...(titulo ? [28] : []), ...Array.from({ length: linhas }, (_, i) => 60 - ((i * 13) % 25))];
  return (
    <div role="status" aria-live="polite" className="pilha-p">
      <span className="so-leitor">Carregando...</span>
      {tamanhos.map((n, i) => (
        <div key={i} className="esqueleto" aria-hidden="true">{linhaVarrida(n, passo === null ? null : passo - i * 3)}</div>
      ))}
    </div>
  );
}
