"use client";
import { useEffect, useState } from "react";

/**
 * ASCII v2 (CRT): região em fósforo azul dessaturado com brilho e scanlines estáticos (ver `.crt` em globals.css).
 * "Ligar" (a tela abre de uma linha) roda uma vez por sessão do navegador; depois a região aparece direto.
 * Uso recomendado: entrada (landing, login) e carregamento. Telas de uso diário e leitura longa ficam no ASCII v1.
 */
export function Crt({ children, className = "", como: Tag = "div" }: { children: React.ReactNode; className?: string; como?: "div" | "section" }) {
  const [ligando, setLigando] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem("crt-ligado")) return;
      sessionStorage.setItem("crt-ligado", "1");
    } catch { /* sem sessionStorage (janela privada etc.): liga sempre, sem persistir */ }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setLigando(true);
    const t = setTimeout(() => setLigando(false), 500);
    return () => clearTimeout(t);
  }, []);
  return <Tag className={`crt ${ligando ? "is-on" : ""} ${className}`.trim()}>{children}</Tag>;
}
