import { supabase } from '@/lib/supabase';
import { priorizarTitulos, agruparPorCliente } from '@/lib/prioridade';
import { lerRecuperado, type Recuperado, JANELA_RECUPERACAO_DIAS } from '@/lib/recuperacao';
import { ler, lerPaginado, SupabaseIndisponivelError } from '@/lib/supabase-io';
import { ultimoContatoPorCliente, foiHoje, rotuloContato } from '@/lib/contato';
import { Titulo, Cliente } from '@/types';
import { Suspense } from 'react';
import FilaCobranca, { type ContatoDoCliente } from '@/components/FilaCobranca';
import { AbrirNaLista, RecorteDaFila } from '@/components/RecorteDaFila';
import CobrarHoje from '@/components/CobrarHoje';
import EvolucaoDaCarteira from '@/components/EvolucaoDaCarteira';
import DistribuicaoDosVencimentos from '@/components/DistribuicaoDosVencimentos';
import GraficoRecuperado from '@/components/GraficoRecuperado';
import HistoricoDeCobrancas from '@/components/HistoricoDeCobrancas';
import UltimaLeitura from '@/components/UltimaLeitura';
import MaioresDevedores from '@/components/MaioresDevedores';
import { FalhaDoGrafico, GraficoCarregando } from '@/components/graficos/Vazio';
import Painel from '@/components/ui/Painel';
import KpiCard from '@/components/ui/KpiCard';
import Pagina from '@/components/ui/Pagina';
import CabecalhoPagina from '@/components/ui/CabecalhoPagina';
import Aviso from '@/components/ui/Aviso';
import { estiloBotao } from '@/components/ui/Botao';
import { comMaiuscula, dataLocalISO, formatarHora, instanteDoBanco, plural } from '@/lib/format';
import { fusoDaEmpresa } from '@/lib/fuso';
import { resumirCarteira } from '@/lib/carteira';
import { resumirDia } from '@/lib/resumo-do-dia';
import AtividadeRecente, {
  LIMITE_IMPORTACOES,
  LIMITE_REGISTROS,
  type ImportacaoRecente,
  type Leitura,
  type RegistroRecente,
} from '@/components/AtividadeRecente';
import { IconeAlerta, IconeArquivo, IconeImportar, IconePago, IconePromessa, IconeRelogio, IconeVerificar } from '@/components/ui/Icone';
import Link from 'next/link';
import type { Metadata } from 'next';

// Título completo: o `template` do layout raiz não se aplica ao segmento dele mesmo.
export const metadata: Metadata = {
  title: { absolute: 'Lista do dia · Atlas' },
};

export const revalidate = 0;
export const dynamic = 'force-dynamic';

/** O que a home lê de cada título: o cliente e QUANDO houve contato. */
type TituloDaFila = Titulo & {
  clientes: Cliente;
  interacoes: { data_envio: string | null }[] | null;
};

interface ImportacaoLida {
  id: string;
  status: ImportacaoRecente['status'];
  arquivo_nome: string | null;
  linhas_validas: number;
  criado_em: string;
  confirmada_em: string | null;
}

interface RegistroLido {
  id: string;
  data_envio: string;
  resultado: string | null;
  nome_destino: string | null;
  valor: number | null;
  titulos: {
    cliente_id: string;
    valor: number;
    clientes: { nome: string } | null;
  } | null;
}

/**
 * Atividade recente: duas leituras curtas, com `ler` e limite — não alimentam
 * soma nenhuma, e a tela diz que mostra só as últimas. Nunca rejeita: cada
 * lado volta `ok: false` sozinho, e a fila do dia não depende delas.
 */
