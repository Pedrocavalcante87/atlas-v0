import type { ReactNode } from 'react';

/**
 * O número acima do gráfico. Em repouso diz o total; com o cursor num ponto,
 * vira o valor daquele ponto.
 *
 * O número de repouso continua montado, só escondido: remontado, ele contaria
 * de novo a partir do zero cada vez que o cursor saísse do gráfico.
 */
export default function Manchete({
  repouso,
  nota,
  foco,
}: {
  repouso: ReactNode;
  nota: ReactNode;
  foco: { valor: string; nota: string } | null;
}) {
  return (
    <div className="min-w-0">
      <p className="text-cifra font-medium text-texto">
        <span className={foco ? 'hidden' : undefined}>{repouso}</span>
        {foco && <span aria-hidden className="numero">{foco.valor}</span>}
      </p>
      <p className="text-legenda text-texto-suave truncate">
        <span className={foco ? 'hidden' : undefined}>{nota}</span>
        {foco && <span aria-hidden>{foco.nota}</span>}
      </p>
    </div>
  );
}
