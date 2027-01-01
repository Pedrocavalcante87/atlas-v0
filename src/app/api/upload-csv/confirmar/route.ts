import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { gravar, ler, lerPaginado, SupabaseIndisponivelError } from '@/lib/supabase-io';
import {
  validarLinhaRecebida,
  clientesParaUpsert,
  planejarImportacao,
  emLotes,
  type LinhaImportacao,
  type NotaACompletar,
  type PlanoDeImportacao,
  type TituloExistente,
  type TituloParaInserir,
} from '@/lib/csv-import';
import { gravarLoteDeTitulos, planejarComNotas, type Portas } from '@/lib/importacao';
import {
  idDoLote,
  linhasAutorizadas,
  motivoLoteIndisponivel,
  paraLinhaRecebida,
  faltaMigrationDoLote,
  MENSAGEM_FALTA_MIGRATION,
  faltaMigrationDaNota,
  MENSAGEM_FALTA_MIGRATION_DA_NOTA,
  STATUS_CONFIRMAVEIS,
  type LinhaEncenada,
  type StatusDoLote,
} from '@/lib/lote-importacao';

// Lotes. Os dois primeiros limites são de tamanho de corpo/URL, não de banco:
// os ids de cliente do filtro `.in(...)` viajam na query string, então um lote
// grande demais estoura o limite de URL do PostgREST/Cloudflare antes de
// chegar ao Postgres.
const LOTE_UPSERT_CLIENTES = 500;
const LOTE_IDS_EM_FILTRO = 100;
const LOTE_INSERT_TITULOS = 500;

// ---------------------------------------------------------------------------
// Confirma uma importação já revisada em /api/upload-csv (prévia). Recebe só o
// ID DO LOTE que a prévia gravou (supabase/migration-03) e lê as linhas do
// banco. Até 2026-12-08 recebia as próprias linhas de volta do navegador, o que
// fazia o servidor gravar o que o navegador mandasse; agora o navegador só
// escolhe QUAL lote confirmar. Cada linha continua sendo revalidada aqui
// (validarLinhaRecebida) — a regra é uma só nas duas pontas, mesmo quando a
// fonte é o próprio banco.
//
// Confirmar duas vezes não grava duas vezes: o lote é "reservado" com uma
// troca de status condicional (só sai de 'previa' ou 'interrompida'), que o
// Postgres faz de forma atômica. Quem não consegue a reserva recebe 409 com o
// motivo. E todo título gravado leva `importacao_id` e `importacao_linha`.
//
// Também refaz a checagem de duplicata por segurança — dado pode ter mudado
// entre a prévia e a confirmação (ex: usuário deixou a prévia aberta e
// importou de outro jeito enquanto isso).
//
// GRAVAÇÃO EM LOTE: antes esta rota fazia 3 idas ao banco por linha (upsert
// cliente → consulta duplicata → insert título). 90 linhas custavam 270
// requisições e ~67s, crescendo linearmente; e, quando a rede caía, cada linha
// pagava um stall de DNS inteiro, o que transformou uma queda de ~10s em 78s de
// espera e num relatório que culpava as linhas do CSV. Agora o trabalho é
// sempre o mesmo punhado de requisições em lote, e a decisão de quem inserir
// acontece em memória (lib/csv-import.ts::planejarImportacao), onde os testes
// alcançam.
// ---------------------------------------------------------------------------

type Resultado = 'completo' | 'parcial' | 'indisponivel';

interface Relatorio {
  resultado: Resultado;
  count: number;
  duplicatas: number;
  /** Iguais a um título já pago e não autorizadas: ficaram de fora de propósito. */
  jaPagas: number;
  /** Títulos que já existiam sem o número da nota e agora o têm. */
  notasCompletadas: number;
  naoGravadas: number;
  errors: string[];
  message: string;
}