async function lerAtividade(agora: Date): Promise<[Leitura<ImportacaoRecente>, Leitura<RegistroRecente>]> {
  const [imps, regs] = await Promise.allSettled([
    ler<ImportacaoLida[]>(
      (s) =>
        supabase
          .from('importacoes')
          .select('id, status, arquivo_nome, linhas_validas, criado_em, confirmada_em')
          .in('status', ['confirmada', 'interrompida', 'confirmando', 'desfeita'])
          .order('criado_em', { ascending: false })
          .limit(LIMITE_IMPORTACOES)
          .abortSignal(s),
      'importações recentes',
    ),
    ler<RegistroLido[]>(
      (s) =>
        supabase
          .from('interacoes')
          .select('id, data_envio, resultado, nome_destino, valor, titulos(cliente_id, valor, clientes(nome))')
          .not('data_envio', 'is', null)
          .order('data_envio', { ascending: false })
          .limit(LIMITE_REGISTROS)
          .abortSignal(s)
          // Sem tipos gerados, o parser do supabase-js lê o embed de muitos-
          // para-um como lista; o PostgREST devolve um objeto (ou null).
          .overrideTypes<RegistroLido[], { merge: false }>(),
      'registros recentes',
    ),
  ]);

  const importacoes: Leitura<ImportacaoRecente> =
    imps.status === 'fulfilled'
      ? {
          ok: true,
          itens: imps.value.data.map((i) => ({
            id: i.id,
            arquivo: i.arquivo_nome ?? 'Arquivo sem nome',
            linhas: i.linhas_validas,
            quando: rotuloContato(instanteDoBanco(i.confirmada_em ?? i.criado_em), agora),
            status: i.status,
          })),
        }
      : { ok: false };

  // Nome e valor: primeiro a fotografia do envio (o que o Atlas entregou
  // naquele momento), depois o título como está hoje. Registro anterior à
  // fotografia, de título já apagado, fica sem valor — nunca com um inventado.
  const registros: Leitura<RegistroRecente> =
    regs.status === 'fulfilled'
      ? {
          ok: true,
          itens: regs.value.data.map((r) => {
            const valor = r.valor ?? r.titulos?.valor ?? null;
            return {
              id: r.id,
              nome: r.nome_destino ?? r.titulos?.clientes?.nome ?? 'Cliente removido',
              clienteId: r.titulos?.cliente_id ?? null,
              quando: rotuloContato(instanteDoBanco(r.data_envio), agora),
              valor: valor === null ? null : Number(valor),
              resultado: r.resultado,
            };
          }),
        }
      : { ok: false };

  return [importacoes, registros];
}

