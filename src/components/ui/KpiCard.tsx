import type { ReactNode } from 'react';
import Placa, { type TomPlaca } from './Placa';

// ---------------------------------------------------------------------------
// Cartão de indicador.
//
// A cor diz O QUE o cartão mede, e é a mesma do resto do produto: vermelho
// vencido, laranja vence hoje, amarelo a vencer, azul dívida em aberto, verde
// dinheiro recuperado. O fundo é o degrau 50, quase branco: cinco cartões
// fortes lado a lado competiriam com a lista, que é onde se trabalha.
//
// `zerado` tira a cor do NÚMERO, não do cartão. Assim o cartão é encontrado
// pela cor todos os dias, e "R$ 0,00" não aparece em verde como conquista nem
// "0 vencidos" em vermelho como alarme.
// ---------------------------------------------------------------------------

export type TomKpi = TomPlaca;

const TONS: Record<TomKpi, { caixa: string; rotulo: string; valor: string }> = {
  risco: { caixa: 'bg-risco-50 border-risco-200', rotulo: 'text-risco-700', valor: 'text-risco-700' },
  atencao: { caixa: 'bg-atencao-50 border-atencao-200', rotulo: 'text-atencao-700', valor: 'text-atencao-700' },
  breve: { caixa: 'bg-breve-50 border-breve-200', rotulo: 'text-breve-700', valor: 'text-breve-700' },
  aberto: { caixa: 'bg-aberto-50 border-aberto-200', rotulo: 'text-aberto-700', valor: 'text-aberto-700' },
  neutro: { caixa: 'bg-superficie border-borda', rotulo: 'text-texto-suave', valor: 'text-texto' },
  marca: { caixa: 'bg-marca-50 border-marca-200', rotulo: 'text-marca-700', valor: 'text-marca-700' },
};

interface Props {
  rotulo: string;
  valor: ReactNode;
  /** Texto pequeno sob o valor — janela de apuração, unidade, indisponibilidade. */
  nota?: string;
  tom?: TomKpi;
  /** O valor é zero: mantém a cor do cartão e tira a do número. */
  zerado?: boolean;
  /** Cartão branco com a cor só no ícone, para contagem que não é dinheiro. */
  sobrio?: boolean;
  /** Três por linha no celular: o ícone sobe para cima do rótulo, que não cabe ao lado. */
  estreito?: boolean;
  /** Ícone de 16px do conjunto do sistema, ao lado do rótulo. */
  icone?: ReactNode;
  /** Classes de grade de quem posiciona o cartão (ex.: ocupar duas colunas no celular). */
  className?: string;
}

export default function KpiCard({
  rotulo,
  valor,
  nota,
  tom = 'neutro',
  zerado = false,
  sobrio = false,
  estreito = false,
  icone,
  className = '',
}: Props) {
  const t = TONS[sobrio ? 'neutro' : tom];
  return (
    <div className={`border rounded-lg py-3.5 min-w-0 ${estreito ? 'px-3 sm:px-4' : 'px-4'} ${t.caixa} ${className}`}>
      <p className={`flex gap-2.5 text-corpo font-medium [overflow-wrap:anywhere] ${
          estreito ? 'flex-col sm:flex-row sm:items-center' : 'items-center'
        } ${t.rotulo}`}>
        {icone && <Placa tom={tom}>{icone}</Placa>}
        {rotulo}
      </p>
      <p className={`mt-2 text-cifra font-bold numero truncate ${zerado ? 'text-texto-suave' : t.valor}`}>{valor}</p>
      {nota && <p className="mt-1 text-legenda text-texto-suave numero">{nota}</p>}
    </div>
  );
}
