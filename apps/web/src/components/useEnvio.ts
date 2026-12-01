"use client";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

/**
 * Estado de "enviando" de um formulário que termina em redirecionamento (criar simulado). `useFormStatus` volta a `false`
 * assim que a ação do servidor responde, e a página seguinte ainda pode demorar: o aluno via o botão normal de novo e clicava
 * outra vez. Aqui o estado fica ligado do clique até a página mudar; só um erro devolvido pela ação (novo `estado`) o desliga.
 * Um segundo envio enquanto está ligado é barrado (inclusive pela tecla Enter).
 */
export function useEnvio(estado: unknown): { enviando: boolean; aoEnviar: (e: FormEvent) => void } {
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    setEnviando(false);
  }, [estado]);
  const aoEnviar = (e: FormEvent) => {
    if (enviando) {
      e.preventDefault();
      return;
    }
    setEnviando(true);
  };
  return { enviando, aoEnviar };
}
