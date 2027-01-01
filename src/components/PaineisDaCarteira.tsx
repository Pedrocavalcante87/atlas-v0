import Link from 'next/link';
import Painel from '@/components/ui/Painel';
import type { Carteira, FaixaDeIdade } from '@/lib/carteira';
import { formatarMoeda, plural } from '@/lib/format';

// ---------------------------------------------------------------------------
// Os dois painéis da carteira inteira: dívida por idade e quem mais deve
// (lib/carteira.ts). Os dois somam o indicador "Em aberto".
//
// Barra e valor sempre juntos: a barra compara de relance, o número é o que
// vale. Barra pura obrigaria a adivinhar dinheiro pelo comprimento.
// ---------------------------------------------------------------------------

// Vermelho que escurece com a idade, na mesma escala de urgência da fila:
// neutro no prazo, âmbar até 7 dias, vermelho daí em diante.
const IDADES: Record<FaixaDeIdade, { rotulo: string; cor: string }> = {
  'no-prazo': { rotulo: 'No prazo', cor: 'bg-tinta-400' },
  'ate-7': { rotulo: '1 a 7 dias', cor: 'bg-atencao-500' },
  'ate-30': { rotulo: '8 a 30 dias', cor: 'bg-risco-500' },
  'ate-60': { rotulo: '31 a 60 dias', cor: 'bg-risco-600' },
  'mais-de-60': { rotulo: 'Mais de 60 dias', cor: 'bg-risco-700' },
};

function Barra({ parte, cor }: { parte: number; cor: string }) {
  return (
    <div aria-hidden className="mt-1.5 h-2 rounded-full overflow-hidden bg-superficie-afundada">
      <span className={`block h-full rounded-full ${cor}`} style={{ width: `${parte * 100}%` }} />
    </div>
  );
}

export default function PaineisDaCarteira({ carteira }: { carteira: Carteira }) {
  const { porIdade, maioresDevedores, clientes } = carteira;
  if (clientes === 0) return null;

  const maiorIdade = Math.max(...porIdade.map((p) => p.valor), 0.01);
  const maiorDevedor = Math.max(maioresDevedores[0].valor, 0.01);

  return (
    <>
      <Painel id="divida-por-idade" titulo="Em aberto por atraso">
        <ul className="px-4 py-4 space-y-3.5">
          {porIdade.map((p) => (
            <li key={p.faixa}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-legenda text-texto-suave">{IDADES[p.faixa].rotulo}</span>
                <span className={`text-corpo font-semibold numero ${p.valor > 0 ? 'text-texto' : 'text-texto-suave'}`}>
                  {formatarMoeda(p.valor)}
                </span>
              </div>
              <Barra parte={p.valor / maiorIdade} cor={IDADES[p.faixa].cor} />
            </li>
          ))}
        </ul>
      </Painel>

      <Painel id="maiores-devedores" titulo="Quem mais deve">
        <ul className="px-4 py-4 space-y-3.5">
          {maioresDevedores.map((d) => (
            <li key={d.id}>
              <div className="flex items-baseline justify-between gap-3">
                <Link
                  href={`/clientes/${d.id}`}
                  title={d.nome}
                  className="min-w-0 truncate text-legenda font-medium text-texto hover:text-marca-700 transition-colors"
                >
                  {d.nome}
                </Link>
                <span className="text-corpo font-semibold text-texto numero whitespace-nowrap">
                  {formatarMoeda(d.valor)}
                </span>
              </div>
              <Barra parte={d.valor / maiorDevedor} cor="bg-marca-500" />
            </li>
          ))}
        </ul>
        {clientes > maioresDevedores.length && (
          <p className="px-4 pb-4 text-legenda text-texto-suave">
            {maioresDevedores.length} de {plural(clientes, 'cliente', 'clientes')} com título em aberto
          </p>
        )}
      </Painel>
    </>
  );
}
