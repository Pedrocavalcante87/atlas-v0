// ---------------------------------------------------------------------------
// A carteira em aberto vista de duas formas: por vencimento e por
// cliente. Domínio puro, para os painéis da lista do dia.
//
// A diferença para `resumo-do-dia.ts` é o universo: lá é a FILA de hoje; aqui
// é todo título não pago, inclusive o que está fora da fila por promessa, por
// silêncio ou por vencer mais adiante. Por isso os dois totais daqui somam o
// indicador "Em aberto", e não a faixa "A cobrar hoje".
//
// As faixas são as de um relatório de contas a receber comum, dos dois lados
// de hoje. A quebra de 7 dias de atraso vem de `categorizarTitulo`; as outras
// são só de exibição e não mudam prioridade nenhuma.
// ---------------------------------------------------------------------------

import { calcularDiasAtraso, categorizarTitulo } from './prioridade';

interface TituloNaoPago {
  cliente_id: string;
  valor: number;
  data_vencimento: string;
  clientes: { nome: string };
}

export type FaixaDeVencimento =
  | 'vencido-mais-de-60'
  | 'vencido-60'
  | 'vencido-30'
  | 'vencido-7'
  | 'hoje'
  | 'vence-7'
  | 'vence-30'
  | 'vence-mais-de-30';

export interface ParteDaCarteira {
  faixa: FaixaDeVencimento;
  quantidade: number;
  valor: number;
}

export interface Devedor {
  id: string;
  nome: string;
  quantidade: number;
  valor: number;
}

export interface Carteira {
  /** Sempre as oito faixas, do atraso mais antigo ao vencimento mais distante, inclusive as zeradas. */
  porVencimento: ParteDaCarteira[];
  /** Do maior valor para o menor, até o limite pedido. */
  maioresDevedores: Devedor[];
  /** Quantos clientes devem, no total: o que dá contexto aos maiores. */
  clientes: number;
}

const ORDEM: FaixaDeVencimento[] = [
  'vencido-mais-de-60',
  'vencido-60',
  'vencido-30',
  'vencido-7',
  'hoje',
  'vence-7',
  'vence-30',
  'vence-mais-de-30',
];

export function faixaDeVencimento(diasAtraso: number): FaixaDeVencimento {
  if (diasAtraso === 0) return 'hoje'; // vence hoje ainda não está atrasado
  if (diasAtraso < 0) return diasAtraso >= -7 ? 'vence-7' : diasAtraso >= -30 ? 'vence-30' : 'vence-mais-de-30';
  if (categorizarTitulo(diasAtraso) === 'atraso_leve') return 'vencido-7';
  if (diasAtraso <= 30) return 'vencido-30';
  return diasAtraso <= 60 ? 'vencido-60' : 'vencido-mais-de-60';
}

export function resumirCarteira(naoPagos: TituloNaoPago[], limite = 5): Carteira {
  // Centavos inteiros, como em resumo-do-dia.ts: as partes precisam fechar com
  // o total mostrado ao lado.
  const faixas = new Map(ORDEM.map((f) => [f, { quantidade: 0, centavos: 0 }]));
  const clientes = new Map<string, { nome: string; quantidade: number; centavos: number }>();

  for (const t of naoPagos) {
    const centavos = Math.round(Number(t.valor) * 100);
    const parte = faixas.get(faixaDeVencimento(calcularDiasAtraso(t.data_vencimento)))!;
    parte.quantidade += 1;
    parte.centavos += centavos;

    const c = clientes.get(t.cliente_id) ?? { nome: t.clientes.nome, quantidade: 0, centavos: 0 };
    c.quantidade += 1;
    c.centavos += centavos;
    clientes.set(t.cliente_id, c);
  }

  return {
    porVencimento: ORDEM.map((faixa) => {
      const { quantidade, centavos } = faixas.get(faixa)!;
      return { faixa, quantidade, valor: centavos / 100 };
    }),
    maioresDevedores: [...clientes]
      // Empate pelo nome: a ordem não pode mudar sozinha a cada atualização.
      .sort(([, a], [, b]) => b.centavos - a.centavos || a.nome.localeCompare(b.nome, 'pt-BR'))
      .slice(0, limite)
      .map(([id, c]) => ({ id, nome: c.nome, quantidade: c.quantidade, valor: c.centavos / 100 })),
    clientes: clientes.size,
  };
}
