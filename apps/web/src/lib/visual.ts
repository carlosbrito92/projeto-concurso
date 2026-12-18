/**
 * Visual do app: "padrao" (ASCII) ou "planilha" (apelido: NSFW), um layout de planilha para uso discreto no desktop.
 * A escolha vive num cookie (lido por um script no <head> antes do primeiro paint, sem flash) e no atributo
 * `data-visual` do <html>. Abaixo de LARGURA_MINIMA_PLANILHA o CSS ignora o atributo: planilha é só desktop.
 */
export type Visual = "padrao" | "planilha";

export const COOKIE_VISUAL = "visual";
export const LARGURA_MINIMA_PLANILHA = 1024;
export const ALTURA_LINHA = 24;
export const LARGURA_COLUNA = 100;
export const LARGURA_CALHA = 44;

export function normalizarVisual(valor: unknown): Visual {
  return valor === "planilha" ? "planilha" : "padrao";
}

/** A, B, ..., Z, AA, AB... (1 = A), como as colunas de uma planilha. */
export function letraColuna(n: number): string {
  let resto = Math.max(1, Math.floor(n));
  let letras = "";
  while (resto > 0) {
    const i = (resto - 1) % 26;
    letras = String.fromCharCode(65 + i) + letras;
    resto = Math.floor((resto - 1) / 26);
  }
  return letras;
}

/** Quantas linhas numeradas cabem na altura dada (com teto, para uma página enorme não gerar milhares de nós). */
export function contarLinhas(altura: number, teto = 600): number {
  if (!Number.isFinite(altura) || altura <= 0) return 0;
  return Math.min(teto, Math.ceil(altura / ALTURA_LINHA));
}

/** Título de aba do modo planilha. */
export const TITULO_PLANILHA = "Pasta1 - Planilha";

/** Script inline do <head>: aplica o visual salvo antes de pintar. Mantido aqui para ser testado. */
export const SCRIPT_VISUAL = `try{if(/(?:^|; )${COOKIE_VISUAL}=planilha(?:;|$)/.test(document.cookie))document.documentElement.dataset.visual="planilha"}catch(e){}`;

export function cookieVisual(visual: Visual): string {
  const base = `${COOKIE_VISUAL}=${visual}; path=/; SameSite=Lax`;
  return visual === "planilha" ? `${base}; max-age=31536000` : `${COOKIE_VISUAL}=; path=/; SameSite=Lax; max-age=0`;
}
