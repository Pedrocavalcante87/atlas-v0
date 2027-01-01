import type { ButtonHTMLAttributes, AnchorHTMLAttributes, ReactNode } from 'react';

// ---------------------------------------------------------------------------
// Ação em ícone, para as colunas de ação da tabela.
//
// Regra inegociável: `rotulo` é obrigatório e vira `aria-label` e `title`. Um
// ícone sozinho numa linha que muda estado financeiro é adivinhação — para
// quem usa leitor de tela é inacessível, e para quem enxerga é um teste de
// memória na primeira semana de uso.
//
// Em repouso os ícones são neutros e discretos; a cor entra no hover, quando a
// intenção já existe. Linha com três ações coloridas o tempo todo vira
// semáforo e a urgência (que mora na coluna de atraso) perde a vez.
// ---------------------------------------------------------------------------

export type TomAcao = 'marca' | 'neutro' | 'risco';

const TONS: Record<TomAcao, string> = {
  marca: 'hover:bg-marca-50 hover:text-marca-700 hover:border-marca-200',
  neutro: 'hover:bg-superficie-afundada hover:text-texto hover:border-borda-forte',
  risco: 'hover:bg-risco-50 hover:text-risco-600 hover:border-risco-200',
};

const BASE =
  'inline-flex items-center justify-center rounded-full border ' +
  'transition-[background-color,border-color,color,transform] duration-150 ease-out cursor-pointer motion-safe:active:scale-95 ' +
  'disabled:opacity-40 disabled:pointer-events-none';

// Contornado é o da linha da fila, ao lado do botão "Cobrar": sem borda ele
// parecia enfeite, não botão. No celular cresce até 44px, o alvo de toque.
const FORMAS = {
  livre: 'w-8 h-8 border-transparent text-texto-fraco',
  contornado: 'w-11 h-11 sm:w-9 sm:h-9 border-borda-forte bg-superficie text-tinta-700',
};

interface Comuns {
  forma?: keyof typeof FORMAS;
  rotulo: string;
  tom?: TomAcao;
  children: ReactNode;
  className?: string;
}

type PropsBotao = Comuns & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'title'>;

export function BotaoIcone({ rotulo, tom = 'neutro', forma = 'livre', className = '', children, ...props }: PropsBotao) {
  return (
    <button aria-label={rotulo} title={rotulo} className={`${BASE} ${FORMAS[forma]} ${TONS[tom]} ${className}`} {...props}>
      {children}
    </button>
  );
}

type PropsLink = Comuns & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'title'>;

/** Mesma aparência, elemento `<a>` — para `wa.me` e `tel:`. */
export function LinkIcone({ rotulo, tom = 'neutro', forma = 'livre', className = '', children, ...props }: PropsLink) {
  return (
    <a aria-label={rotulo} title={rotulo} className={`${BASE} ${FORMAS[forma]} ${TONS[tom]} ${className}`} {...props}>
      {children}
    </a>
  );
}
