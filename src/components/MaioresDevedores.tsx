import Link from 'next/link';
import Painel from '@/components/ui/Painel';
import Barra from '@/components/ui/Barra';
import type { Carteira } from '@/lib/carteira';
import { formatarMoeda, plural } from '@/lib/format';

/** Os clientes com mais dinheiro em aberto, dentro e fora da fila de hoje. */
export default function MaioresDevedores({ carteira }: { carteira: Carteira }) {
  const { maioresDevedores, clientes } = carteira;
  if (clientes === 0) return null;
  const maior = Math.max(maioresDevedores[0].valor, 0.01);

  return (
    <Painel id="maiores-devedores" titulo="Quem mais deve">
      <ul className="px-4 pt-1 pb-4 space-y-3.5">
        {maioresDevedores.map((d, i) => (
          <li key={d.id}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <Link
                href={`/clientes/${d.id}`}
                title={d.nome}
                className="min-w-0 truncate text-corpo font-medium text-texto hover:text-marca-700 transition-colors"
              >
                {d.nome}
              </Link>
              <span className="text-corpo font-semibold text-texto numero whitespace-nowrap">{formatarMoeda(d.valor)}</span>
            </div>
            <Barra parte={d.valor / maior} cor="bg-aberto-500" atraso={i * 50} />
          </li>
        ))}
      </ul>
      {clientes > maioresDevedores.length && (
        <p className="px-4 pb-4 text-legenda text-texto-suave">
          {maioresDevedores.length} de {plural(clientes, 'cliente', 'clientes')} com título em aberto
        </p>
      )}
    </Painel>
  );
}
