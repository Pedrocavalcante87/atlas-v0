import type { ReactNode } from 'react';

/**
 * Balão com o valor exato do ponto sob o cursor. `x` vai de 0 a 100: o balão
 * recua na mesma proporção, então encosta na borda sem nunca sair do gráfico.
 */
export default function Dica({ x, titulo, children }: { x: number; titulo: string; children: ReactNode }) {
  return (
    <div
      aria-hidden
      className="absolute z-10 bottom-full mb-1 pointer-events-none rounded-md border border-borda bg-superficie
                 px-3 py-2 shadow-flutuante whitespace-nowrap motion-safe:transition-[left,transform] duration-150 ease-out
                 linha-entra"
      style={{ left: `${x}%`, transform: `translateX(-${x}%)` }}
    >
      <p className="text-micro text-texto-suave">{titulo}</p>
      {children}
    </div>
  );
}
