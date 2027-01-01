import type { ReactNode } from 'react';

// ---------------------------------------------------------------------------
// Ícone sobre um quadrado tingido: o que dá cor a um cartão ou a uma linha sem
// pintar o bloco inteiro. É enfeite para quem enxerga; o texto ao lado diz o
// mesmo, por isso `aria-hidden`. Dentro de um `group` ela acende com o cursor.
// ---------------------------------------------------------------------------

export type TomPlaca = 'risco' | 'atencao' | 'breve' | 'aberto' | 'marca' | 'neutro';

const TONS: Record<TomPlaca, string> = {
  risco: 'bg-risco-50 text-risco-700 group-hover:bg-risco-100',
  atencao: 'bg-atencao-50 text-atencao-700 group-hover:bg-atencao-100',
  breve: 'bg-breve-50 text-breve-700 group-hover:bg-breve-100',
  aberto: 'bg-aberto-50 text-aberto-700 group-hover:bg-aberto-100',
  marca: 'bg-marca-50 text-marca-700 group-hover:bg-marca-100',
  neutro: 'bg-superficie-afundada text-tinta-700',
};

const TAMANHOS = { sm: 'w-9 h-9 rounded-full', md: 'w-10 h-10 rounded-full', lg: 'w-14 h-14 rounded-full' };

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
    <span aria-hidden className={`grid place-items-center shrink-0 transition-colors duration-220 ${TAMANHOS[tamanho]} ${TONS[tom]}`}>
      {children}
    </span>
  );
}
