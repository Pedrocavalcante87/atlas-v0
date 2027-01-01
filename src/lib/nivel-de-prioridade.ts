import type { ClienteAgrupado } from '@/types';

// ---------------------------------------------------------------------------
// Crítica, alta ou média: o nível que a lista do dia mostra ao lado do prazo.
//
// Só EXIBIÇÃO. Quem ordena a fila é lib/prioridade.ts (dias em atraso × valor),
// e o nível é lido dessa mesma conta: não muda a ordem, a mensagem nem o que é
// gravado no envio, então não mexe em REGRA_VERSAO.
//
// É uma comparação entre os clientes vencidos de HOJE, não um corte em reais: o
// que é muito dinheiro para uma empresa é pouco para outra, e o Atlas não tem
// dado para escolher esse número. O terço de maior pontuação é crítico, o
// seguinte é alto, e o resto é médio. Pelo prazo sozinho não serviria: numa
// carteira em que todos passaram de 7 dias, todos sairiam iguais.
//
// Quem ainda não venceu é sempre médio, mesmo sozinho na fila.
// ---------------------------------------------------------------------------

export type NivelDePrioridade = 'critica' | 'alta' | 'media';

/** Nível de cada cliente, por id. Espera a fila INTEIRA, antes de filtro e busca. */
export function niveisDePrioridade(
  fila: Pick<ClienteAgrupado, 'cliente' | 'scoreTotal' | 'diasAtrasoMax'>[],
): Map<string, NivelDePrioridade> {
  const pontos = fila.filter((g) => g.diasAtrasoMax > 0).map((g) => g.scoreTotal);

  return new Map(
    fila.map((g) => {
      if (g.diasAtrasoMax <= 0) return [g.cliente.id, 'media'];
      // Conta quem está estritamente à frente: empate fica no mesmo nível.
      const aFrente = pontos.filter((p) => p > g.scoreTotal).length;
      const parte = aFrente / pontos.length;
      return [g.cliente.id, parte < 1 / 3 ? 'critica' : parte < 2 / 3 ? 'alta' : 'media'];
    }),
  );
}
