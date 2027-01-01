// ---------------------------------------------------------------------------
// A linha em que a pessoa está trabalhando não pode sair do lugar.
//
// A ordem da fila é dias de atraso × valor, somados por cliente. Registrar o
// resultado de UM título baixa essa soma, e a releitura mandava o cliente para
// baixo na hora: numa carteira grande ele passava dos 50 desenhados e a linha
// sumia, com a data do título seguinte pela metade (reproduzido com 1.012
// clientes).
//
// Enquanto houver linha aberta, a fila guarda a ordem que já estava na tela.
// Fechada a última, volta a ser a do domínio (lib/prioridade.ts). Aqui nunca se
// acrescenta nem se tira cliente: quem está na fila é sempre a leitura nova.
// ---------------------------------------------------------------------------

/**
 * Os ids de `nova` na ordem relativa de `naTela`. Quem não estava na tela entra
 * logo depois de quem vem antes dele na ordem nova.
 */
export function manterOrdem(nova: string[], naTela: string[]): string[] {
  const presentes = new Set(nova);
  const conhecidos = new Set(naTela);
  const primeiros: string[] = [];
  const depoisDe = new Map<string, string[]>();
  let anterior: string | null = null;
  for (const id of nova) {
    if (conhecidos.has(id)) {
      anterior = id;
      continue;
    }
    if (anterior === null) primeiros.push(id);
    else depoisDe.set(anterior, [...(depoisDe.get(anterior) ?? []), id]);
  }
  return [
    ...primeiros,
    ...naTela.filter((id) => presentes.has(id)).flatMap((id) => [id, ...(depoisDe.get(id) ?? [])]),
  ];
}
