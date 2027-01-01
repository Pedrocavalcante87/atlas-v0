// ---------------------------------------------------------------------------
// Geometria dos gráficos. Pura: recebe números, devolve posições.
//
// Os gráficos do Atlas são SVG e HTML escritos aqui, sem biblioteca: são dois
// formatos (linha e coluna), e a menor biblioteca do gênero pesaria mais do
// que a home inteira.
// ---------------------------------------------------------------------------

/**
 * Marcas do eixo, de zero até o topo, em números redondos. O topo fica sempre
 * igual ou acima do maior valor, senão a linha sairia do gráfico.
 */
export function marcasDoEixo(maior: number, divisoes = 3): number[] {
  if (!(maior > 0)) return [0, 1];
  const bruto = maior / divisoes;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto * (1 - 1e-9))!;
  const marcas = [0];
  while (marcas[marcas.length - 1] < maior * (1 - 1e-9)) {
    marcas.push(Number((marcas.length * passo).toPrecision(12)));
  }
  return marcas;
}

/** Como `marcasDoEixo`, para contagem: meia cobrança não existe. */
export function marcasInteiras(maior: number): number[] {
  return maior <= 3 ? Array.from({ length: Math.max(1, Math.ceil(maior)) + 1 }, (_, i) => i)
    : marcasDoEixo(maior).every(Number.isInteger) ? marcasDoEixo(maior) : marcasDoEixo(maior, 2).map(Math.ceil);
}

/** Posição horizontal do item `i` de `n`, de 0 a 100. Um item só fica no meio. */
export function posicaoX(i: number, n: number): number {
  return n <= 1 ? 50 : (i / (n - 1)) * 100;
}

/** Traço da linha num quadro de 100 por 100, com o zero embaixo. */
export function tracoDaLinha(valores: number[], topo: number): string {
  return valores
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${posicaoX(i, valores.length).toFixed(3)} ${(100 - (v / topo) * 100).toFixed(3)}`)
    .join(' ');
}

/** Índice do ponto mais perto de `fracao` (0 a 1) da largura. */
export function pontoMaisPerto(fracao: number, n: number): number {
  return Math.min(n - 1, Math.max(0, Math.round(fracao * (n - 1))));
}

/** "R$ 12 mil", "R$ 1,2 mi": só para eixo. O valor exato vai na dica e na tabela. */
export function moedaCurta(valor: number): string {
  const casas = { maximumFractionDigits: 1 };
  if (valor >= 1_000_000) return `R$ ${(valor / 1_000_000).toLocaleString('pt-BR', casas)} mi`;
  if (valor >= 1_000) return `R$ ${(valor / 1_000).toLocaleString('pt-BR', casas)} mil`;
  return `R$ ${valor.toLocaleString('pt-BR', casas)}`;
}
