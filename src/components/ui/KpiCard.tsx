import type { ReactNode } from 'react';

// ---------------------------------------------------------------------------
// Cartão de indicador.
//
// Só `risco` e `marca` pintam o fundo, e de leve: numa fileira de cartões, o
// que está vencido e o que foi recuperado saltam, e os demais ficam brancos.
// Todos coloridos competiriam entre si e nenhum significaria urgência, que é
// o trabalho da cor neste produto.
// ---------------------------------------------------------------------------

export type TomKpi = 'risco' | 'atencao' | 'neutro' | 'marca';

const TONS: Record<TomKpi, { caixa: string; rotulo: string; valor: string }> = {
  risco: { caixa: 'bg-risco-50 border-risco-200', rotulo: 'text-risco-700', valor: 'text-risco-700' },
  atencao: { caixa: 'bg-superficie border-borda', rotulo: 'text-texto-suave', valor: 'text-atencao-700' },
  neutro: { caixa: 'bg-superficie border-borda', rotulo: 'text-texto-suave', valor: 'text-texto' },
  marca: { caixa: 'bg-marca-50 border-marca-200', rotulo: 'text-marca-700', valor: 'text-marca-700' },
};

interface Props {
  rotulo: string;
  valor: ReactNode;
  /** Texto pequeno sob o valor — janela de apuração, unidade, indisponibilidade. */
  nota?: string;
  tom?: TomKpi;
  /** Ícone de 16px do conjunto do sistema, ao lado do rótulo. */
  icone?: ReactNode;
  /** Classes de grade de quem posiciona o cartão (ex.: ocupar duas colunas no celular). */
  className?: string;
}

export default function KpiCard({ rotulo, valor, nota, tom = 'neutro', icone, className = '' }: Props) {
  const t = TONS[tom];
  return (
    <div className={`border rounded-lg px-4 py-3.5 min-w-0 ${t.caixa} ${className}`}>
      <p className={`flex items-center gap-2 text-corpo font-medium ${t.rotulo}`}>
        {icone}
        {rotulo}
      </p>
      <p className={`mt-1.5 text-cifra font-bold numero truncate ${t.valor}`}>{valor}</p>
      {nota && <p className="mt-1 text-legenda text-texto-suave numero">{nota}</p>}
    </div>
  );
}
