'use client';

import { useMemo, useState } from 'react';
import { ClienteAgrupado } from '@/types';
import { paraBusca, plural } from '@/lib/format';
import { CLIENTES_POR_VEZ, quantosDesenhar } from '@/lib/lista-aos-poucos';
import { passaNoFiltro, prazoNoRecorte, type FiltroDaFila } from '@/lib/filtro-da-fila';
import { manterOrdem } from '@/lib/ordem-em-uso';
import { niveisDePrioridade, nivelSemAtraso } from '@/lib/nivel-de-prioridade';
import ClienteLinha from './ClienteLinha';
import { useRecorte } from './RecorteDaFila';
import { Botao } from './ui/Botao';
import Seletor from './ui/Seletor';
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
// escondem linhas, nunca reordenam. Com uma linha aberta, a ordem que está na
// tela espera ela fechar (lib/ordem-em-uso.ts). A lista abre sempre em "Todos", e um
// filtro que não acha ninguém diz isso e oferece a volta — cobrança escondida
// sem aviso é cobrança perdida.
//
// Só os primeiros clientes à vista são desenhados; "Mostrar mais" traz os
// seguintes (lib/lista-aos-poucos.ts). Contagem, filtro, busca e ordem olham a
// fila inteira, e o rodapé diz quantos ficaram abaixo.
//
// As linhas que já apareceram continuam MONTADAS (`visivel={false}`): desmontar
// jogaria fora o erro de um envio que ainda estava sendo registrado.
//
// `table` de verdade, não `div` com grid: são dados tabulares, e leitor de
// tela depende da associação célula-cabeçalho para anunciar "Valor em aberto:
// R$ 5.600,00" em vez de ler números soltos. No celular ela não rola na
// horizontal: a tabela vira blocos (`max-md:block`), um cartão por cliente com
// as ações embaixo do nome. Como tabela, a linha expandida reabriria as sete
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

// `soQuandoAberto`: recorte que se abre clicando num valor lá em cima. Só vira
// opção enquanto está ativo, para a barra de filtros continuar curta.
const FILTROS: { id: FiltroDaFila; rotulo: string; cor?: string; soQuandoAberto?: boolean }[] = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'vencidos', rotulo: 'Vencidos', cor: 'bg-risco-500' },
  { id: 'atraso-longo', rotulo: 'Mais de 7 dias', cor: 'bg-risco-500', soQuandoAberto: true },
  { id: 'atraso-leve', rotulo: '1 a 7 dias', cor: 'bg-atencao-500', soQuandoAberto: true },
  { id: 'hoje', rotulo: 'Vencem hoje', cor: 'bg-atencao-500' },
  { id: 'a-vencer', rotulo: 'A vencer', cor: 'bg-breve-500' },
];

const TH = 'px-3 py-2.5 text-legenda font-normal text-texto-suave whitespace-nowrap';

