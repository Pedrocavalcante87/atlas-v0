import { supabase } from '@/lib/supabase';
import { priorizarTitulos, agruparPorCliente } from '@/lib/prioridade';
import { totalRecuperado, JANELA_RECUPERACAO_DIAS } from '@/lib/recuperacao';
import { ler, lerPaginado, SupabaseIndisponivelError } from '@/lib/supabase-io';
import { ultimoContatoPorCliente, foiHoje, rotuloContato } from '@/lib/contato';
import { Titulo, Cliente } from '@/types';
import FilaCobranca, { type ContatoDoCliente } from '@/components/FilaCobranca';
import KpiCard from '@/components/ui/KpiCard';
import Pagina from '@/components/ui/Pagina';
import CabecalhoPagina from '@/components/ui/CabecalhoPagina';
import Aviso from '@/components/ui/Aviso';
import { estiloBotao } from '@/components/ui/Botao';
import { formatarMoeda, comMaiuscula, dataLocalISO, formatarHora, instanteDoBanco, plural } from '@/lib/format';
import { fusoDaEmpresa } from '@/lib/fuso';
import { resumirDia } from '@/lib/resumo-do-dia';
import AtividadeRecente, {
  LIMITE_IMPORTACOES,
  LIMITE_REGISTROS,
  type ImportacaoRecente,
  type Leitura,
  type RegistroRecente,
} from '@/components/AtividadeRecente';
import { IconeImportar, IconeVerificar } from '@/components/ui/Icone';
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
  let recuperado: number | null;

  try {
    [titulosComClientes, recuperado] = await Promise.all([
      lerPaginado<TituloDaFila>((s, apos, limite) => {
        const base = supabase
          .from('titulos')
          .select('*, clientes(*), interacoes(data_envio)', { count: 'exact' })
          .neq('status', 'pago');
        return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(s);
      }, 'títulos da lista do dia'),
      totalRecuperado(),
    ]);
  } catch (e) {
    const mensagem =
      e instanceof SupabaseIndisponivelError ? e.message : 'Erro inesperado ao carregar os dados.';
    return (
      <Pagina>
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
      </Pagina>
    );
  }
  const priorizados = priorizarTitulos(titulosComClientes);

  // Cobrança é por CLIENTE, não por título — um cliente com 3 títulos em
  // aberto aparece uma vez, com mensagem e envio de WhatsApp consolidados
  // (lib/prioridade.ts::agruparPorCliente). Os indicadores no topo contam
  // títulos individuais, que é o que o texto de cada card descreve; o
  // cabeçalho de cada seção conta clientes.
  const grupos = agruparPorCliente(priorizados);
  const gruposVencidos = grupos.filter((g) => g.diasAtrasoMax > 0);
  const gruposPreventivos = grupos.filter((g) => g.diasAtrasoMax <= 0);

  const resumo = resumirDia(priorizados, titulosComClientes);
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
  const filaVazia = priorizados.length === 0;

  return (
    <Pagina>
      <CabecalhoPagina
        titulo="Lista do dia"
        descricao={
          <>
            <p>{hoje}</p>
            {/* O resumo é a resposta à pergunta da tela — "quanto tenho para
                cobrar hoje?" — antes de qualquer card. */}
            <p className="mt-1 text-base text-texto">
              {filaVazia ? (
                'Nenhum título para cobrar hoje'
              ) : (
                <>
                  <span className="numero font-semibold">{resumo.naFila.quantidade}</span>{' '}
                  {resumo.naFila.quantidade === 1 ? 'título' : 'títulos'} de{' '}
                  <span className="numero font-semibold">{resumo.naFila.clientes}</span>{' '}
                  {resumo.naFila.clientes === 1 ? 'cliente' : 'clientes'} ·{' '}
                  <span className="numero font-semibold">{formatarMoeda(resumo.naFila.valor)}</span> na fila de hoje
                </>
              )}
            </p>
          </>
        }
        acoes={
          <>
            {/* Sem botão de importar aqui: a barra superior já o tem em toda
                tela, e com a fila vazia ele é a ação do estado vazio.
                Hora da leitura, não "há 2 min": a página é renderizada a cada
                acesso, então "agora" seria sempre verdade e não diria nada.
                A hora diz quando o banco foi lido, que é o que importa se a
                aba ficou aberta desde cedo. */}
            <span className="text-legenda text-texto-fraco">Atualizado às {formatarHora(agora)}</span>
            <Link href="/" className={estiloBotao('sutil', 'sm')}>
              Atualizar
            </Link>
          </>
        }
      />

      {/* Indicadores, sempre — inclusive com a fila vazia: zero aqui é um zero
          LIDO do banco, e "nada vence hoje, R$ X em aberto" é informação.
          Leitura que falhou nunca chega a este ponto (ver o catch acima).
          Grade: no celular dinheiro ocupa a largura toda (em meia coluna o
          valor era cortado, "R$ 10.56…"), e Vencidos também — é o número que
          pede ação; vence hoje e a vencer dividem a linha seguinte. De 640px
          os três contadores dividem uma linha e os dois valores a seguinte;
          de 1024px, os cinco numa linha só. */}
      <div className="grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-5 gap-3 mb-6">
        <KpiCard
          rotulo="Vencidos"
          valor={resumo.vencidos.quantidade}
          tom={resumo.vencidos.quantidade > 0 ? 'risco' : 'neutro'}
          nota={`${formatarMoeda(resumo.vencidos.valor)} em atraso`}
          href={resumo.vencidos.quantidade > 0 ? '#fila-vencidos' : undefined}
          className="col-span-2 sm:col-span-2 lg:col-span-1"
        />
        {/* Vence hoje e a vencer são neutros: nada aqui está atrasado ainda
            (globals.css, escala de urgência). */}
        <KpiCard
          rotulo="Vencem hoje"
          valor={resumo.vencemHoje.quantidade}
          nota={formatarMoeda(resumo.vencemHoje.valor)}
          href={resumo.vencemHoje.quantidade > 0 ? '#fila-a-vencer' : undefined}
          className="sm:col-span-2 lg:col-span-1"
        />
        <KpiCard
          rotulo="A vencer"
          valor={resumo.aVencer.quantidade}
          nota={`${formatarMoeda(resumo.aVencer.valor)} · até 3 dias`}
          href={resumo.aVencer.quantidade > 0 ? '#fila-a-vencer' : undefined}
          className="sm:col-span-2 lg:col-span-1"
        />
        <KpiCard
          rotulo="Em aberto"
          valor={formatarMoeda(resumo.emAberto.valor)}
          nota={`${plural(resumo.emAberto.quantidade, 'título não pago', 'títulos não pagos')}`}
          className="col-span-2 sm:col-span-3 lg:col-span-1"
        />
        {/* null = a apuração falhou. Mostrar "—" em vez de R$ 0,00: zero
            seria uma afirmação falsa sobre dinheiro. */}
        <KpiCard
          rotulo="Recuperado"
          valor={recuperado === null ? '—' : formatarMoeda(recuperado)}
          tom={recuperado ? 'marca' : 'neutro'}
          nota={recuperado === null ? 'indisponível' : `últimos ${JANELA_RECUPERACAO_DIAS} dias`}
          className="col-span-2 sm:col-span-3 lg:col-span-1"
        />
      </div>

      {filaVazia ? (
        <FilaVazia emAberto={resumo.emAberto.quantidade} />
      ) : (
        <div className="space-y-5">
          <FilaCobranca
            id="fila-vencidos"
            titulo="Vencidos"
            complemento="cobrar hoje"
            rotuloPrazo="Atraso"
            grupos={gruposVencidos}
            contatos={contatos}
            hoje={hojeISO}
          />
          <FilaCobranca
            id="fila-a-vencer"
            titulo="A vencer"
            complemento="enviar lembrete"
            rotuloPrazo="Vence"
            grupos={gruposPreventivos}
            contatos={contatos}
            hoje={hojeISO}
          />
        </div>
      )}

      <section aria-labelledby="atividade-titulo" className="mt-8">
        <h2
          id="atividade-titulo"
          className="text-legenda font-medium text-texto-suave uppercase tracking-[0.04em] mb-3"
        >
          Atividade recente
        </h2>
        <AtividadeRecente importacoes={importacoes} registros={registros} />
      </section>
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
 * Compacto e alinhado à esquerda, na largura da grade: é uma linha de status
 * do dia, não a tela inteira. Sem ilustração nem emoji — o ícone vem do
 * conjunto do sistema (components/ui/Icone.tsx).
 */
function FilaVazia({ emAberto }: { emAberto: number }) {
  const semCarteira = emAberto === 0;
  return (
    <section
      aria-labelledby="fila-vazia-titulo"
      className="flex flex-col sm:flex-row sm:items-center gap-4 bg-superficie border border-borda rounded-lg px-5 py-5 sm:px-6"
    >
      <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
        <span
          className={`grid place-items-center w-10 h-10 shrink-0 rounded-lg border ${
            semCarteira
              ? 'bg-superficie-sutil border-borda text-texto-suave'
              : 'bg-marca-50 border-marca-200 text-marca-700'
          }`}
        >
          {semCarteira ? <IconeImportar className="w-5 h-5" /> : <IconeVerificar className="w-5 h-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="fila-vazia-titulo" className="text-destaque font-semibold text-texto">
            {semCarteira ? 'Nenhum título em aberto' : 'Nada para cobrar hoje'}
          </h2>
          <p className="text-corpo text-texto-suave mt-0.5 max-w-2xl">
            {semCarteira
              ? 'Importe a planilha de contas a receber e o Atlas monta a lista de quem cobrar primeiro, com a mensagem pronta.'
              : `${plural(emAberto, 'título continua', 'títulos continuam')} em aberto fora da fila: vence${emAberto === 1 ? '' : 'm'} depois dos próximos 3 dias ou aguarda${emAberto === 1 ? '' : 'm'} uma promessa ou um retorno do cliente.`}
          </p>
        </div>
      </div>
      <Link href="/upload" className={`${estiloBotao('primario')} self-start sm:self-auto shrink-0`}>
        <IconeImportar className="w-4 h-4" />
        {semCarteira ? 'Importar carteira' : 'Importar planilha'}
      </Link>
    </section>
  );
}