function montarMensagem(r: Omit<Relatorio, 'message'>): string {
  if (r.resultado === 'indisponivel') {
    return r.count > 0
      ? `Conexão perdida durante a importação. ${r.count} título(s) chegaram a ser gravados; ` +
        `${r.naoGravadas} não. Reimportar o mesmo arquivo é seguro — o que já entrou será ` +
        `reconhecido como duplicata.`
      : 'Não foi possível gravar: o banco de dados não respondeu. Nenhum título foi importado. ' +
        'Reimportar o mesmo arquivo é seguro.';
  }
  return (
    `${r.count} título(s) importado(s)` +
    (r.duplicatas > 0 ? ` · ${r.duplicatas} duplicata(s) ignorada(s)` : '') +
    (r.jaPagas > 0 ? ` · ${r.jaPagas} já paga(s), não importada(s)` : '') +
    (r.notasCompletadas > 0 ? ` · número da nota anotado em ${r.notasCompletadas} título(s)` : '') +
    // Um erro de banco interrompe a importação, então pode haver linhas que
    // nem chegaram a ser tentadas. Omitir esse número deixaria "3 importados ·
    // 1 erro" parecer um desfecho pequeno quando 400 linhas ficaram de fora.
    (r.naoGravadas > 0 ? ` · ${r.naoGravadas} não gravado(s)` : '') +
    (r.errors.length > 0 ? ` · ${r.errors.length} erro(s)` : '')
  );
}

function responder(parcial: Omit<Relatorio, 'message'>): NextResponse {
  const relatorio: Relatorio = { ...parcial, message: montarMensagem(parcial) };
  // 503 só quando a operação não pôde ser concluída por indisponibilidade da
  // dependência. Rejeição de linha por dado ruim continua sendo 200 com
  // relatório — a operação aconteceu, alguns itens é que foram recusados, e
  // isso é resposta legítima de um import em lote.
  const status = relatorio.resultado === 'indisponivel' ? 503 : 200;
  return NextResponse.json(
    relatorio.resultado === 'indisponivel'
      ? { ...relatorio, error: relatorio.message }
      : relatorio,
    { status },
  );
}

/**
 * Grava um lote de títulos e devolve QUANTOS entraram de fato.
 *
 * `.select('id')` não é enfeite: é a diferença entre contar o que se pediu e
 * contar o que o banco aceitou. Antes esta função presumia `lote.length`, o que
 * já era frágil e passaria a mentir agora que o banco pode recusar linhas por
 * conflito.
 *
 * O `insert` é atômico: ou entra o lote inteiro, ou nenhum — inclusive quando
 * uma única linha bate no índice único. Quem trata isso é
 * `lib/importacao.ts::gravarLoteDeTitulos`.
 */
async function inserirLote(importacaoId: string, lote: TituloParaInserir[]) {
  return gravar<{ id: string }[]>(
    (sinal) =>
      supabase
        .from('titulos')
        .insert(
          lote.map((t) => ({
            cliente_id: t.cliente_id,
            valor: t.valor,
            data_vencimento: t.data_vencimento,
            status: 'aberto',
            importacao_id: importacaoId,
            importacao_linha: t.linha,
            numero_nota: t.numero_nota ?? null,
          })),
        )
        .select('id')
        .abortSignal(sinal),
    `insert de ${lote.length} título(s)`,
  );
}

/** Títulos destes clientes, em qualquer status, lidos agora. */
async function titulosDe(clienteIds: string[]): Promise<TituloExistente[]> {
  const achados: TituloExistente[] = [];
  for (const lote of emLotes(clienteIds, LOTE_IDS_EM_FILTRO)) {
    const pagina = await lerPaginado<TituloExistente & { id: string }>((sinal, apos, limite) => {
      const base = supabase
        .from('titulos')
        .select('id, cliente_id, valor, data_vencimento, status, numero_nota', { count: 'exact' })
        .in('cliente_id', lote);
      return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(sinal);
    }, 'consulta de títulos já existentes');
    achados.push(...pagina);
  }
  return achados;
}

/** Dá o número da nota a títulos que não o tinham, tudo ou nada (migration-08). */
async function completarNotas(notas: NotaACompletar[]) {
  return gravar<number>(
    (sinal) =>
      supabase
        .rpc('completar_notas', { p_notas: notas.map(({ id, numero_nota }) => ({ id, numero_nota })) })
        .abortSignal(sinal),
    `número da nota em ${notas.length} título(s)`,
  );
}

