import type { ReactNode } from 'react';
import { IconeInfo } from '../ui/Icone';

/**
 * No lugar de um gráfico que ainda não tem com o que ser desenhado. Diz o que
 * falta: linha de exemplo ou zero no lugar do dado seria um número inventado.
 */
export default function Vazio({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="flex-1 min-h-44 flex flex-col items-center justify-center text-center px-6 py-6 rounded-md bg-superficie-sutil border border-dashed border-borda">
      <span aria-hidden className="grid place-items-center w-9 h-9 rounded-full bg-superficie border border-borda text-texto-suave">
        <IconeInfo />
      </span>
      <p className="mt-3 text-corpo font-semibold text-texto">{titulo}</p>
      <p className="mt-1 text-legenda text-texto-suave max-w-72 text-pretty">{children}</p>
    </div>
  );
}

export function FalhaDoGrafico({ oQue }: { oQue: string }) {
  return (
    <p role="status" className="flex-1 min-h-44 grid place-items-center text-center px-6 text-corpo text-risco-700">
      Não foi possível carregar {oQue} agora. A lista do dia não depende disso.
    </p>
  );
}

/** Enquanto a leitura não volta, na altura do gráfico: nada pula quando ele chega. */
export function GraficoCarregando() {
  return (
    <div role="status" className="h-52 flex items-end gap-2 motion-safe:animate-pulse">
      <span className="sr-only">Carregando o gráfico…</span>
      {[40, 55, 48, 62, 70, 58, 66].map((h, i) => (
        <span key={i} className="flex-1 rounded-t-xs bg-superficie-afundada" style={{ height: `${h}%` }} />
      ))}
    </div>
  );
}
