'use client';

import { useRef, type ReactNode } from 'react';
import { useMarcaDeslizante } from './useMarcaDeslizante';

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
  useMarcaDeslizante(caixa, marca, '[aria-pressed="true"]', `${ativa} ${opcoes.length}`);

  return (
    <div
      ref={caixa}
      role="group"
      aria-label={rotulo}
      className={`relative p-1 rounded-3xl bg-superficie-afundada ${className}`}
    >
      <span
        ref={marca}
        aria-hidden
        className="absolute left-0 top-0 rounded-full bg-superficie shadow-painel opacity-0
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
            className={`relative inline-flex items-center justify-center gap-2 px-3.5 rounded-full text-legenda whitespace-nowrap
                        transition-colors duration-150 cursor-pointer ${compacto ? 'h-9 sm:h-7' : 'h-10 sm:h-8'} ${
                          ativo ? 'font-medium text-texto' : 'font-normal text-texto-suave hover:text-texto'
                        }`}
          >
            {o.rotulo}
          </button>
        );
      })}
    </div>
  );
}