/**
 * As operações de banco que a gravação em lote precisa. A máquina de estados
 * que decide o que fazer com um conflito vive em `lib/importacao.ts`, testada
 * com dublês — ela já produziu dois defeitos que só apareceram na reprodução
 * manual, e agora está alcançável por teste.
 */
function portasDoLote(importacaoId: string): Portas {
  return {
    inserir: (lote) => inserirLote(importacaoId, lote),
    lerExistentes: titulosDe,
  };
}

/**
 * Fecha o lote no estado em que a confirmação terminou. As linhas do lote
 * ficam nos dois casos: interrompido, para que confirmar de novo retome;
 * confirmado, porque são a prova do que o arquivo dizia (trilha de auditoria,
 * migration-05). Até 2026-12-15 elas eram apagadas aqui.
 *
 * Falhar aqui não muda o que foi gravado e não pode virar erro de importação:
 * só fica registrado no log. O pior caso é um lote preso em 'confirmando', que
 * recusa nova confirmação com uma mensagem que manda reimportar — e
 * reimportar é idempotente.
 */
async function encerrarLote(importacaoId: string, status: 'confirmada' | 'interrompida') {
  const r = await gravar(
    (sinal) =>
      supabase
        .from('importacoes')
        .update(
          status === 'confirmada'
            ? { status, confirmada_em: new Date().toISOString() }
            : { status },
        )
        .eq('id', importacaoId)
        .abortSignal(sinal),
    `lote ${status}`,
  );
  if (!r.ok) {
    console.error(`[confirmar] não foi possível marcar o lote ${importacaoId} como ${status}:`, r.detalhe);
    return;
  }
}