export default async function HomePage() {
  const agora = new Date();
  // Começa junto com a fila e nunca rejeita: falha aqui não pode derrubar a
  // lista do dia nem atrasá-la além do prazo de leitura.
  const atividade = lerAtividade(agora);

  // Busca tudo que ainda não foi pago e deixa o domínio decidir quem entra na
  // fila de hoje (lib/prioridade.ts::estaNaFilaHoje) — títulos com promessa
  // vencida ou silêncio expirado precisam voltar, e um filtro
  // .eq('status','aberto') aqui os esconderia para sempre.
  //
  // `lerPaginado` impõe prazo, transforma qualquer falha em exceção e busca
  // TODAS as páginas. Dois motivos, os dois medidos:
  //
  //  - uma lista do dia vazia precisa significar "não há o que cobrar hoje",
  //    nunca "a consulta falhou". Sem prazo, uma queda de DNS deixava esta
  //    página carregando por mais de um minuto antes de decidir o que mostrar;
  //  - o PostgREST corta a resposta em 1000 linhas (confirmado neste projeto:
  //    com 1149 títulos não pagos, um `select` sem paginar devolveu 1000). A
  //    lista do dia simplesmente perderia as cobranças excedentes, em silêncio.
  //
  // `interacoes(data_envio)` traz só a data de cada contato, não a mensagem:
  // é o que a fila precisa para dizer quem já foi cobrado hoje. O embed não
  // muda a paginação, que continua sendo por `titulos.id`.
  let titulosComClientes: TituloDaFila[];
  let recuperado: Recuperado | null;

  try {
    [titulosComClientes, recuperado] = await Promise.all([
      lerPaginado<TituloDaFila>((s, apos, limite) => {
        const base = supabase
          .from('titulos')
          .select('*, clientes(*), interacoes(data_envio)', { count: 'exact' })
          .neq('status', 'pago');
        return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(s);
      }, 'títulos da lista do dia'),
      lerRecuperado(undefined, agora),
    ]);
  } catch (e) {
    const mensagem =
      e instanceof SupabaseIndisponivelError ? e.message : 'Erro inesperado ao carregar os dados.';
    return (
      <Pagina>
        <UltimaLeitura falha={mensagem}>
        <CabecalhoPagina titulo="Lista do dia" />
        {/* Nenhum número nem lista vazia: "nada para cobrar" seria uma
            afirmação falsa quando a verdade é "não consegui ler o banco". */}
        <Aviso
          tom="risco"
          titulo="Não foi possível carregar a lista do dia"
          acao={
            <Link href="/" className={estiloBotao('secundario', 'sm')}>
              Tentar de novo
            </Link>
          }
        >
          {mensagem}
        </Aviso>
        </UltimaLeitura>
      </Pagina>
    );
  }
  const priorizados = priorizarTitulos(titulosComClientes);

  // Cobrança é por CLIENTE, não por título — um cliente com 3 títulos em
  // aberto aparece uma vez, com mensagem e envio de WhatsApp consolidados
  // (lib/prioridade.ts::agruparPorCliente). Os indicadores no topo contam
  // títulos individuais, que é o que o texto de cada card descreve; a
  // lista e os filtros dela contam clientes.
  const grupos = agruparPorCliente(priorizados);
  // Vencidos antes dos que ainda vão vencer, cada bloco na ordem do domínio.
  const fila = [
    ...grupos.filter((g) => g.diasAtrasoMax > 0),
    ...grupos.filter((g) => g.diasAtrasoMax <= 0),
  ];

  const resumo = resumirDia(priorizados, titulosComClientes);
  const carteira = resumirCarteira(titulosComClientes);
  const [importacoes, registros] = await atividade;

  // Último contato calculado AQUI, no servidor, e entregue pronto: o rótulo
  // depende do relógio ("hoje às 10:32"), e calculá-lo no navegador arriscaria
  // o servidor e o navegador discordarem sobre o fuso na hidratação. Mesmo
  // relógio de calcularDiasAtraso — os dois precisam concordar sobre que dia
  // é hoje.
  const contatos: Record<string, ContatoDoCliente> = {};
  for (const [clienteId, instante] of ultimoContatoPorCliente(titulosComClientes)) {
    contatos[clienteId] = {
      rotulo: rotuloContato(instante, agora),
      hoje: foiHoje(instante, agora),
    };
  }

  const hoje = comMaiuscula(
    agora.toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: fusoDaEmpresa(),
    }),
  );
  const hojeISO = dataLocalISO(agora);
  const contatadosHoje = fila.filter((g) => contatos[g.cliente.id]?.hoje).length;
  const filaVazia = priorizados.length === 0;

  return (
    <Pagina>
      {/* Na mesma posição da tela de falha acima: é o que mantém a lista
          montada quando uma releitura não responde. */}
      <UltimaLeitura falha={null}>
      <RecorteDaFila>
      <CabecalhoPagina
        titulo="Lista do dia"
        descricao={hoje}
        acoes={
          <>
            {/* Hora da leitura, não "há 2 min": a página é renderizada a cada
                acesso, então "agora" seria sempre verdade e não diria nada.
                A hora diz quando o banco foi lido, que é o que importa se a
                aba ficou aberta desde cedo. */}
            <span className="text-legenda text-texto-suave">Atualizado às {formatarHora(agora)}</span>
            <Link href="/" className={estiloBotao('secundario', 'sm')}>
              Atualizar
            </Link>
          </>
        }
      />

      {/* Abertura, indicadores, gráficos, lista, apoio. No celular a lista sobe
          para logo depois da abertura: quem abre no celular vai cobrar, e os
          gráficos somariam três telas antes dela. */}
      <div className="flex flex-col gap-4">
        {filaVazia ? (
          <FilaVazia emAberto={resumo.emAberto.quantidade} />
        ) : (
          <CobrarHoje resumo={resumo} contatadosHoje={contatadosHoje} />
        )}

        {/* Indicadores, sempre — inclusive com a fila vazia: zero aqui é um
            zero LIDO do banco, e "nada vence hoje, R$ X em aberto" é
            informação. Leitura que falhou nunca chega a este ponto (ver o
            catch acima). Os três primeiros somem no celular porque a abertura
            já diz os mesmos valores. */}
        <section
          aria-label="Indicadores"
          className="max-sm:order-2 grid grid-cols-1 sm:grid-cols-6 xl:grid-cols-5 gap-4"
        >
          <KpiCard
            emPe
            rotulo="Vencidos"
            valor={resumo.vencidos.valor}
            moeda
            tom="risco"
            zerado={resumo.vencidos.quantidade === 0}
            acao={resumo.vencidos.quantidade > 0 && <AbrirNaLista filtro="vencidos" rotulo="Ver os vencidos na lista" />}
            icone={<IconeAlerta />}
            nota={plural(resumo.vencidos.quantidade, 'título em atraso', 'títulos em atraso')}
            className="max-sm:hidden sm:col-span-2 xl:col-span-1"
          />
          <KpiCard
            emPe
            rotulo="Vencem hoje"
            valor={resumo.vencemHoje.valor}
            moeda
            tom="atencao"
            zerado={resumo.vencemHoje.quantidade === 0}
            acao={resumo.vencemHoje.quantidade > 0 && <AbrirNaLista filtro="hoje" rotulo="Ver na lista quem vence hoje" />}
            icone={<IconePromessa />}
            nota={plural(resumo.vencemHoje.quantidade, 'título', 'títulos')}
            className="max-sm:hidden sm:col-span-2 xl:col-span-1"
          />
          <KpiCard
            emPe
            rotulo="A vencer"
            valor={resumo.aVencer.valor}
            moeda
            tom="breve"
            zerado={resumo.aVencer.quantidade === 0}
            acao={resumo.aVencer.quantidade > 0 && <AbrirNaLista filtro="a-vencer" rotulo="Ver na lista quem ainda vai vencer" />}
            icone={<IconeRelogio />}
            nota={`${plural(resumo.aVencer.quantidade, 'título', 'títulos')}, até 3 dias`}
            className="max-sm:hidden sm:col-span-2 xl:col-span-1"
          />
          <KpiCard
            emPe
            rotulo="Em aberto"
            valor={resumo.emAberto.valor}
            moeda
            tom="aberto"
            zerado={resumo.emAberto.valor === 0}
            icone={<IconeArquivo />}
            nota={plural(resumo.emAberto.quantidade, 'título não pago', 'títulos não pagos')}
            className="sm:col-span-3 xl:col-span-1"
          />
          {/* null = a apuração falhou. Mostrar "—" em vez de R$ 0,00: zero
              seria uma afirmação falsa sobre dinheiro. */}
          <KpiCard
            emPe
            rotulo="Recuperado"
            valor={recuperado?.total ?? '—'}
            moeda
            tom={recuperado === null ? 'neutro' : 'marca'}
            zerado={!recuperado?.total}
            icone={<IconePago />}
            nota={
              recuperado === null
                ? 'indisponível'
                : `${plural(recuperado.quantidade, 'título', 'títulos')}, últimos ${JANELA_RECUPERACAO_DIAS} dias`
            }
            className="sm:col-span-3 xl:col-span-1"
          />
        </section>

        <section aria-label="Gráficos" className="max-sm:order-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Painel
            id="evolucao"
            titulo="Evolução da carteira"
            grafico
            complemento="Saldo no fim de cada dia"
            className="md:max-xl:col-span-2"
          >
            <Suspense fallback={<GraficoCarregando />}>
              <EvolucaoDaCarteira
                naoPagos={titulosComClientes}
                agora={agora}
              />
            </Suspense>
          </Painel>
          <Painel id="vencimentos" titulo="Distribuição dos títulos" grafico complemento="Em aberto, por dias até o vencimento ou desde ele">
            <DistribuicaoDosVencimentos porVencimento={carteira.porVencimento} />
          </Painel>
          <Painel id="recuperacao" titulo="Recuperação" grafico complemento="Marcados como pagos, por dia">
            {recuperado ? (
              <GraficoRecuperado porDia={recuperado.porDia} />
            ) : (
              <FalhaDoGrafico oQue="os pagamentos" />
            )}
          </Painel>
        </section>

        {!filaVazia && (
          <div id="fila" tabIndex={-1} className="outline-none max-sm:order-1 min-w-0 scroll-mt-4 max-lg:scroll-mt-19">
            <FilaCobranca grupos={fila} contatos={contatos} hoje={hojeISO} />
          </div>
        )}

        <div className="max-sm:order-4 grid gap-4 lg:grid-cols-2">
          <Painel id="cobrancas" titulo="Histórico de cobranças" grafico complemento="Clientes cobrados por dia, últimos 30 dias">
            <Suspense fallback={<GraficoCarregando />}>
              <HistoricoDeCobrancas agora={agora} />
            </Suspense>
          </Painel>
          <MaioresDevedores carteira={carteira} />
          <AtividadeRecente importacoes={importacoes} registros={registros} />
        </div>
      </div>
      </RecorteDaFila>
      </UltimaLeitura>
    </Pagina>
  );
}