export default function FilaCobranca({ grupos: doServidor, contatos, hoje }: Props) {
  const { filtro, setFiltro } = useRecorte();
  const [busca, setBusca] = useState('');

  const [abertas, setAbertas] = useState<ReadonlySet<string>>(new Set());
  const [naTela, setNaTela] = useState(() => doServidor.map((g) => g.cliente.id));
  const grupos = useMemo(() => {
    if (!doServidor.some((g) => abertas.has(g.cliente.id))) return doServidor;
    const porId = new Map(doServidor.map((g) => [g.cliente.id, g]));
    return manterOrdem([...porId.keys()], naTela).map((id) => porId.get(id)!);
  }, [doServidor, abertas, naTela]);
  if (grupos.length !== naTela.length || grupos.some((g, i) => g.cliente.id !== naTela[i])) {
    setNaTela(grupos.map((g) => g.cliente.id));
  }

  const niveis = useMemo(() => niveisDePrioridade(grupos), [grupos]);
  const termo = paraBusca(busca);
  const visiveis = grupos.filter((g) => passaNoFiltro(filtro, g.titulos) && paraBusca(g.cliente.nome).includes(termo));

  // O primeiro à vista que ainda falta: o único botão em verde cheio da lista.
  const posicaoDoProximo = visiveis.findIndex((g) => !contatos[g.cliente.id]?.hoje);
  const proximo = visiveis[posicaoDoProximo]?.cliente.id;

  // Guardado junto do recorte: mudou o filtro ou a busca, volta ao começo.
  const recorte = `${filtro}|${termo}`;
  const [pedidos, setPedidos] = useState({ recorte, quantos: CLIENTES_POR_VEZ });
  const quantos = quantosDesenhar(
    pedidos.recorte === recorte ? pedidos.quantos : CLIENTES_POR_VEZ,
    posicaoDoProximo,
    visiveis.length,
  );
  const desenhados = new Set(visiveis.slice(0, quantos).map((g) => g.cliente.id));
  const restantes = visiveis.length - quantos;

  // Quem já foi desenhado continua montado; quem nunca foi não tem nada a
  // perder. Montar os 20 mil escondidos fazia cada letra da busca levar 6 s.
  const [montados, setMontados] = useState(desenhados);
  const atuais = [...desenhados].every((id) => montados.has(id)) ? montados : new Set([...montados, ...desenhados]);
  if (atuais !== montados) setMontados(atuais);

  return (
    <section
      aria-labelledby="fila-titulo"
      className="bg-superficie border border-borda rounded-lg shadow-painel overflow-hidden"
    >
      <header className="px-5 pt-5 pb-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-72">
            <h2 id="fila-titulo" className="text-titulo font-medium text-texto">
              Quem cobrar primeiro
            </h2>
            <p className="text-legenda text-texto-suave">
              Uma linha por cliente, com a mensagem pronta. Prioridade: vencidos são Crítica ou Alta, por dias de
              atraso × valor; vence hoje é Média; a vencer é Baixa.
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
              className="w-full h-11 sm:h-9 pl-9 pr-4 rounded-full border border-borda-forte bg-superficie
                         text-base sm:text-corpo text-texto placeholder:text-texto-suave"
            />
          </label>
        </div>

        <Seletor
          rotulo="Filtrar clientes"
          ativa={filtro}
          onMudar={setFiltro}
          className="grid grid-cols-2 sm:inline-flex"
          opcoes={FILTROS.filter((f) => !f.soQuandoAberto || f.id === filtro).map((f) => ({
            id: f.id,
            rotulo: (
              <>
                {f.cor && <span aria-hidden className={`w-2 h-2 shrink-0 rounded-full ${f.cor}`} />}
                {f.rotulo}
                <span className="numero font-normal text-texto-suave">
                  {grupos.filter((g) => passaNoFiltro(f.id, g.titulos)).length}
                </span>
              </>
            ),
          }))}
        />
      </header>

      <p className="sr-only" role="status">
        {plural(visiveis.length, 'cliente na lista', 'clientes na lista')}
      </p>

      {visiveis.length === 0 && (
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

      <table className={`w-full border-collapse ${visiveis.length === 0 ? 'hidden' : 'max-md:block'}`}>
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
            <th scope="col" className={`${TH} text-left hidden xl:table-cell`}>
              Contato
            </th>
            <th scope="col" className={`${TH} text-right pr-5`}>
              Ações
            </th>
          </tr>
        </thead>
        <tbody className="max-md:block">
          {grupos.filter((g) => atuais.has(g.cliente.id)).map((grupo) => {
            const dias = prazoNoRecorte(filtro, grupo.titulos) ?? grupo.diasAtrasoMax;
            return (
            <ClienteLinha
              key={grupo.cliente.id}
              grupo={grupo}
              contato={contatos[grupo.cliente.id] ?? null}
              hoje={hoje}
              dias={dias}
              nivel={dias > 0 ? niveis.get(grupo.cliente.id)! : nivelSemAtraso(dias)}
              proximo={grupo.cliente.id === proximo}
              aberta={abertas.has(grupo.cliente.id)}
              onAbrir={(abrir) =>
                setAbertas((a) => {
                  const nova = new Set(a);
                  if (abrir) nova.add(grupo.cliente.id);
                  else nova.delete(grupo.cliente.id);
                  return nova;
                })
              }
              visivel={desenhados.has(grupo.cliente.id)}
            />
            );
          })}
        </tbody>
      </table>

      {restantes > 0 && (
        <div className="border-t border-borda px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-corpo text-texto-suave">
            Mostrando os <span className="numero">{quantos}</span> primeiros de{' '}
            <span className="numero">{visiveis.length.toLocaleString('pt-BR')}</span> clientes.
          </p>
          <Botao
            className="max-sm:w-full max-sm:h-11"
            onClick={() => setPedidos({ recorte, quantos: quantos + CLIENTES_POR_VEZ })}
          >
            Mostrar mais {Math.min(CLIENTES_POR_VEZ, restantes)}
          </Botao>
        </div>
      )}
    </section>
  );
}
