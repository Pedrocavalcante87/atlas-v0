'use client';

import { useState, type KeyboardEvent, type PointerEvent } from 'react';

/**
 * Qual item do gráfico está em foco, por cursor, toque ou teclado (setas, Home,
 * End, Esc). `achar` traduz a posição horizontal, de 0 a 1, em índice.
 */
export function usePonteiro(n: number, achar: (fracao: number) => number) {
  const [ativo, setAtivo] = useState<number | null>(null);
  // Os dados podem encolher com o gráfico em foco (mudou o período).
  const indice = ativo !== null && ativo < n ? ativo : null;

  const mover = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAtivo(achar((e.clientX - r.left) / r.width));
  };

  return {
    ativo: indice,
    props: {
      tabIndex: 0,
      'data-grafico': '', // contorno de foco do sistema (globals.css)
      onPointerDown: mover,
      onPointerMove: mover,
      onPointerLeave: () => setAtivo(null),
      onBlur: () => setAtivo(null),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        const atual = indice ?? n - 1;
        const destino =
          e.key === 'ArrowLeft' ? (indice === null ? n - 1 : Math.max(0, atual - 1))
          : e.key === 'ArrowRight' ? Math.min(n - 1, atual + 1)
          : e.key === 'Home' ? 0
          : e.key === 'End' ? n - 1
          : e.key === 'Escape' ? null
          : undefined;
        if (destino === undefined) return;
        e.preventDefault();
        setAtivo(destino);
      },
    },
  };
}