/**
 * Fila vazia, em duas versões que dizem coisas diferentes: "não há carteira"
 * pede uma importação; "a carteira existe e ninguém entra na fila hoje" diz
 * quanto continua em aberto fora dela, para não parecer que sumiu.
 * Não diz "tudo em dia": um título com promessa pode estar vencido e fora da
 * fila ao mesmo tempo, e "em dia" seria falso sobre ele.
 *
 * Ocupa o lugar da abertura, no verde escuro do cartão de progresso: é a primeira tela de
 * quem acabou de entrar. Sem ilustração nem emoji — o ícone vem do conjunto do
 * sistema (components/ui/Icone.tsx).
 */
function FilaVazia({ emAberto }: { emAberto: number }) {
  const semCarteira = emAberto === 0;
  return (
    <section
      aria-labelledby="fila-vazia-titulo"
      data-escuro
      className="flex flex-col sm:flex-row sm:items-center gap-5 bg-faixa text-white rounded-lg shadow-painel p-5 sm:px-8 sm:py-7"
    >
      <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
        <span
          aria-hidden
          className="grid place-items-center w-11 h-11 shrink-0 rounded-md bg-casca-ativa text-casca-texto"
        >
          {semCarteira ? <IconeImportar className="w-5 h-5" /> : <IconeVerificar className="w-5 h-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="fila-vazia-titulo" className="text-titulo font-medium">
            {semCarteira ? 'Nenhum título em aberto' : 'Nada para cobrar hoje'}
          </h2>
          <p className="text-corpo text-marca-100 mt-0.5 max-w-2xl">
            {semCarteira
              ? 'Importe a planilha de contas a receber e o Atlas monta a lista de quem cobrar primeiro, com a mensagem pronta.'
              : `${plural(emAberto, 'título continua', 'títulos continuam')} em aberto fora da fila: vence${emAberto === 1 ? '' : 'm'} depois dos próximos 3 dias ou aguarda${emAberto === 1 ? '' : 'm'} uma promessa ou um retorno do cliente.`}
          </p>
        </div>
      </div>
      <Link href="/upload" className={`${estiloBotao('secundario')} self-start sm:self-auto shrink-0`}>
        <IconeImportar className="w-4 h-4" />
        {semCarteira ? 'Importar carteira' : 'Importar planilha'}
      </Link>
    </section>
  );
}
