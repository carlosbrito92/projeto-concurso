/**
 * Relógio da questão aberta, com pausa. Conta só o tempo em que a prova está de fato na tela:
 * ao pausar (aba em segundo plano, "Pausar e sair") o tempo para; ao retomar, continua de onde estava.
 * Puro: o relógio de parede entra por parâmetro, para testar sem esperar.
 */
export class Relogio {
  private acumulado = 0;
  private desde: number | null;
  private readonly agora: () => number;

  constructor(agora: () => number = () => performance.now(), iniciado = true) {
    this.agora = agora;
    this.desde = iniciado ? agora() : null;
  }

  get pausado(): boolean {
    return this.desde === null;
  }

  /** Milissegundos contados desde o último `zerar` (sem o tempo em pausa). */
  decorrido(): number {
    return this.acumulado + (this.desde === null ? 0 : this.agora() - this.desde);
  }

  pausar(): void {
    if (this.desde === null) return;
    this.acumulado += this.agora() - this.desde;
    this.desde = null;
  }

  retomar(): void {
    if (this.desde === null) this.desde = this.agora();
  }

  /** Recomeça a contagem (troca de questão). Se estava pausado, continua pausado. */
  zerar(): void {
    this.acumulado = 0;
    if (this.desde !== null) this.desde = this.agora();
  }
}
