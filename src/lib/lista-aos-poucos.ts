// ---------------------------------------------------------------------------
// Quantos clientes a fila desenha de uma vez. Com 1.008 clientes, desenhar
// todos dava 73 mil elementos e uma página de 191 mil pixels no celular.
//
// Isto só decide o que é DESENHADO. Filtro, busca, contagens, totais e ordem
// continuam calculados sobre a fila inteira.
// ---------------------------------------------------------------------------

export const CLIENTES_POR_VEZ = 50;

/**
 * Quantos desenhar: os pedidos pela pessoa, e sempre até o próximo a cobrar.
 * Sem a segunda parte, depois de 50 cobranças a tela mostraria só quem já foi
 * contatado, e o resto do trabalho ficaria atrás de um botão.
 *
 * `posicaoDoProximo` é o índice dele entre os clientes à vista, ou -1.
 */
export function quantosDesenhar(pedidos: number, posicaoDoProximo: number, total: number): number {
  const ateOProximo = Math.ceil((posicaoDoProximo + 1) / CLIENTES_POR_VEZ) * CLIENTES_POR_VEZ;
  return Math.min(total, Math.max(pedidos, ateOProximo));
}
