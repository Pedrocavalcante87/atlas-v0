import type { CSSProperties } from 'react';
import { formatarMoeda, plural } from '@/lib/format';
import { percentual } from '@/lib/contagem';
import type { ResumoDoDia } from '@/lib/resumo-do-dia';
import { AnimatedCurrency, AnimatedNumber, AnimatedPercent } from './ui/AnimatedNumber';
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
// A barra divide em REAIS, não em quantidade de títulos: um título de R$ 7.600
// pesa mais do que cinco de R$ 100. As partes somam o total acima dela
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
  const partes = [
    { rotulo: 'Mais de 7 dias', valor: resumo.atrasoLongo.valor, cor: 'bg-risco-500' },
    { rotulo: '1 a 7 dias', valor: resumo.atrasoLeve.valor, cor: 'bg-atencao-500' },
    { rotulo: 'Vencem hoje', valor: resumo.vencemHoje.valor, cor: 'bg-atencao-300' },
    { rotulo: 'A vencer', valor: resumo.aVencer.valor, cor: 'bg-breve-500' },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section
        aria-labelledby="cobrar-titulo"
        className="bg-superficie border border-borda rounded-lg shadow-painel p-5 sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="cobrar-titulo" className="text-destaque font-medium text-texto-suave">
            A cobrar hoje
          </h2>
          <a href="#fila" className={`${estiloBotao('primario', 'sm')} max-sm:hidden group`}>
            Ver quem cobrar primeiro
            <IconeSeta className="w-3.5 h-3.5 rotate-90 transition-transform duration-200 motion-safe:group-hover:translate-y-0.5" />
          </a>
        </div>
        <div
          className="cabe mt-1 text-manchete sm:text-manchete-larga font-bold text-texto"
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

        {/* Enfeite para quem enxerga: a lista logo abaixo diz os mesmos valores. */}
        <div aria-hidden className="desenhar mt-6 flex gap-0.5 h-3">
          {partes
            .filter((p) => p.valor > 0)
            .map((p) => (
              <span
                key={p.rotulo}
                className={`${p.cor} min-w-1.5 first:rounded-l-full last:rounded-r-full`}
                style={{ flex: `${p.valor} 1 0` }}
              />
            ))}
        </div>

        <dl className="mt-4 grid grid-cols-2 xl:grid-cols-4 gap-x-4 gap-y-3">
          {partes.map((p) => (
            <div key={p.rotulo} className="min-w-0">
              <dt className="flex items-center gap-2 text-legenda text-texto-suave">
                <span aria-hidden className={`w-2 h-2 shrink-0 rounded-full ${p.cor}`} />
                {p.rotulo}
              </dt>
              <dd
                className={`mt-0.5 text-corpo sm:text-destaque font-semibold ${p.valor > 0 ? 'text-texto' : 'text-texto-suave'}`}
              >
                <AnimatedCurrency valor={p.valor} />
              </dd>
            </div>
          ))}
        </dl>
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
      className="bg-faixa text-white rounded-lg shadow-painel p-5 sm:p-7 flex flex-col"
    >
      <h2 id="progresso-titulo" className="text-destaque font-medium text-casca-texto">
        Progresso de hoje
      </h2>
      <p className="mt-1 text-manchete font-bold">
        <AnimatedPercent valor={percentual(contatados, clientes)} />
      </p>
      <p className="text-corpo text-marca-100">
        <AnimatedNumber valor={contatados} /> de {plural(clientes, 'cliente contatado', 'clientes contatados')}
      </p>

      <div className="mt-6 lg:mt-auto lg:pt-6">
        {emTracos ? (
          <div aria-hidden className="flex gap-1 h-8">
            {Array.from({ length: clientes }, (_, i) => (
              <span key={i} className="flex-1 rounded-xs overflow-hidden bg-faixa-trilho">
                <span
                  className="coluna block h-full rounded-xs bg-marca-300"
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
