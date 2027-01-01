import { formatarMoeda, plural } from '@/lib/format';
import type { ResumoDoDia } from '@/lib/resumo-do-dia';

// ---------------------------------------------------------------------------
// A faixa que abre a lista do dia: quanto há para cobrar hoje, dividido por
// prazo, e quanto da lista já foi trabalhado.
//
// Todo número aqui é lido do banco. A imagem que inspirou a faixa tinha meta
// do dia e variação contra ontem; o Atlas não guarda nenhum dos dois, e um
// número decorativo num produto financeiro é um número falso.
//
// A barra divide em REAIS, não em quantidade de títulos: um título de R$ 7.600
// pesa mais do que cinco de R$ 100. As partes somam o total acima dela
// (lib/resumo-do-dia.ts).
// ---------------------------------------------------------------------------

interface Props {
  resumo: ResumoDoDia;
  contatadosHoje: number;
}

export default function FaixaDoDia({ resumo, contatadosHoje }: Props) {
  const { naFila } = resumo;
  const partes = [
    { rotulo: 'Mais de 7 dias', valor: resumo.atrasoLongo.valor, cor: 'bg-faixa-risco' },
    { rotulo: '1 a 7 dias', valor: resumo.atrasoLeve.valor, cor: 'bg-faixa-atencao' },
    { rotulo: 'Vencem hoje', valor: resumo.vencemHoje.valor, cor: 'bg-faixa-hoje' },
    { rotulo: 'A vencer', valor: resumo.aVencer.valor, cor: 'bg-faixa-a-vencer' },
  ];

  return (
    <section
      aria-labelledby="faixa-titulo"
      className="bg-faixa text-white rounded-lg p-5 sm:px-8 sm:py-7 flex flex-col md:flex-row gap-7 md:gap-12"
    >
      <div className="flex-1 min-w-0">
        <h2 id="faixa-titulo" className="text-corpo text-casca-texto">
          A cobrar hoje
        </h2>
        <p className="text-manchete sm:text-manchete-larga font-bold numero">{formatarMoeda(naFila.valor)}</p>
        <p className="text-corpo text-marca-100">
          {plural(naFila.quantidade, 'título', 'títulos')} de {plural(naFila.clientes, 'cliente', 'clientes')}
        </p>

        {/* Enfeite para quem enxerga: a lista logo abaixo diz os mesmos valores. */}
        <div aria-hidden className="mt-4.5 flex gap-0.75 h-3.5 rounded-full overflow-hidden bg-faixa-trilho">
          {partes
            .filter((p) => p.valor > 0)
            .map((p) => (
              <span key={p.rotulo} className={`${p.cor} min-w-1`} style={{ flex: `${p.valor} 1 0` }} />
            ))}
        </div>

        <dl className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
          {partes.map((p) => (
            <div key={p.rotulo} className="flex gap-2 min-w-0">
              <span aria-hidden className={`w-2.5 h-2.5 mt-1 shrink-0 rounded-xs ${p.cor}`} />
              <div className="min-w-0">
                <dt className="text-legenda text-casca-texto">{p.rotulo}</dt>
                <dd className="text-base font-semibold numero">{formatarMoeda(p.valor)}</dd>
              </div>
            </div>
          ))}
        </dl>
      </div>

      {/* Conta quem está na fila AGORA: cliente que pagou já saiu dela. Por
          isso "contatados", e não "meta cumprida". */}
      <div className="md:w-56 lg:w-60 shrink-0 flex flex-col justify-center">
        <h2 className="text-corpo text-casca-texto">Progresso de hoje</h2>
        <p className="mt-2 text-titulo font-semibold">
          {contatadosHoje} de {plural(naFila.clientes, 'cliente contatado', 'clientes contatados')}
        </p>
        <div aria-hidden className="mt-3 h-2.5 rounded-full overflow-hidden bg-faixa-trilho">
          <span
            className="block h-full rounded-full bg-marca-300"
            style={{ width: `${(contatadosHoje / Math.max(1, naFila.clientes)) * 100}%` }}
          />
        </div>
      </div>
    </section>
  );
}
