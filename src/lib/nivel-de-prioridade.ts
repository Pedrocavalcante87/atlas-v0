import type { ClienteAgrupado } from '@/types';

// ---------------------------------------------------------------------------
// Crítica, alta, média ou baixa: o nível que a lista do dia mostra ao lado do prazo.
//
// Só EXIBIÇÃO. Quem ordena a fila é lib/prioridade.ts (dias em atraso × valor),
// e o nível é lido dessa mesma conta: não muda a ordem, a mensagem nem o que é
// gravado no envio, então não mexe em REGRA_VERSAO.
//
// Cada situação tem nível próprio: vencido é crítico ou alto, vence hoje é
// médio e a vencer é baixo. Antes os dois últimos dividiam o médio com parte dos
// vencidos, e a coluna não dizia quem já estava em atraso.
//
// Entre os vencidos é uma comparação com os outros de HOJE, não um corte em
// reais: o que é muito dinheiro para uma empresa é pouco para outra, e o Atlas
// não tem dado para escolher esse número. O terço de maior pontuação é crítico,
// os demais são altos. Pelo prazo sozinho não serviria: numa carteira em que
// todos passaram de 7 dias, todos sairiam iguais.
//
// O cliente entra pelo título mais atrasado dele.
// ---------------------------------------------------------------------------

export type NivelDePrioridade = 'critica' | 'alta' | 'media' | 'baixa';

/** O nível de quem ainda não venceu, que não depende dos outros clientes. */
export function nivelSemAtraso(dias: number): NivelDePrioridade {
  return dias === 0 ? 'media' : 'baixa';
}

/** Nível de cada cliente, por id. Espera a fila INTEIRA, antes de filtro e busca. */
export function niveisDePrioridade(
  fila: Pick<ClienteAgrupado, 'cliente' | 'scoreTotal' | 'diasAtrasoMax'>[],
): Map<string, NivelDePrioridade> {
  const pontos = fila.filter((g) => g.diasAtrasoMax > 0).map((g) => g.scoreTotal).sort((a, b) => b - a);
  // Quantos estão estritamente à frente de cada pontuação: a posição da primeira
  // vez que ela aparece, então empate fica no mesmo nível. Contar de novo para
  // cada cliente levava 2 s com 20 mil deles.
  const aFrente = new Map<number, number>();
  pontos.forEach((p, i) => {
    if (!aFrente.has(p)) aFrente.set(p, i);
  });

  return new Map(
    fila.map((g) => {
      if (g.diasAtrasoMax <= 0) return [g.cliente.id, nivelSemAtraso(g.diasAtrasoMax)];
      const parte = aFrente.get(g.scoreTotal)! / pontos.length;
      return [g.cliente.id, parte < 1 / 3 ? 'critica' : 'alta'];
    }),
  );
}
