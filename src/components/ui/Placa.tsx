import type { ReactNode } from 'react';

// ---------------------------------------------------------------------------
// Ícone sobre um quadrado tingido: o que dá cor a um cartão ou a uma linha sem
// pintar o bloco inteiro. É enfeite para quem enxerga; o texto ao lado diz o
// mesmo, por isso `aria-hidden`.
// ---------------------------------------------------------------------------

export type TomPlaca = 'risco' | 'atencao' | 'breve' | 'aberto' | 'marca' | 'neutro';

const TONS: Record<TomPlaca, string> = {
  risco: 'bg-risco-100 text-risco-700',
  atencao: 'bg-atencao-100 text-atencao-700',
  breve: 'bg-breve-100 text-breve-700',
  aberto: 'bg-aberto-100 text-aberto-700',
  marca: 'bg-marca-100 text-marca-700',
  neutro: 'bg-superficie-afundada text-tinta-700',
};

const TAMANHOS = { sm: 'w-8 h-8 rounded-md', md: 'w-10 h-10 rounded-md', lg: 'w-14 h-14 rounded-lg' };

export default function Placa({
  tom = 'neutro',
  tamanho = 'sm',
  children,
}: {
  tom?: TomPlaca;
  tamanho?: keyof typeof TAMANHOS;
  children: ReactNode;
}) {
  return (
    <span aria-hidden className={`grid place-items-center shrink-0 ${TAMANHOS[tamanho]} ${TONS[tom]}`}>
      {children}
    </span>
  );
}
