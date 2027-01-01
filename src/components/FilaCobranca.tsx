'use client';

import { useState } from 'react';
import { ClienteAgrupado } from '@/types';
import { paraBusca, plural } from '@/lib/format';
import { niveisDePrioridade } from '@/lib/nivel-de-prioridade';
import ClienteLinha from './ClienteLinha';
import { Botao } from './ui/Botao';
import { IconeBusca } from './ui/Icone';

// ---------------------------------------------------------------------------
// A fila do dia como tabela.
//
// Continua sendo uma lista de CLIENTES, não de títulos — a regra central do
// produto ("cobrar a pessoa, não cada título") não muda por causa do formato.
// Cada linha agrupa os títulos em aberto de um cliente, e a expansão mostra os
// títulos individuais, onde o resultado é registrado.
//
// A ordem é a que chega da página (lib/prioridade.ts): filtro e busca só
// escondem linhas, nunca reordenam. A lista abre sempre em "Todos", e um
// filtro que não acha ninguém diz isso e oferece a volta — cobrança escondida
// sem aviso é cobrança perdida.
//
// As linhas escondidas continuam MONTADAS (`visivel={false}`): desmontar
// jogaria fora o erro de um envio que ainda estava sendo registrado.
//
// `table` de verdade, não `div` com grid: são dados tabulares, e leitor de
// tela depende da associação célula-cabeçalho para anunciar "Valor em aberto:
// R$ 5.600,00" em vez de ler números soltos. No celular ela não rola na
// horizontal: a tabela vira blocos (`max-md:block`), um cartão por cliente com
// as ações embaixo do nome. Como tabela, a linha expandida reabriria as seis
// colunas e espremeria o cartão em uma delas.
// ---------------------------------------------------------------------------

/** O que a fila sabe do último contato com o cliente, já em texto. */
export interface ContatoDoCliente {
  /** "hoje às 10:32", "há 3 dias" — calculado no servidor (lib/contato.ts). */
  rotulo: string;
  hoje: boolean;
}

interface Props {
  grupos: ClienteAgrupado[];
  contatos: Record<string, ContatoDoCliente>;
  /** YYYY-MM-DD no fuso da empresa, calculado no servidor (ver ClienteLinha). */
  hoje: string;
}

type Filtro = 'todos' | 'vencidos' | 'hoje' | 'a-vencer';

// O cliente entra pelo título MAIS atrasado dele, e por isso em um filtro só:
// os três somam "Todos".
const FILTROS: { id: Filtro; rotulo: string; cor?: string; aceita: (diasAtrasoMax: number) => boolean }[] = [
  { id: 'todos', rotulo: 'Todos', aceita: () => true },
  { id: 'vencidos', rotulo: 'Vencidos', cor: 'bg-risco-500', aceita: (d) => d > 0 },
  { id: 'hoje', rotulo: 'Vencem hoje', cor: 'bg-atencao-500', aceita: (d) => d === 0 },
  { id: 'a-vencer', rotulo: 'A vencer', cor: 'bg-breve-500', aceita: (d) => d < 0 },
];

const TH = 'px-3 py-2.5 text-legenda font-medium text-texto-suave whitespace-nowrap';

export default function FilaCobranca({ grupos, contatos, hoje }: Props) {
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [busca, setBusca] = useState('');

  const aceita = FILTROS.find((f) => f.id === filtro)!.aceita;
  const niveis = niveisDePrioridade(grupos);
  const termo = paraBusca(busca);
  const visiveis = new Set(
    grupos
      .filter((g) => aceita(g.diasAtrasoMax) && paraBusca(g.cliente.nome).includes(termo))
      .map((g) => g.cliente.id),
  );

  return (
    <section
      aria-labelledby="fila-titulo"
      className="bg-superficie border border-borda rounded-lg overflow-hidden"
    >
      <header className="px-4 pt-4 pb-3.5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-72">
            <h2 id="fila-titulo" className="text-titulo font-semibold text-texto">
              Quem cobrar primeiro
            </h2>
            <p className="text-legenda text-texto-suave">
              Uma linha por cliente, com a mensagem pronta. A prioridade compara dias de atraso × valor entre os
              vencidos de hoje.
            </p>
          </div>
          <label className="relative w-full sm:w-60">
            <span className="sr-only">Buscar cliente na lista de hoje</span>
            <IconeBusca className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-texto-suave pointer-events-none" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar cliente"
              className="w-full h-11 sm:h-9 pl-9 pr-3 rounded-md border border-borda-forte bg-superficie
                         text-base sm:text-corpo text-texto placeholder:text-texto-suave"
            />
          </label>
        </div>

        <div role="group" aria-label="Filtrar clientes" className="flex flex-wrap gap-2">
          {FILTROS.map((f) => {
            const ativo = f.id === filtro;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={ativo}
                onClick={() => setFiltro(f.id)}
                className={`inline-flex items-center gap-2 h-11 sm:h-9 px-3.5 rounded-full border text-legenda font-medium transition-colors cursor-pointer ${
                  ativo
                    ? 'bg-marca-700 border-marca-700 text-white'
                    : 'bg-superficie border-borda text-tinta-700 hover:border-borda-forte hover:bg-linha-hover'
                }`}
              >
                {f.cor && (
                  <span
                    aria-hidden
                    className={`w-2.5 h-2.5 rounded-full ${f.cor} ${ativo ? 'ring-2 ring-white/70' : ''}`}
                  />
                )}
                {f.rotulo}{' '}
                <span className="numero">{grupos.filter((g) => f.aceita(g.diasAtrasoMax)).length}</span>
              </button>
            );
          })}
        </div>
      </header>

      <p className="sr-only" role="status">
        {plural(visiveis.size, 'cliente na lista', 'clientes na lista')}
      </p>

      {visiveis.size === 0 && (
        <div className="border-t border-borda px-4 py-5 flex flex-wrap items-center gap-3">
          <p className="text-corpo text-texto-suave">Nenhum cliente da lista de hoje com esse filtro.</p>
          <Botao
            tamanho="sm"
            onClick={() => {
              setFiltro('todos');
              setBusca('');
            }}
          >
            Ver todos
          </Botao>
        </div>
      )}

      <table className={`w-full border-collapse ${visiveis.size === 0 ? 'hidden' : 'max-md:block'}`}>
        <caption className="sr-only">Clientes para cobrar hoje, do mais urgente ao menos urgente</caption>
        <thead className="hidden md:table-header-group">
          <tr className="border-y border-borda bg-cabecalho">
            <th className="w-10">
              <span className="sr-only">Expandir</span>
            </th>
            <th scope="col" className={`${TH} text-left`}>
              Cliente
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Em aberto
            </th>
            <th scope="col" className={`${TH} text-left`}>
              Prazo
            </th>
            <th scope="col" className={`${TH} text-left hidden xl:table-cell`}>
              Prioridade
            </th>
            <th scope="col" className={`${TH} text-right pr-5`}>
              Ações
            </th>
          </tr>
        </thead>
        <tbody className="max-md:block">
          {grupos.map((grupo) => (
            <ClienteLinha
              key={grupo.cliente.id}
              grupo={grupo}
              contato={contatos[grupo.cliente.id] ?? null}
              hoje={hoje}
              nivel={niveis.get(grupo.cliente.id)!}
              visivel={visiveis.has(grupo.cliente.id)}
            />
          ))}
        </tbody>
      </table>
    </section>
  );
}
