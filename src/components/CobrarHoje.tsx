import type { CSSProperties } from 'react';
import { formatarMoeda, plural } from '@/lib/format';
import { percentual } from '@/lib/contagem';
import type { ResumoDoDia } from '@/lib/resumo-do-dia';
import { AnimatedCurrency, AnimatedNumber, AnimatedPercent } from './ui/AnimatedNumber';
import DivisaoPorPrazo, { type ParteDoDia } from './DivisaoPorPrazo';
import { estiloBotao } from './ui/Botao';
import { IconeSeta } from './ui/Icone';

// ---------------------------------------------------------------------------
// A abertura da lista do dia: quanto há para cobrar hoje, dividido por prazo,
// e quanto da lista já foi trabalhado.
//
// Todo número aqui é lido do banco. A imagem que inspirou a primeira versão
// tinha meta do dia e variação contra ontem; o Atlas não guarda nenhum dos
// dois, e um número decorativo num produto financeiro é um número falso.
//
// As partes da divisão por prazo somam o total acima delas
// (lib/resumo-do-dia.ts).
// ---------------------------------------------------------------------------

/** Até aqui cada cliente é um traço; além disso os traços ficariam finos demais. */
const MAXIMO_DE_TRACOS = 30;

interface Props {
  resumo: ResumoDoDia;
  contatadosHoje: number;
}

export default function CobrarHoje({ resumo, contatadosHoje }: Props) {
  const { naFila } = resumo;
  const partes: ParteDoDia[] = [
    { filtro: 'atraso-longo', rotulo: 'Mais de 7 dias', valor: resumo.atrasoLongo.valor, cor: 'bg-risco-500' },
    { filtro: 'atraso-leve', rotulo: '1 a 7 dias', valor: resumo.atrasoLeve.valor, cor: 'bg-atencao-500' },
    { filtro: 'hoje', rotulo: 'Vencem hoje', valor: resumo.vencemHoje.valor, cor: 'bg-atencao-300' },
    { filtro: 'a-vencer', rotulo: 'A vencer', valor: resumo.aVencer.valor, cor: 'bg-breve-500' },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <section
        aria-labelledby="cobrar-titulo"
        className="bg-superficie border border-borda rounded-lg shadow-painel p-5 sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="cobrar-titulo" className="text-destaque font-normal text-texto-suave">
            A cobrar hoje
          </h2>
          <a href="#fila" className={`${estiloBotao('primario', 'sm')} max-sm:hidden group`}>
            Ver quem cobrar primeiro
            <IconeSeta className="w-3.5 h-3.5 rotate-90 transition-transform duration-200 motion-safe:group-hover:translate-y-0.5" />
          </a>
        </div>
        <div
          className="cabe mt-1 text-manchete sm:text-manchete-larga font-medium text-texto"
          style={{ '--n': formatarMoeda(naFila.valor).length } as CSSProperties}
        >
          <p>
            <AnimatedCurrency valor={naFila.valor} />
          </p>
        </div>
        <p className="text-corpo text-texto-suave">
          <AnimatedNumber valor={naFila.quantidade} /> {naFila.quantidade === 1 ? 'título' : 'títulos'} de{' '}
          <AnimatedNumber valor={naFila.clientes} /> {naFila.clientes === 1 ? 'cliente' : 'clientes'}
        </p>

        <DivisaoPorPrazo partes={partes} />
      </section>

      <ProgressoDoDia contatados={contatadosHoje} clientes={naFila.clientes} />
    </div>
  );
}

/**
 * Um traço por cliente da lista, aceso quando ele já foi contatado hoje: a
 * barra diz quantas conversas faltam, não só uma proporção. Registrar um envio
 * acende o próximo.
 *
 * Conta quem está na fila AGORA: cliente que pagou já saiu dela. Por isso
 * "contatados", e não "meta cumprida".
 */
function ProgressoDoDia({ contatados, clientes }: { contatados: number; clientes: number }) {
  const faltam = clientes - contatados;
  const emTracos = clientes <= MAXIMO_DE_TRACOS;
  return (
    <section
      aria-labelledby="progresso-titulo"
      data-escuro
      className="bg-faixa text-white rounded-lg shadow-painel p-5 sm:p-8 flex flex-col"
    >
      <h2 id="progresso-titulo" className="text-destaque font-normal text-casca-texto">
        Progresso de hoje
      </h2>
      <p className="mt-1 text-manchete font-medium">
        <AnimatedPercent valor={percentual(contatados, clientes)} />
      </p>
      <p className="text-corpo text-marca-100">
        <AnimatedNumber valor={contatados} /> de {plural(clientes, 'cliente contatado', 'clientes contatados')}
      </p>

      <div className="mt-6 lg:mt-auto lg:pt-6">
        {emTracos ? (
          <div aria-hidden className="flex gap-1 h-12">
            {Array.from({ length: clientes }, (_, i) => (
              <span key={i} className="flex-1 rounded-full overflow-hidden bg-faixa-trilho">
                <span
                  className="coluna block h-full rounded-full bg-marca-300"
                  style={{
                    transform: i < contatados ? 'none' : 'translateY(100%)',
                    animationDelay: `${Math.round((i / clientes) * 250)}ms`,
                  }}
                />
              </span>
            ))}
          </div>
        ) : (
          <div aria-hidden className="h-3 rounded-full overflow-hidden bg-faixa-trilho">
            <span
              className="barra block h-full rounded-full bg-marca-300"
              style={{ transform: `translateX(${(contatados / clientes - 1) * 100}%)` }}
            />
          </div>
        )}
        <p className="mt-3 text-legenda text-casca-texto">
          {faltam === 0
            ? 'Todos os clientes da lista já foram contatados hoje.'
            : `${faltam === 1 ? 'Falta' : 'Faltam'} ${plural(faltam, 'cliente', 'clientes')}.`}
        </p>
      </div>
    </section>
  );
}
