"use client";
import { useEffect, useRef, useState } from "react";

const GLIFOS = "░▒▓<>/\\|+=*#01";

/**
 * ASCII v2 (CRT): o texto "decodifica" caractere por caractere, travando da esquerda para a direita, uma vez, ao entrar na tela.
 * A versão final fica em `.so-leitor` (leitor de tela) e a animada em `aria-hidden`. No servidor e com movimento reduzido
 * aparece o texto final direto. Largura fixa (mono) e espaços preservados: o layout não mexe.
 * `repetirACada` (ms): repete a decodificação nesse intervalo, só com a aba visível e o título na tela. Cada passada dura
 * menos de 1 s, então não há animação longa a pausar (WCAG 2.2.2); movimento reduzido nunca anima.
 */
export function Decodificar({ texto, duracao = 550, repetirACada }: { texto: string; duracao?: number; repetirACada?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visivel, setVisivel] = useState(texto);

  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let iniciou = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let naTela = false;
    const rodar = () => {
      cancelAnimationFrame(raf);
      const ini = performance.now();
      let ultimo = 0;
      const quadro = (t: number) => {
        const p = Math.min((t - ini) / duracao, 1);
        if (t - ultimo >= 40 || p === 1) {
          ultimo = t;
          const trava = Math.floor(p * texto.length);
          setVisivel([...texto].map((c, i) => (i < trava || c === " " ? c : GLIFOS[(Math.random() * GLIFOS.length) | 0])).join(""));
        }
        if (p < 1) raf = requestAnimationFrame(quadro);
      };
      raf = requestAnimationFrame(quadro);
    };
    const io = new IntersectionObserver((es) => {
      naTela = !!es[0]?.isIntersecting;
      if (naTela && !iniciou) {
        iniciou = true;
        rodar();
        if (repetirACada) timer = setInterval(() => { if (naTela && !document.hidden) rodar(); }, repetirACada);
      }
    });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); if (timer) clearInterval(timer); };
  }, [texto, duracao, repetirACada]);

  return (
    <>
      <span className="so-leitor">{texto}</span>
      <span ref={ref} aria-hidden="true">{visivel}</span>
    </>
  );
}
