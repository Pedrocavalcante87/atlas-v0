'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

// ---------------------------------------------------------------------------
// Escolha de uma entre poucas opções (filtro da fila, período do gráfico). A
// marca da opção ativa desliza até a nova em vez de saltar.
//
// A marca é medida no navegador. Antes disso, e sem JavaScript, a opção ativa
// já se distingue pelo peso do texto e por `aria-pressed`.
// ---------------------------------------------------------------------------

export interface OpcaoDoSeletor<T extends string> {
  id: T;
  rotulo: ReactNode;
}

interface Props<T extends string> {
  rotulo: string;
  opcoes: OpcaoDoSeletor<T>[];
  ativa: T;
  onMudar: (id: T) => void;
  /** Alvo de toque menor, para dentro de um painel. */
  compacto?: boolean;
  className?: string;
}

export default function Seletor<T extends string>({
  rotulo,
  opcoes,
  ativa,
  onMudar,
  compacto = false,
  className = '',
}: Props<T>) {
  const caixa = useRef<HTMLDivElement>(null);
  const marca = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = caixa.current!;
    const m = marca.current!;
    const medir = () => {
      const b = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!b) return;
      m.style.width = `${b.offsetWidth}px`;
      m.style.height = `${b.offsetHeight}px`;
      m.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
      m.style.opacity = '1';
    };
    medir();
    // Liga a transição só depois da primeira posição: senão a marca nasceria
    // voando do canto. Também vale para a quebra de linha ao girar o celular.
    const id = requestAnimationFrame(() => (m.dataset.pronta = ''));
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(id);
      ro.disconnect();
    };
  }, [ativa, opcoes.length]);

  return (
    <div
      ref={caixa}
      role="group"
      aria-label={rotulo}
      className={`relative p-1 rounded-md bg-superficie-afundada ${className}`}
    >
      <span
        ref={marca}
        aria-hidden
        className="absolute left-0 top-0 rounded-sm bg-superficie shadow-painel opacity-0
                   motion-safe:data-pronta:transition-[transform,width] duration-200 ease-out"
      />
      {opcoes.map((o) => {
        const ativo = o.id === ativa;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={ativo}
            onClick={() => onMudar(o.id)}
            className={`relative inline-flex items-center justify-center gap-2 px-3 rounded-sm text-legenda whitespace-nowrap
                        transition-colors duration-150 cursor-pointer ${compacto ? 'h-9 sm:h-7' : 'h-10 sm:h-8'} ${
                          ativo ? 'font-semibold text-texto' : 'font-medium text-texto-suave hover:text-texto'
                        }`}
          >
            {o.rotulo}
          </button>
        );
      })}
    </div>
  );
}
