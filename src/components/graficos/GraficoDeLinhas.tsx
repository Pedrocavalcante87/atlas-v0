'use client';

import { useRef, useState } from 'react';
import { marcasDoEixo, moedaCurta, pontoMaisPerto, posicaoX, tracoDaLinha } from '@/lib/grafico';
import { formatarDataCurta, formatarMoeda } from '@/lib/format';
import { useRevelar } from '../ui/useRevelar';
import Dica from './Dica';
import { usePonteiro } from './usePonteiro';

// ---------------------------------------------------------------------------
// Dinheiro ao longo dos dias: uma linha por série, com a área da
// primeira tingida.
//
// O SVG estica com o painel (`preserveAspectRatio="none"`); texto, marcador e
// dica são HTML por cima, para não esticarem junto. Eixo sempre a partir do
// zero: cortado, uma queda de 2% pareceria metade da carteira.
//
// Todo valor também está numa tabela que só o leitor de tela vê.
// ---------------------------------------------------------------------------

export type TomDaSerie = 'aberto' | 'risco';

const TONS: Record<TomDaSerie, { traco: string; area: string; ponto: string }> = {
  aberto: { traco: 'stroke-aberto-500', area: 'fill-aberto-500/10', ponto: 'bg-aberto-500' },
  risco: { traco: 'stroke-risco-500', area: 'fill-risco-500/10', ponto: 'bg-risco-500' },
};

interface Props {
  titulo: string;
  series: { rotulo: string; tom: TomDaSerie }[];
  /** Um item por dia, com um valor por série, na ordem de `series`. */
  pontos: { dia: string; valores: number[] }[];
}

export default function GraficoDeLinhas({ titulo, series, pontos }: Props) {
  const raiz = useRef<HTMLDivElement>(null);
  useRevelar(raiz);
  const [isolada, setIsolada] = useState<number | null>(null);
  const n = pontos.length;
  const { ativo, props } = usePonteiro(n, (f) => pontoMaisPerto(f, n));

  const marcas = marcasDoEixo(Math.max(...pontos.flatMap((p) => p.valores)));
  const topo = marcas[marcas.length - 1];
  const foco = ativo ?? n - 1;

  return (
    <div ref={raiz} className="relative flex-1 flex flex-col">
      <div role="group" aria-label="Destacar série" className="flex flex-wrap gap-x-1 gap-y-1 -ml-2">
        {series.map((s, i) => (
          <button
            key={s.rotulo}
            type="button"
            aria-pressed={isolada === i}
            onClick={() => setIsolada((a) => (a === i ? null : i))}
            className={`inline-flex items-center gap-2 h-9 sm:h-7 px-2 rounded-sm text-legenda text-texto-suave cursor-pointer
                        transition-[opacity,background-color] duration-200 hover:bg-superficie-afundada hover:text-texto
                        ${isolada !== null && isolada !== i ? 'opacity-55' : ''}`}
          >
            <span aria-hidden className={`w-3.5 h-0.5 rounded-full ${TONS[s.tom].ponto}`} />
            {s.rotulo}
          </button>
        ))}
      </div>

      <div className="mt-3 flex-1 flex gap-2.5">
        <div aria-hidden className="relative w-16.5 shrink-0 whitespace-nowrap text-micro text-texto-suave numero">
          {marcas.map((m) => (
            <span key={m} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(m / topo) * 100}%` }}>
              {moedaCurta(m)}
            </span>
          ))}
        </div>

        <div
          {...props}
          role="group"
          aria-label={`${titulo}, de ${formatarDataCurta(pontos[0].dia)} a ${formatarDataCurta(pontos[n - 1].dia)}. Use as setas para percorrer os dias.`}
          className="relative flex-1 min-w-0 min-h-44 touch-pan-y cursor-crosshair rounded-xs"
        >
          {marcas.map((m) => (
            <span
              key={m}
              aria-hidden
              className={`absolute inset-x-0 h-px ${m === 0 ? 'bg-borda-forte' : 'bg-borda'}`}
              style={{ bottom: `${(m / topo) * 100}%` }}
            />
          ))}

          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="desenhar absolute inset-0 w-full h-full overflow-visible"
          >
            {series.map((s, i) => {
              const traco = tracoDaLinha(pontos.map((p) => p.valores[i]), topo);
              return (
                <g
                  key={s.rotulo}
                  className={`transition-opacity duration-200 ${isolada !== null && isolada !== i ? 'opacity-20' : ''}`}
                >
                  {/* Só a primeira: duas áreas sobrepostas misturariam as cores. */}
                  {i === 0 && <path d={`${traco} L100 100 L0 100 Z`} className={TONS[s.tom].area} />}
                  <path
                    d={traco}
                    fill="none"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className={TONS[s.tom].traco}
                  />
                </g>
              );
            })}
          </svg>

          {ativo !== null && (
            <span
              aria-hidden
              className="absolute inset-y-0 w-px -ml-px bg-tinta-400"
              style={{ left: `${posicaoX(ativo, n)}%` }}
            />
          )}
          {/* Sem cursor, o marcador fica no último dia: é o valor de hoje. */}
          {series.map((s, i) => (
            <span
              key={s.rotulo}
              aria-hidden
              className={`aparecer-depois absolute w-2.5 h-2.5 -ml-1.25 -mb-1.25 rounded-full ring-2 ring-superficie ${TONS[s.tom].ponto} ${
                isolada !== null && isolada !== i ? 'invisible' : ''
              }`}
              style={{ left: `${posicaoX(foco, n)}%`, bottom: `${(pontos[foco].valores[i] / topo) * 100}%` }}
            />
          ))}

          {ativo !== null && (
            <Dica x={posicaoX(ativo, n)} titulo={`Fim do dia ${formatarDataCurta(pontos[ativo].dia)}`}>
              {series.map((s, i) => (
                <p key={s.rotulo} className="mt-0.5 flex items-center gap-2 text-legenda">
                  <span className={`w-3 h-0.5 rounded-full ${TONS[s.tom].ponto}`} />
                  <span className="font-semibold text-texto numero">{formatarMoeda(pontos[ativo].valores[i])}</span>
                  <span className="text-texto-suave">{s.rotulo.toLowerCase()}</span>
                </p>
              ))}
            </Dica>
          )}
          <span className="sr-only" role="status">
            {ativo !== null &&
              `${formatarDataCurta(pontos[ativo].dia)}: ${series.map((s, i) => `${s.rotulo} ${formatarMoeda(pontos[ativo].valores[i])}`).join(', ')}`}
          </span>
        </div>
      </div>

      <div aria-hidden className="mt-2 ml-19 flex justify-between text-micro text-texto-suave numero">
        <span>{formatarDataCurta(pontos[0].dia)}</span>
        {n > 6 && <span>{formatarDataCurta(pontos[Math.floor((n - 1) / 2)].dia)}</span>}
        <span>hoje</span>
      </div>

      {/* A caixa é que fica invisível: tabela não obedece a `height`, e sozinha esticaria a página. */}
      <div className="sr-only">
      <table>
        <caption>{titulo}</caption>
        <thead>
          <tr>
            <th scope="col">Dia</th>
            {series.map((s) => (
              <th key={s.rotulo} scope="col">{s.rotulo}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pontos.map((p) => (
            <tr key={p.dia}>
              <th scope="row">{formatarDataCurta(p.dia)}</th>
              {p.valores.map((v, i) => (
                <td key={series[i].rotulo}>{formatarMoeda(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
