'use client';

import { useRef } from 'react';
import { marcasDoEixo, marcasInteiras, moedaCurta } from '@/lib/grafico';
import { formatarMoeda, plural } from '@/lib/format';
import { useRevelar } from '../ui/useRevelar';
import Dica from './Dica';
import { usePonteiro } from './usePonteiro';

// ---------------------------------------------------------------------------
// Colunas: um valor por dia ou por faixa. A coluna sob o cursor fica cheia e
// as outras recuam; o valor exato aparece no balão e, para leitor de tela, na
// tabela.
//
// Coluna com valor nunca some: um dia de R$ 50 ao lado de um de R$ 50.000
// continua com 3px. Dia zerado não tem coluna nenhuma.
// ---------------------------------------------------------------------------

export interface Coluna {
  id: string;
  /** Embaixo da coluna. Vazio quando não cabe um por coluna (ver `pontas`). */
  rotulo?: string;
  /** No balão e na tabela. */
  nome: string;
  valor: number;
  /** Segunda linha do balão. */
  nota?: string;
  cor: string;
}

interface Props {
  titulo: string;
  colunas: Coluna[];
  /** Dinheiro, ou contagem de clientes. */
  unidade: 'moeda' | 'clientes';
  /** Com muitos dias: só o primeiro e o último rótulo, nas pontas do eixo. */
  pontas?: [string, string];
}

export default function GraficoDeColunas({ titulo, colunas, unidade, pontas }: Props) {
  const raiz = useRef<HTMLDivElement>(null);
  useRevelar(raiz);
  const n = colunas.length;
  const { ativo, props } = usePonteiro(n, (f) => Math.min(n - 1, Math.max(0, Math.floor(f * n))));

  const moeda = unidade === 'moeda';
  const maior = Math.max(...colunas.map((c) => c.valor));
  const marcas = moeda ? marcasDoEixo(maior) : marcasInteiras(maior);
  const topo = marcas[marcas.length - 1];
  const exato = (v: number) => (moeda ? formatarMoeda(v) : plural(v, 'cliente', 'clientes'));
  const foco = ativo === null ? null : colunas[ativo];

  return (
    <div ref={raiz} className="relative flex-1 flex flex-col">
      <div className="pt-2 flex-1 flex gap-2.5">
        <div aria-hidden className={`relative shrink-0 whitespace-nowrap text-micro text-texto-suave numero ${moeda ? 'w-16.5' : 'w-5'}`}>
          {marcas.map((m) => (
            <span key={m} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(m / topo) * 100}%` }}>
              {moeda ? moedaCurta(m) : m}
            </span>
          ))}
        </div>

        <div
          {...props}
          role="group"
          aria-label={`${titulo}. Use as setas para percorrer.`}
          className="relative flex-1 min-w-0 min-h-44 touch-pan-y rounded-xs"
        >
          {marcas.map((m) => (
            <span
              key={m}
              aria-hidden
              className={`absolute inset-x-0 h-px ${m === 0 ? 'bg-borda-forte' : 'bg-borda'}`}
              style={{ bottom: `${(m / topo) * 100}%` }}
            />
          ))}

          <div aria-hidden className="absolute inset-0 flex">
            {colunas.map((c, i) => (
              <div key={c.id} className="flex-1 min-w-0 flex justify-center px-px overflow-hidden">
                <div
                  className={`coluna h-full w-full max-w-6 rounded-t-xs ${c.cor}`}
                  style={{
                    opacity: ativo === null || ativo === i ? 1 : 0.4,
                    transform: c.valor > 0 ? `translateY(min(${100 - (c.valor / topo) * 100}%, calc(100% - 3px)))` : 'translateY(100%)',
                    animationDelay: `${Math.round((i / n) * 250)}ms`,
                  }}
                />
              </div>
            ))}
          </div>

          {foco && ativo !== null && (
            <Dica x={((ativo + 0.5) / n) * 100} titulo={foco.nome}>
              <p className="text-legenda font-semibold text-texto numero">{exato(foco.valor)}</p>
              {foco.nota && <p className="text-micro text-texto-suave">{foco.nota}</p>}
            </Dica>
          )}
          <span className="sr-only" role="status">
            {foco && `${foco.nome}: ${exato(foco.valor)}${foco.nota ? `, ${foco.nota}` : ''}`}
          </span>
        </div>
      </div>

      <div
        aria-hidden
        className={`mt-2 flex text-micro text-texto-suave numero ${moeda ? 'ml-19' : 'ml-7.5'} ${pontas ? 'justify-between' : ''}`}
      >
        {pontas
          ? pontas.map((p) => <span key={p}>{p}</span>)
          : colunas.map((c) => (
              <span key={c.id} className="flex-1 min-w-0 text-center whitespace-nowrap">
                {c.rotulo}
              </span>
            ))}
      </div>

      {/* A caixa é que fica invisível: tabela não obedece a `height`, e sozinha esticaria a página. */}
      <div className="sr-only">
      <table>
        <caption>{titulo}</caption>
        <tbody>
          {colunas.map((c) => (
            <tr key={c.id}>
              <th scope="row">{c.nome}</th>
              <td>{exato(c.valor)}</td>
              {c.nota && <td>{c.nota}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
