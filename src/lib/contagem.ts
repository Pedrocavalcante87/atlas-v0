// ---------------------------------------------------------------------------
// A conta por trás dos números animados (components/ui/AnimatedNumber.tsx).
//
// Domínio puro. A animação é só apresentação: o valor recebido nunca é
// alterado, e o último quadro é ele, não uma aproximação. Os quadros do meio
// andam em centavos inteiros, para nenhum deles mostrar fração de centavo.
//
// Os tempos moram aqui porque são os mesmos em todo lugar. Botão e hover (180
// a 220 ms) e entrada de bloco (280 ms) ficam em globals.css.
// ---------------------------------------------------------------------------

export const DURACAO_CONTAGEM_MS = 1100;

/** Rápido no começo, parando devagar: 1 em 1, sem passar do ponto. */
export function suavizar(t: number): number {
  const p = Math.min(1, Math.max(0, t));
  return 1 - (1 - p) ** 3;
}

/**
 * O número a mostrar em `t` (0 a 1) no caminho de `de` até `ate`.
 *
 * Com `t` 1 ou mais devolve `ate` tal como veio, sem passar por conta nenhuma.
 */
export function quadro(de: number, ate: number, t: number, casas: 0 | 2): number {
  if (t >= 1 || !Number.isFinite(de) || !Number.isFinite(ate)) return ate;
  const fator = casas === 2 ? 100 : 1;
  return Math.round((de + (ate - de) * suavizar(t)) * fator) / fator;
}

/**
 * Percentual inteiro para exibir. Arredonda para baixo: 199 de 200 é 99%, e
 * "100%" só aparece quando não falta ninguém.
 */
export function percentual(parte: number, todo: number): number {
  if (todo <= 0) return 0;
  return Math.min(100, Math.floor((parte * 100) / todo));
}