function respostaDeFalhaDoBanco(r: { indisponivel: boolean; codigo: string }, oQue: string) {
  if (faltaMigrationDoLote(r.codigo)) {
    return NextResponse.json({ error: MENSAGEM_FALTA_MIGRATION }, { status: 500 });
  }
  return NextResponse.json(
    {
      error: r.indisponivel
        ? `Não foi possível ${oQue}: o banco de dados não respondeu. Nada foi gravado; tente de novo.`
        : `O banco de dados recusou ${oQue}. Nada foi gravado.`,
    },
    { status: r.indisponivel ? 503 : 500 },
  );
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const importacaoId = idDoLote(body);

  if (!importacaoId) {
    // Uma aba aberta antes desta mudança ainda manda `{ linhas: [...] }`.
    const abaAntiga = Array.isArray(body?.linhas);
    return NextResponse.json(
      {
        error: abaAntiga
          ? 'Esta página está desatualizada. Recarregue e analise o arquivo de novo — nada foi gravado.'
          : 'Nenhuma importação indicada para confirmar.',
      },
      { status: 400 },
    );
  }

  const autorizadas = linhasAutorizadas(body);
  if (!autorizadas) {
    return NextResponse.json(
      { error: 'A lista de cobranças novas veio em formato inválido. Nada foi gravado; analise o arquivo de novo.' },
      { status: 400 },
    );
  }

  // ---- Passo 0: reservar o lote (atômico no Postgres) ----
  const reserva = await gravar<{ id: string }[]>(
    (sinal) =>
      supabase
        .from('importacoes')
        .update({ status: 'confirmando' })
        .eq('id', importacaoId)
        .in('status', STATUS_CONFIRMAVEIS)
        .select('id')
        .abortSignal(sinal),
    'reserva do lote para confirmação',
  );
  if (!reserva.ok) return respostaDeFalhaDoBanco(reserva, 'iniciar a confirmação');

  if ((reserva.data ?? []).length === 0) {
    // Ninguém foi reservado: o estado atual do lote diz por quê.
    let status: StatusDoLote | null;
    try {
      const atual = await ler<{ status: StatusDoLote }[]>(
        (sinal) => supabase.from('importacoes').select('status').eq('id', importacaoId).abortSignal(sinal),
        'estado do lote',
      );
      status = atual.data[0]?.status ?? null;
    } catch {
      return NextResponse.json(
        { error: 'Não foi possível verificar esta importação: o banco de dados não respondeu. Tente de novo.' },
        { status: 503 },
      );
    }
    const motivo = motivoLoteIndisponivel(status);
    return NextResponse.json({ error: motivo.mensagem }, { status: motivo.http });
  }

  // ---- Passo 0b: ler as linhas do lote ----
  let encenadas: LinhaEncenada[];
  try {
    encenadas = await lerPaginado<LinhaEncenada>((sinal, apos, limite) => {
      const base = supabase
        .from('importacao_linhas')
        .select('id, linha, nome, telefone, valor, data_vencimento, numero_nota', { count: 'exact' })
        .eq('importacao_id', importacaoId);
      return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(sinal);
    }, 'linhas do lote');
  } catch (e) {
    await encerrarLote(importacaoId, 'interrompida');
    if (e instanceof SupabaseIndisponivelError && faltaMigrationDaNota(e.detalhe)) {
      return NextResponse.json({ error: MENSAGEM_FALTA_MIGRATION_DA_NOTA }, { status: 500 });
    }
    return NextResponse.json(
      {
        error:
          'Não foi possível ler as linhas desta importação: o banco de dados não respondeu. ' +
          'Nada foi gravado; confirme de novo em instantes.',
      },
      { status: 503 },
    );
  }

  // Paginação é por id (aleatório); o relatório e a gravação seguem a ordem do arquivo.
  encenadas.sort((a, b) => a.linha - b.linha);

  const linhas: LinhaImportacao[] = [];
  const rejeicoes: string[] = [];
  for (const raw of encenadas.map(paraLinhaRecebida)) {
    const validada = validarLinhaRecebida(raw);
    if (validada.ok) {
      linhas.push(validada.linha);
    } else {
      // A prévia só encena linha que passou nesta mesma validação, então
      // chegar aqui indica dado alterado no banco entre as duas pontas.
      rejeicoes.push(`Linha ${raw.linha}: ${validada.motivo}`);
    }
  }

  if (linhas.length === 0) {
    await encerrarLote(importacaoId, 'interrompida');
    return NextResponse.json(
      {
        error:
          'Esta importação não tem nenhuma linha que possa ser gravada. Analise o arquivo de novo.' +
          (rejeicoes.length > 0 ? '\n\n' + rejeicoes.join('\n') : ''),
      },
      { status: 400 },
    );
  }

  const errors: string[] = [...rejeicoes];

  // ---- Passo 1: garantir os clientes (um upsert por lote, não por linha) ----
  const clientes = clientesParaUpsert(linhas);
  const clienteIdPorTelefone = new Map<string, string>();

  for (const lote of emLotes(clientes, LOTE_UPSERT_CLIENTES)) {
    const r = await gravar<{ id: string; telefone: string }[]>(
      (sinal) =>
        supabase
          .from('clientes')
          .upsert(lote, { onConflict: 'telefone' })
          .select('id, telefone')
          .abortSignal(sinal),
      `upsert de ${lote.length} cliente(s)`,
    );

    if (!r.ok) {
      // Sem os clientes não há como associar título nenhum deste lote. Parar
      // aqui é melhor do que seguir gravando pela metade: nada foi escrito
      // ainda em `titulos`, então o banco continua consistente.
      errors.push(`Erro ao salvar clientes — ${r.mensagem}`);
      await encerrarLote(importacaoId, 'interrompida');
      return responder({
        resultado: r.indisponivel ? 'indisponivel' : 'parcial',
        count: 0,
        duplicatas: 0,
        jaPagas: 0,
        notasCompletadas: 0,
        naoGravadas: linhas.length,
        errors,
      });
    }

    for (const c of r.data ?? []) clienteIdPorTelefone.set(c.telefone, c.id);
  }

  // ---- Passo 2: títulos que esses clientes já têm, em qualquer status ----
  // Uma leitura por lote de ids, paginada. Se esta consulta falhar não dá para
  // decidir duplicata com segurança, e inserir "no escuro" criaria títulos
  // repetidos — dado financeiro duplicado. Por isso ela aborta a importação.
  const ids = [...clienteIdPorTelefone.values()];
  let plano: PlanoDeImportacao;
  let notasCompletadas: number;

  // ---- Passo 3: decidir em memória (inclui duplicata dentro do arquivo) ----
  // Anota o número da nota nos títulos antigos e decide com o banco de depois disso.
  try {
    const r = await planejarComNotas({
      lerExistentes: () => titulosDe(ids),
      planejar: (existentes) => planejarImportacao(linhas, clienteIdPorTelefone, existentes, autorizadas),
      completar: completarNotas,
    });
    plano = r.plano;
    notasCompletadas = r.notasCompletadas;
    if (r.semAnotar > 0) {
      errors.push(
        `Não foi possível anotar o número da nota em ${r.semAnotar} título(s) que já existiam. ` +
          'Eles continuam na fila; importar o mesmo arquivo de novo tenta outra vez.',
      );
    }
  } catch {
    errors.push(
      'Não foi possível verificar quais títulos já existem. A importação foi interrompida ' +
      'para não criar cobranças duplicadas.',
    );
    await encerrarLote(importacaoId, 'interrompida');
    return responder({
      resultado: 'indisponivel',
      count: 0,
      duplicatas: 0,
      jaPagas: 0,
      notasCompletadas: 0,
      naoGravadas: linhas.length,
      errors,
    });
  }

  for (const l of plano.semCliente) {
    errors.push(`Linha ${l.linha}: cliente não pôde ser identificado após a gravação.`);
  }

  // ---- Passo 4: inserir os títulos em lote ----
  let count = 0;
  let duplicatasDeCorrida = 0;
  let indisponivel = false;

  const portas = portasDoLote(importacaoId);
  let interrompida = false;
  for (const lote of emLotes(plano.aInserir, LOTE_INSERT_TITULOS)) {
    const r = await gravarLoteDeTitulos(lote, portas);
    count += r.gravados;
    duplicatasDeCorrida += r.duplicatasDeCorrida;

    if (r.falha) {
      // Para na primeira falha, seja de rede ou do banco. Rede: os próximos
      // lotes falhariam igual, só que mais devagar — era isso que fazia a
      // importação levar 78s e culpar as linhas do CSV. Banco: todas as linhas
      // já passaram por `validarLinhaRecebida`, então uma recusa aqui indica
      // algo sistêmico, e insistir tende a repetir o mesmo erro.
      errors.push(
        `Linhas ${lote[0].linha}–${lote[lote.length - 1].linha}: ` +
        `${lote.length - r.gravados} título(s) não gravados — ${r.falha.mensagem} ` +
        `A importação foi interrompida aqui.`,
      );
      indisponivel = r.falha.indisponivel;
      interrompida = true;
      break;
    }
  }

  // Duplicata detectada na leitura + duplicata que só apareceu na gravação
  // (outra importação chegou primeiro). As duas são a mesma coisa para quem
  // olha o relatório: uma cobrança que já existia e não foi criada de novo.
  const duplicatas = plano.duplicatas + duplicatasDeCorrida;

  // Linhas sem cliente também não foram gravadas — contá-las aqui evita que o
  // relatório feche uma conta que não fecha na realidade.
  const naoGravadas = plano.aInserir.length - count - duplicatasDeCorrida + plano.semCliente.length;

  // Linha sem cliente ou lote de títulos que parou no meio: o lote fica
  // 'interrompida', e confirmar de novo retoma — o que já entrou vira duplicata.
  await encerrarLote(importacaoId, interrompida || plano.semCliente.length > 0 ? 'interrompida' : 'confirmada');

  return responder({
    resultado: indisponivel ? 'indisponivel' : errors.length > 0 ? 'parcial' : 'completo',
    count,
    duplicatas,
    jaPagas: plano.jaPagas.length,
    notasCompletadas,
    naoGravadas,
    errors,
  });
}
