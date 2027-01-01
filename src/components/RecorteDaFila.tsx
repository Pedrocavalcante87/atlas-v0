'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import type { FiltroDaFila } from '@/lib/filtro-da-fila';
import { IconeSeta } from './ui/Icone';

// ---------------------------------------------------------------------------
// O filtro da fila, compartilhado com o resto da tela: a divisão por prazo e os
// indicadores também o acionam. Clicar num valor mostra de quem ele é.
// ---------------------------------------------------------------------------

interface Recorte {
  filtro: FiltroDaFila;
  setFiltro: (f: FiltroDaFila) => void;
  /** Filtra e leva até a lista. Chamado de fora dela. */
  abrir: (f: FiltroDaFila) => void;
}

const Contexto = createContext<Recorte | null>(null);

export function RecorteDaFila({ children }: { children: ReactNode }) {
  const [filtro, setFiltro] = useState<FiltroDaFila>('todos');
  const abrir = (f: FiltroDaFila) => {
    setFiltro(f);
    const fila = document.getElementById('fila');
    if (!fila) return;
    const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    fila.scrollIntoView({ behavior: calmo ? 'auto' : 'smooth' });
    // Quem usa teclado continua da lista, e não do cartão lá em cima.
    fila.focus({ preventScroll: true });
  };
  return <Contexto value={{ filtro, setFiltro, abrir }}>{children}</Contexto>;
}

export function useRecorte(): Recorte {
  const c = useContext(Contexto);
  if (!c) throw new Error('useRecorte fora de <RecorteDaFila>');
  return c;
}

/**
 * Torna clicável o cartão em que está (que precisa ser `relative` e `group`):
 * o botão cobre o cartão inteiro, e a seta no canto diz que ele leva a algum
 * lugar. Cartão sem isto só informa.
 */
export function AbrirNaLista({ filtro, rotulo }: { filtro: FiltroDaFila; rotulo: string }) {
  const { abrir } = useRecorte();
  return (
    <button
      type="button"
      aria-label={rotulo}
      onClick={() => abrir(filtro)}
      className="absolute inset-0 rounded-lg cursor-pointer"
    >
      <span
        aria-hidden
        className="absolute right-4 top-4 grid place-items-center w-9 h-9 rounded-full border border-borda text-texto-suave
                   transition-colors duration-220 group-hover:bg-marca-700 group-hover:border-marca-700 group-hover:text-white"
      >
        <IconeSeta className="w-3.5 h-3.5 -rotate-45" />
      </span>
    </button>
  );
}
