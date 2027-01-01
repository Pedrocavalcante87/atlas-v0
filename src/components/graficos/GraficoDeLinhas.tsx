'use client';

import { useRef, useState } from 'react';
import { marcasDoEixo, moedaCurta, pontoMaisPerto, posicaoX, tracoDaLinha } from '@/lib/grafico';
import { formatarDataCurta, formatarMoeda } from '@/lib/format';
import { AnimatedCurrency } from '../ui/AnimatedNumber';
import Seletor from '../ui/Seletor';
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

export default function GraficoDeLinhas({ titulo, series, pontos: todos }: Props) {
  const raiz = useRef<HTMLDivElement>(null);
  useRevelar(raiz);
  const [isolada, setIsolada] = useState<number | null>(null);
  // Só os períodos mais curtos que a série, mais ela inteira: oferecer "30
  // dias" a quem tem 10 prometeria um histórico que não existe.
  const [periodo, setPeriodo] = useState('tudo');
  const periodos = [
    ...[7, 30].filter((d) => d < todos.length).map((d) => ({ id: String(d), rotulo: `${d} dias` })),
    { id: 'tudo', rotulo: `${todos.length} dias` },
  ];
  const pontos = periodo === 'tudo' ? todos : todos.slice(-Number(periodo));
  const n = pontos.length;
  const { ativo, props } = usePonteiro(n, (f) => pontoMaisPerto(f, n));

  const marcas = marcasDoEixo(Math.max(...pontos.flatMap((p) => p.valores)));
  const topo = marcas[marcas.length - 1];
  const foco = ativo ?? n - 1;

  return (
    <div ref={raiz} className="relative flex-1 flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-2">
        {/* Cada série é o próprio número: segue o cursor e, clicada, isola a linha. */}
        <div role="group" aria-label="Destacar série" className="flex flex-wrap gap-x-1 -ml-2.5 -mt-1.5">
          {series.map((s, i) => {
            const valor = pontos[n - 1].valores[i];
            // Reserva a largura do maior valor: um número mais comprido sob o
            // cursor mudaria a quebra da linha e o gráfico sairia do lugar.
            const maisLongo = todos.map((p) => formatarMoeda(p.valores[i])).reduce((a, b) => (b.length > a.length ? b : a));
            return (
              <button
                key={s.rotulo}
                type="button"
                aria-pressed={isolada === i}
                aria-label={`${s.rotulo}: ${formatarMoeda(valor)}. Destacar no gráfico`}
                onClick={() => setIsolada((a) => (a === i ? null : i))}
                className={`px-2.5 py-1.5 rounded-md text-left cursor-pointer transition-[opacity,background-color] duration-200
                            hover:bg-superficie-afundada ${isolada !== null && isolada !== i ? 'opacity-55' : ''}`}
              >
                <span className="grid *:[grid-area:1/1] text-titulo font-medium text-texto">
                  <span aria-hidden className="invisible numero">{maisLongo}</span>
                  <span className={ativo !== null ? 'invisible' : undefined}>
                    <AnimatedCurrency valor={valor} />
                  </span>
                  {ativo !== null && <span className="numero">{formatarMoeda(pontos[ativo].valores[i])}</span>}
                </span>
                <span className="flex items-center gap-2 text-legenda text-texto-suave">
                  <span aria-hidden className={`w-3.5 h-0.5 rounded-full ${TONS[s.tom].ponto}`} />
                  {s.rotulo}
                </span>
              </button>
            );
          })}
        </div>
        {periodos.length > 1 && (
          <Seletor compacto rotulo="Período" opcoes={periodos} ativa={periodo} onMudar={setPeriodo} />
        )}
      </div>

      <div className="mt-5 pt-2 flex-1 flex gap-2.5">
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
              className={`absolute inset-x-0 h-px bg-borda`}
              style={{ bottom: `${(m / topo) * 100}%` }}
            />
          ))}

          <svg
            aria-hidden
            // Período novo, desenho novo: a linha se refaz em vez de saltar.
            key={periodo}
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
            <Dica x={posicaoX(ativo, n)}>{formatarDataCurta(pontos[ativo].dia)}</Dica>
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
