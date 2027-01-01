import type { CSSProperties, ReactNode } from 'react';
import Placa, { type TomPlaca } from './Placa';
import { AnimatedCurrency, AnimatedNumber } from './AnimatedNumber';
import { formatarMoeda } from '@/lib/format';

// ---------------------------------------------------------------------------
// Cartão de indicador: branco, com o número em destaque.
//
// A cor diz O QUE o cartão mede, e é a mesma do resto do produto: vermelho
// vencido, laranja vence hoje, amarelo a vencer, azul dívida em aberto, verde
// dinheiro recuperado. Ela mora na placa do ícone. Entre 2027-01-01 (segunda
// rodada) e a terceira, no mesmo dia, o cartão inteiro era tingido; o pedido
// seguinte foi que a cor indicasse o estado sem dominar o componente.
//
// `zerado` apaga o número, para "R$ 0,00" não pesar como um valor.
//
// Sob o cursor ele sobe 2px e a placa acende. Só o cartão com `acao` é
// clicável, e a seta no canto é o que diz isso; os outros apenas informam.
// ---------------------------------------------------------------------------

export type TomKpi = TomPlaca;

interface Props {
  rotulo: string;
  /** Número conta ao aparecer; texto ("—") aparece como veio. */
  valor: number | string;
  /** O número é dinheiro. */
  moeda?: boolean;
  /** Texto pequeno sob o valor — janela de apuração, unidade, indisponibilidade. */
  nota?: string;
  tom?: TomKpi;
  /** O valor é zero: o número perde força. */
  zerado?: boolean;
  /** Três por linha no celular: o ícone sobe para cima do rótulo, que não cabe ao lado. */
  estreito?: boolean;
  /** O ícone fica sempre acima do rótulo: abre espaço para a seta de `acao` no canto. */
  emPe?: boolean;
  /** Ícone de 16px do conjunto do sistema, ao lado do rótulo. */
  icone?: ReactNode;
  /** O que o cartão abre (ver RecorteDaFila::AbrirNaLista). Sem isto, só informa. */
  acao?: ReactNode;
  /** Classes de grade de quem posiciona o cartão (ex.: ocupar duas colunas no celular). */
  className?: string;
}

export default function KpiCard({
  rotulo,
  valor,
  moeda = false,
  nota,
  tom = 'neutro',
  zerado = false,
  estreito = false,
  emPe = false,
  icone,
  acao,
  className = '',
}: Props) {
  const texto = typeof valor === 'string' ? valor : moeda ? formatarMoeda(valor) : valor.toLocaleString('pt-BR');
  return (
    <div
      className={`group relative bg-superficie border border-borda rounded-lg shadow-painel py-5 min-w-0
                  transition-[transform,box-shadow,border-color] duration-220 ease-out
                  motion-safe:hover:-translate-y-0.5 hover:shadow-elevada hover:border-borda-forte
                  ${estreito ? 'px-3.5 sm:px-5' : 'px-5'} ${className}`}
    >
      <p
        className={`flex gap-2.5 text-corpo font-normal text-texto-suave [overflow-wrap:anywhere] ${
          emPe ? 'flex-col' : estreito ? 'flex-col sm:flex-row sm:items-center' : 'items-center'
        }`}
      >
        {icone && <Placa tom={tom}>{icone}</Placa>}
        {rotulo}
      </p>
      <div
        className={`cabe ${emPe ? 'mt-1' : 'mt-4'} text-cifra font-medium ${zerado ? 'text-texto-suave' : 'text-texto'}`}
        style={{ '--n': texto.length } as CSSProperties}
      >
        <p>
          {typeof valor === 'string' ? valor : moeda ? <AnimatedCurrency valor={valor} /> : <AnimatedNumber valor={valor} />}
        </p>
      </div>
      {nota && <p className="mt-1 text-legenda text-texto-suave numero">{nota}</p>}
      {acao}
    </div>
  );
}
