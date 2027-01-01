// ---------------------------------------------------------------------------
// Resumo da lista do dia: os números do cabeçalho e dos indicadores da home.
//
// Domínio puro, sem I/O. Existe para que "quantos vencem hoje" e "quanto há
// em aberto" tenham uma definição só, testada, em vez de quatro `filter` e
// `reduce` soltos na página — foi assim que o texto de um card já disse uma
// coisa enquanto a conta fazia outra.
//
// As definições seguem `diasAtraso` de lib/prioridade.ts (positivo = vencido,
// 0 = vence hoje, negativo = ainda vai vencer):
//
//   vencidos    títulos da fila com atraso (diasAtraso > 0)
//   atrasoLongo, atrasoLeve
//               os vencidos divididos em atraso longo e leve, pelo corte
//               de `categorizarTitulo` — a regra não é repetida aqui
//   vencemHoje  títulos da fila que vencem hoje (diasAtraso === 0)
//   aVencer     títulos da fila que ainda vão vencer (diasAtraso < 0) —
//               normalmente até 3 dias; um título que voltou por promessa
//               vencida ou fim do silêncio entra aqui mesmo com vencimento
//               distante (exceção deliberada de estaNaFilaHoje)
//   naFila      os três acima, e quantos clientes eles somam
//   emAberto    TODO título não pago, na fila ou não: inclui promessa, sem
//               resposta e o que vence depois dos 3 dias
//
// Os números vêm de uma leitura que deu certo. Leitura que falhou nunca chega
// aqui: a página mostra a tela de indisponibilidade, e não um resumo zerado.
// ---------------------------------------------------------------------------

import { categorizarTitulo } from './prioridade';

export interface Soma {
  quantidade: number;
  valor: number;
}

export interface ResumoDoDia {
  vencidos: Soma;
  atrasoLongo: Soma;
  atrasoLeve: Soma;
  vencemHoje: Soma;
  aVencer: Soma;
  naFila: Soma & { clientes: number };
  emAberto: Soma;
}

interface TituloDaFila {
  diasAtraso: number;
  valor: number;
  cliente_id: string;
}

const vazia = (): Soma => ({ quantidade: 0, valor: 0 });

// Soma em centavos inteiros: somar reais em ponto flutuante acumula resto
// (0,1 + 0,2 = 0,30000000000000004), e o resumo é o número que mais aparece.
function somar(s: Soma, valor: number) {
  s.quantidade += 1;
  s.valor += Math.round(Number(valor) * 100);
}

const emReais = (s: Soma): Soma => ({ quantidade: s.quantidade, valor: s.valor / 100 });

/**
 * @param fila      títulos que estão na fila hoje (saída de `priorizarTitulos`)
 * @param naoPagos  todos os títulos com status diferente de `pago`
 */
export function resumirDia(fila: TituloDaFila[], naoPagos: { valor: number }[]): ResumoDoDia {
  const vencidos = vazia();
  const atrasoLongo = vazia();
  const atrasoLeve = vazia();
  const vencemHoje = vazia();
  const aVencer = vazia();
  const clientes = new Set<string>();

  for (const t of fila) {
    if (t.diasAtraso > 0) {
      somar(vencidos, t.valor);
      somar(categorizarTitulo(t.diasAtraso) === 'atraso_longo' ? atrasoLongo : atrasoLeve, t.valor);
    } else if (t.diasAtraso === 0) somar(vencemHoje, t.valor);
    else somar(aVencer, t.valor);
    clientes.add(t.cliente_id);
  }

  const emAberto = vazia();
  for (const t of naoPagos) somar(emAberto, t.valor);

  return {
    vencidos: emReais(vencidos),
    atrasoLongo: emReais(atrasoLongo),
    atrasoLeve: emReais(atrasoLeve),
    vencemHoje: emReais(vencemHoje),
    aVencer: emReais(aVencer),
    naFila: {
      quantidade: fila.length,
      valor: (vencidos.valor + vencemHoje.valor + aVencer.valor) / 100,
      clientes: clientes.size,
    },
    emAberto: emReais(emAberto),
  };
}
