import type { ReactNode } from 'react';
import { categorizarTitulo } from '@/lib/prioridade';
import type { NivelDePrioridade } from '@/lib/nivel-de-prioridade';

// ---------------------------------------------------------------------------
// Etiqueta de estado. É o elemento que carrega a gramática de cor do produto —
// o usuário lê a fila por cor antes de ler o texto, então estes tons são
// informação, não decoração (ver globals.css).
//
// `tomDoPrazo` e `TOM_DO_NIVEL` existem para que a tradução domínio → cor viva
// em UM lugar. Antes cada card repetia o mesmo ternário de três braços, e eles já
// tinham divergido entre si uma vez.
// ---------------------------------------------------------------------------

export type TomBadge = 'risco' | 'atencao' | 'breve' | 'marca' | 'neutro';

const TONS: Record<TomBadge, string> = {
  risco: 'bg-risco-100 text-risco-700',
  atencao: 'bg-atencao-100 text-atencao-700',
  breve: 'bg-breve-100 text-breve-700',
  marca: 'bg-marca-100 text-marca-800',
  neutro: 'bg-superficie-afundada text-tinta-700',
};

/** O prazo decide o tom, pelos cortes do domínio. Fonte única desta tradução. */
export function tomDoPrazo(diasAtraso: number): TomBadge {
  switch (categorizarTitulo(diasAtraso)) {
    case 'atraso_longo':
      return 'risco';
    case 'atraso_leve':
      return 'atencao';
    case 'preventivo':
      // Vencer hoje ainda não é atraso, mas é o último dia: mesma cor do leve.
      return diasAtraso === 0 ? 'atencao' : 'breve';
    default:
      return 'neutro';
  }
}

export const TOM_DO_NIVEL: Record<NivelDePrioridade, TomBadge> = {
  critica: 'risco',
  alta: 'atencao',
  media: 'breve',
  baixa: 'neutro',
};

interface Props {
  tom?: TomBadge;
  children: ReactNode;
  className?: string;
}

export default function Badge({ tom = 'neutro', children, className = '' }: Props) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-micro font-medium leading-none whitespace-nowrap ${TONS[tom]} ${className}`}
    >
      {children}
    </span>
  );
}
