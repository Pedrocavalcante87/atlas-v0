import { Fragment } from 'react';
import { IconeBusca, IconeImportar, IconeVerificar } from './ui/Icone';

// ---------------------------------------------------------------------------
// Onde a pessoa está na importação. Acompanha o estado real da tela: a etapa 2
// só fica acesa quando o Atlas tem algo a perguntar (colunas, situação, ordem
// da data), porque sem pergunta a análise cai direto na prévia, que é a 3.
// ---------------------------------------------------------------------------

const ETAPAS = [
  { titulo: 'Enviar arquivo', apoio: 'Escolha o CSV', Icone: IconeImportar },
  { titulo: 'Analisar', apoio: 'O Atlas lê as colunas', Icone: IconeBusca },
  { titulo: 'Confirmar', apoio: 'Os títulos entram na fila', Icone: IconeVerificar },
];

/** `atual` de 1 a 3; 4 quando a importação terminou. */
export default function EtapasDaImportacao({ atual }: { atual: 1 | 2 | 3 | 4 }) {
  return (
    <ol aria-label="Etapas da importação" className="flex items-start sm:items-center gap-2 sm:gap-4 mb-5 sm:px-2">
      {ETAPAS.map(({ titulo, apoio, Icone }, i) => {
        const n = i + 1;
        const feita = n < atual;
        const ativa = n === atual;
        const Simbolo = feita ? IconeVerificar : Icone;
        return (
          <Fragment key={titulo}>
            {i > 0 && (
              <li
                aria-hidden
                className={`flex-1 h-0.5 max-sm:mt-5 rounded-full ${n <= atual ? 'bg-marca-500' : 'bg-borda-forte'}`}
              />
            )}
            <li
              aria-current={ativa ? 'step' : undefined}
              className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3 max-sm:w-22 max-sm:text-center"
            >
              <span
                aria-hidden
                className={`grid place-items-center w-10 h-10 shrink-0 rounded-full ${
                  ativa ? 'bg-marca-700 text-white' : feita ? 'bg-marca-100 text-marca-700' : 'bg-tinta-200 text-tinta-700'
                }`}
              >
                <Simbolo />
              </span>
              <span>
                <span className={`block text-corpo font-semibold ${ativa || feita ? 'text-texto' : 'text-texto-suave'}`}>
                  {n}. {titulo}
                  {feita && <span className="sr-only"> (feita)</span>}
                </span>
                <span className="block text-legenda text-texto-suave max-sm:hidden">{apoio}</span>
              </span>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
