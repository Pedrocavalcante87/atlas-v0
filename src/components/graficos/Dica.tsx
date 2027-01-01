import type { ReactNode } from 'react';

/**
 * Etiqueta que acompanha o cursor e diz QUAL ponto está em foco. O valor dele
 * aparece no número acima do gráfico, sem cobrir nada.
 *
 * `x` vai de 0 a 100: a etiqueta recua na mesma proporção, então encosta na
 * borda sem nunca sair do gráfico.
 */
export default function Dica({ x, children }: { x: number; children: ReactNode }) {
  return (
    <p
      aria-hidden
      className="absolute z-10 bottom-full pointer-events-none rounded-full bg-texto px-2.5 py-1 text-micro text-white numero
                 whitespace-nowrap motion-safe:transition-[left,transform] duration-150 ease-out linha-entra"
      style={{ left: `${x}%`, transform: `translateX(-${x}%)` }}
    >
      {children}
    </p>
  );
}
