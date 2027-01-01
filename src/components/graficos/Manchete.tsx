import type { ReactNode } from 'react';

/**
 * O número acima do gráfico. Em repouso diz o total; com o cursor num ponto,
 * vira o valor daquele ponto.
 *
 * O número de repouso continua montado e ocupando o lugar dele, e o do ponto
 * vai por cima. Remontado, contaria de novo do zero a cada saída do cursor; e,
 * trocado, a largura mudava, a escolha de período pulava de linha e o gráfico
 * descia e subia sob o cursor: a tela tremia.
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
    <div className="min-w-0 grow">
      <p className="relative text-cifra font-medium text-texto whitespace-nowrap">
        <span className={foco ? 'invisible' : undefined}>{repouso}</span>
        {foco && <span aria-hidden className="absolute inset-0 numero">{foco.valor}</span>}
      </p>
      <p className="relative text-legenda text-texto-suave truncate">
        <span className={foco ? 'invisible' : undefined}>{nota}</span>
        {foco && <span aria-hidden className="absolute inset-0 truncate">{foco.nota}</span>}
      </p>
    </div>
  );
}
