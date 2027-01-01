'use client';

import { useState } from 'react';
import type { FiltroDaFila } from '@/lib/filtro-da-fila';
import { AnimatedCurrency } from './ui/AnimatedNumber';
import { useRecorte } from './RecorteDaFila';

// ---------------------------------------------------------------------------
// O total de hoje dividido por prazo, numa régua de traços finos. Passar por
// uma parte apaga as outras; clicar nela mostra na lista de quem é o dinheiro.
//
// A régua divide em REAIS, não em quantidade de títulos: um título de R$ 7.600
// pesa mais do que cinco de R$ 100. Ela é enfeite para quem enxerga; os botões
// abaixo dizem os mesmos valores e fazem o mesmo.
// ---------------------------------------------------------------------------

export interface ParteDoDia {
  filtro: FiltroDaFila;
  rotulo: string;
  valor: number;
  cor: string;
}

export default function DivisaoPorPrazo({ partes }: { partes: ParteDoDia[] }) {
  const { abrir } = useRecorte();
  const [foco, setFoco] = useState<FiltroDaFila | null>(null);
  const apagada = (p: ParteDoDia) => foco !== null && foco !== p.filtro;

  return (
    <div onPointerLeave={() => setFoco(null)}>
      <div aria-hidden className="desenhar mt-7 flex h-12">
        {partes
          .filter((p) => p.valor > 0)
          .map((p) => (
            <span
              key={p.filtro}
              onPointerEnter={() => setFoco(p.filtro)}
              onClick={() => abrir(p.filtro)}
              className="min-w-3 cursor-pointer"
              style={{ flex: `${p.valor} 1 0` }}
            >
              <span
                className={`regua block h-full transition-opacity duration-220 ${p.cor} ${apagada(p) ? 'opacity-20' : ''}`}
              />
            </span>
          ))}
      </div>

      <ul className="mt-3 -mx-3 grid grid-cols-2 xl:grid-cols-4 gap-x-1 gap-y-1">
        {partes.map((p) => (
          <li key={p.filtro} className="min-w-0">
            <button
              type="button"
              disabled={p.valor === 0}
              onPointerEnter={() => setFoco(p.filtro)}
              onFocus={() => setFoco(p.filtro)}
              onBlur={() => setFoco(null)}
              onClick={() => abrir(p.filtro)}
              className={`w-full rounded-md px-3 py-2 text-left transition-[background-color,opacity] duration-220
                          enabled:cursor-pointer enabled:hover:bg-superficie-afundada ${apagada(p) ? 'opacity-60' : ''}`}
            >
              <span className="flex items-center gap-2 text-legenda text-texto-suave">
                <span aria-hidden className={`w-2 h-2 shrink-0 rounded-full ${p.cor}`} />
                {p.rotulo}
              </span>
              <span
                className={`mt-0.5 block text-corpo sm:text-destaque font-medium ${p.valor > 0 ? 'text-texto' : 'text-texto-suave'}`}
              >
                <AnimatedCurrency valor={p.valor} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
