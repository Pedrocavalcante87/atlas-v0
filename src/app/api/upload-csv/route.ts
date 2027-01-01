import { NextRequest, NextResponse } from 'next/server';
import { excessoDeLinhas, excessoDeTamanho } from '@/lib/limites-da-importacao';
import { supabase } from '@/lib/supabase';
import { calcularDiasAtraso, categorizarTitulo } from '@/lib/prioridade';
import {
  descreverLeitura,
  planejarImportacao,
  emLotes,
  type LinhaImportacao,
  type TituloExistente,
} from '@/lib/csv-import';
import { gravar, ler, lerPaginado, SupabaseIndisponivelError } from '@/lib/supabase-io';
import {
  assinaturaDoCabecalho,
  validarMapeamento,
  amostrasPorColuna,
  fusoesPorTelefone,
  type Mapeamento,
} from '@/lib/mapeamento';
import { abrirCsv, decodificar, rotuloDoSeparador } from '@/lib/arquivo-csv';
import { interpretar, lerRespostas, VERSAO_DA_LEITURA, type CelulasOriginais, type Respostas } from '@/lib/leitura-planilha';
import {
  limiteDaPrevia,
  faltaMigrationDoLote,
  MENSAGEM_FALTA_MIGRATION,
  faltaMigrationDaNota,
  MENSAGEM_FALTA_MIGRATION_DA_NOTA,
} from '@/lib/lote-importacao';
import { faltaMigrationDaTrilha, MENSAGEM_FALTA_MIGRATION_DA_TRILHA } from '@/lib/fotografia';

/** Valores num filtro `.in(...)` viajam na query string — lotes pequenos evitam URL longa demais. */
const LOTE_IDS_EM_FILTRO = 100;

// ---------------------------------------------------------------------------
// Esta rota é a PRÉVIA — faz o parsing, a validação e checa duplicatas, e NÃO
// grava nada em `clientes` nem em `titulos`. O que ela grava é o LOTE
// (`importacoes` + `importacao_linhas`, supabase/migration-03): as linhas que
// leu, para a confirmação ler do banco pelo id em vez de receber de volta do
// navegador. A gravação de fato acontece em /api/upload-csv/confirmar, depois
// que a pessoa revisa o relatório — planilha errada (data trocada, coluna
// mapeada errado) não chega à fila sem ninguém ver.
//
// Reconhecimento de coluna, normalização de valor/data/telefone e o corte de
// urgência vivem em lib/csv-import.ts e lib/prioridade.ts — reaproveitados
// aqui e em confirmar/route.ts, em vez de reimplementados (ver ARCHITECTURE.md
// §6, duplicações agora resolvidas).
// ---------------------------------------------------------------------------


/** Linhas por insert em `importacao_linhas` — mesmo tamanho de lote da gravação de títulos. */
const LOTE_LINHAS_ENCENADAS = 500;

/** Quantas linhas lidas a prévia devolve para a tela mostrar como amostra. */
const LINHAS_NA_AMOSTRA = 8;
/** Quantos dos maiores valores a prévia destaca, quando nem tudo cabe na amostra. */
const MAIORES_VALORES = 5;

// ---------------------------------------------------------------------------
// Route handler — PRÉVIA (leitura apenas, nada é gravado aqui)
// ---------------------------------------------------------------------------
/**
 * Grava o que a prévia leu como um lote em `previa`. Devolve o id do lote, ou a
 * mensagem para a pessoa se não conseguiu.
 *
 * Sem lote não há o que confirmar, então falhar aqui falha a prévia inteira:
 * mostrar "N títulos prontos" com um botão que não tem o que gravar seria
 * sucesso aparente.
 */
async function gravarLote(
  arquivoNome: string,
  totalLinhas: number,
  linhas: LinhaImportacao[],
  leitura: unknown,
  /** As células mapeadas como vieram no arquivo, por linha (migration-05). */
  originais: Map<number, CelulasOriginais>,
): Promise<{ ok: true; id: string } | { ok: false; status: number; mensagem: string }> {
  const falhou = (r: { indisponivel: boolean; codigo: string }) =>
    faltaMigrationDoLote(r.codigo)
      ? { ok: false as const, status: 500, mensagem: MENSAGEM_FALTA_MIGRATION }
      : {
          ok: false as const,
          status: r.indisponivel ? 503 : 500,
          mensagem: r.indisponivel
            ? 'Não foi possível guardar a prévia: o banco de dados não respondeu. Nada foi gravado; tente de novo.'
            : 'O banco de dados recusou guardar a prévia. Nada foi gravado na fila.',
        };

  // Prévias abandonadas há mais do prazo saem agora (as linhas vão junto, por
  // cascata). É limpeza de dado pessoal, não de dinheiro: se falhar, a prévia
  // segue — o próximo envio tenta de novo, e nada fica mentindo para ninguém.
  //
  // Só 'previa'. Um lote 'interrompida' pode ter títulos gravados apontando
  // para ele; apagá-lo zeraria a origem desses títulos (`on delete set null`)
  // e o desfazer deixaria de alcançá-los.
  const limpeza = await gravar(
    (sinal) =>
      supabase
        .from('importacoes')
        .delete()
        .eq('status', 'previa')
        .lt('criado_em', limiteDaPrevia(new Date()))
        .abortSignal(sinal),
    'limpeza de prévias vencidas',
  );
  if (!limpeza.ok) {
    if (faltaMigrationDoLote(limpeza.codigo)) return falhou(limpeza);
    console.error('[upload-csv] limpeza de prévias vencidas falhou:', limpeza.detalhe);
  }

  const lote = await gravar<{ id: string }[]>(
    (sinal) =>
      supabase
        .from('importacoes')
        .insert({
          arquivo_nome: arquivoNome.slice(0, 255),
          total_linhas: totalLinhas,
          linhas_validas: linhas.length,
          leitura,
        })
        .select('id')
        .abortSignal(sinal),
    'registro do lote de importação',
  );
  if (!lote.ok) return falhou(lote);
  const id = lote.data?.[0]?.id;
  if (!id) return { ok: false, status: 500, mensagem: 'O banco não devolveu o id do lote. Nada foi gravado na fila.' };

  for (const parte of emLotes(linhas, LOTE_LINHAS_ENCENADAS)) {
    const r = await gravar(
      (sinal) =>
        supabase
          .from('importacao_linhas')
          .insert(
            parte.map((l) => ({
              importacao_id: id,
              linha: l.linha,
              nome: l.nome,
              telefone: l.telefone,
              valor: l.valor,
              data_vencimento: l.dataVencimento,
              numero_nota: l.numeroNota ?? null,
              original: originais.get(l.linha) ?? null,
            })),
          )
          .abortSignal(sinal),
      `${parte.length} linha(s) do lote`,
    );
    if (!r.ok) {
      // Lote pela metade não pode ser confirmado como se estivesse inteiro.
      // Apaga o registro (as linhas já gravadas vão junto); se nem isso der,
      // ele fica em 'previa' e sai pela limpeza do prazo — mas o id nunca
      // chega à tela, então ninguém confirma um lote incompleto.
      await gravar(
        (sinal) => supabase.from('importacoes').delete().eq('id', id).abortSignal(sinal),
        'descarte de lote incompleto',
      );
      if (faltaMigrationDaNota(r.detalhe)) {
        return { ok: false, status: 500, mensagem: MENSAGEM_FALTA_MIGRATION_DA_NOTA };
      }
      // Coluna `original` ausente: falta a migration-05, não a 03.
      if (faltaMigrationDaTrilha(r.codigo)) {
        return { ok: false, status: 500, mensagem: MENSAGEM_FALTA_MIGRATION_DA_TRILHA };
      }
      return falhou(r);
    }
  }

  return { ok: true, id };
}

/**
 * O mapeamento confirmado da última vez que um arquivo com este cabeçalho foi
 * importado, se houver e se ainda servir para estas colunas. Vem do próprio
 * registro dos lotes (`importacoes.leitura`), não de uma tabela à parte: o que
 * vale lembrar é exatamente o que alguém já confirmou e gravou.
 *
 * Não conseguir ler a memória não impede a prévia: sem ela, valem os aliases,
 * e se eles não bastarem a tela pede o mapeamento — sempre com uma pessoa
 * olhando antes de gravar. Esquecer é seguro; inventar não seria.
 */
async function mapeamentoLembrado(
  assinatura: string,
  headers: string[],
): Promise<{ mapeamento: Mapeamento; versao: number; situacoes: Respostas['situacoes'] } | null> {
  try {
    const r = await ler<{ leitura: { colunas?: unknown; versao?: unknown; respostas?: unknown } }[]>(
      (sinal) =>
        supabase
          .from('importacoes')
          .select('leitura')
          .eq('status', 'confirmada')
          .eq('leitura->>assinatura', assinatura)
          .order('confirmada_em', { ascending: false })
          .limit(1)
          .abortSignal(sinal),
      'mapeamento lembrado',
    );
    const leitura = r.data[0]?.leitura;
    if (!leitura?.colunas) return null;
    const v = validarMapeamento(leitura.colunas, headers);
    if (!v.ok) return null;
    return {
      mapeamento: v.mapeamento,
      versao: typeof leitura.versao === 'number' ? leitura.versao : 1,
      situacoes: lerRespostas(leitura.respostas).situacoes,
    };
  } catch (e) {
    console.error('[upload-csv] memória de mapeamento indisponível:', e instanceof Error ? e.message : e);
    return null;
  }
}

function jsonOuNulo(texto: FormDataEntryValue | null): unknown {
  if (typeof texto !== 'string' || !texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const file = formData.get('file') as File | null;
  if (!file) {
    return NextResponse.json({ error: 'Arquivo não encontrado.' }, { status: 400 });
  }
  const grandeDemais = excessoDeTamanho(file.size);
  if (grandeDemais) return NextResponse.json({ error: grandeDemais }, { status: 400 });

  // ---- Passo 0: abrir o arquivo (lib/arquivo-csv.ts) ----
  // Codificação, separador, aspas, cabeçalho e o número físico de cada linha.
  // O que não dá para ler sem perder título vira 400 dizendo como consertar.
  const texto = decodificar(new Uint8Array(await file.arrayBuffer()));
  if (!texto.ok) return NextResponse.json({ error: texto.motivo }, { status: 400 });
  const abertura = abrirCsv(texto.texto);
  if (!abertura.ok) return NextResponse.json({ error: abertura.motivo }, { status: 400 });
  const arquivo = abertura.arquivo;
  const { headers } = arquivo;
  const totalLinhas = arquivo.linhas.length;

  const excesso = excessoDeLinhas(totalLinhas);
  if (excesso) return NextResponse.json({ error: excesso }, { status: 400 });

  const assinatura = assinaturaDoCabecalho(headers);

  // ---- Passo 1: interpretar (lib/leitura-planilha.ts) ----
  // Escolhido na tela > lembrado > nomes reconhecidos. Quando o arquivo admite
  // duas leituras, o resultado é uma pergunta, e a tela reenvia com a resposta.
  let informado: Mapeamento | null = null;
  const mapeamentoEnviado = formData.get('mapeamento');
  if (typeof mapeamentoEnviado === 'string' && mapeamentoEnviado) {
    const v = validarMapeamento(jsonOuNulo(mapeamentoEnviado), headers);
    if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 400 });
    informado = v.mapeamento;
  }
  const respostasEnviadas = lerRespostas(jsonOuNulo(formData.get('respostas')));
  // Planilha sem cabeçalho tem nomes de coluna inventados ("Coluna 1"): a
  // memória de uma serviria a qualquer outra.
  const lembrado = arquivo.semCabecalho ? null : await mapeamentoLembrado(assinatura, headers);
  const respostas: Respostas = {
    ...respostasEnviadas,
    situacoes: { ...lembrado?.situacoes, ...respostasEnviadas.situacoes },
  };

  const lida = interpretar(arquivo, { informado, lembrado, respostas });

  const colunasDoArquivo = headers;
  const amostras = amostrasPorColuna(arquivo.linhas.map((l) => l.celulas), headers);
  const separadorDetectado = rotuloDoSeparador(arquivo.separador);

  if (lida.tipo === 'colunas') {
    return NextResponse.json({
      precisaMapeamento: true,
      totalLinhas,
      separadorDetectado,
      colunasDoArquivo,
      amostras,
      sugestao: lida.sugestao,
      faltando: lida.faltando,
      disputas: lida.disputas,
      semCabecalho: arquivo.semCabecalho,
    });
  }
  if (lida.tipo === 'perguntas') {
    return NextResponse.json({
      precisaResposta: true,
      // Só reenviado se foi escolhido na tela: senão, um mapeamento automático
      // voltaria carimbado como escolha da pessoa.
      mapeamento: informado,
      situacoes: lida.situacoes,
      dataAmbigua: lida.dataAmbigua,
    });
  }

  const { mapeamento: mapping, linhas: linhasValidas, ignoradas: linhasIgnoradas, perfilValor, perfilData } = lida;
  const importErrors = linhasIgnoradas.map((l) => `Linha ${l.linha}: ${l.motivo}`);

  // ---- Passo 2: checar duplicatas contra o banco (somente leitura) ----
  //
  // As duas consultas abaixo eram feitas ignorando o `error` (só `{ data }` era
  // desestruturado). Quando falhavam, `data` vinha null, nenhuma duplicata era
  // detectada e a prévia prometia importar títulos que já existiam — a falha
  // aparecia como "tudo certo". Agora qualquer falha interrompe a prévia com
  // 503: melhor não prometer nada do que prometer errado.
  //
  // Os filtros `.in(...)` também são divididos em lotes: os valores viajam na
  // query string e um arquivo grande (o teto é 20.000 linhas) montaria uma URL
  // de centenas de KB, que o PostgREST rejeitaria.
  const telefonesUnicos = [...new Set(linhasValidas.map((l) => l.telefone))];
  const clienteIdPorTelefone = new Map<string, string>();
  const nomeCadastradoPorTelefone = new Map<string, string>();
  const titulosExistentes: TituloExistente[] = [];

  try {
    for (const lote of emLotes(telefonesUnicos, LOTE_IDS_EM_FILTRO)) {
      const encontrados = await lerPaginado<{ id: string; telefone: string; nome: string }>((s, apos, limite) => {
        const base = supabase.from('clientes').select('id, telefone, nome', { count: 'exact' }).in('telefone', lote);
        return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(s);
      }, 'clientes já cadastrados');
      for (const c of encontrados) {
        clienteIdPorTelefone.set(c.telefone, c.id);
        nomeCadastradoPorTelefone.set(c.telefone, c.nome);
      }
    }

    for (const lote of emLotes([...clienteIdPorTelefone.values()], LOTE_IDS_EM_FILTRO)) {
      const encontrados = await lerPaginado<TituloExistente & { id: string }>((s, apos, limite) => {
        const base = supabase
          .from('titulos')
          .select('id, cliente_id, valor, data_vencimento, status, numero_nota', { count: 'exact' })
          .in('cliente_id', lote);
        return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(s);
      }, 'títulos já existentes');
      titulosExistentes.push(...encontrados);
    }
  } catch (e) {
    if (e instanceof SupabaseIndisponivelError && faltaMigrationDaNota(e.detalhe)) {
      return NextResponse.json({ error: MENSAGEM_FALTA_MIGRATION_DA_NOTA }, { status: 500 });
    }
    if (e instanceof SupabaseIndisponivelError) {
      return NextResponse.json(
        {
          error:
            `Não foi possível verificar quais títulos já existem — ${e.message} ` +
            `Nada foi lido nem gravado; tente de novo em instantes.`,
        },
        { status: 503 },
      );
    }
    throw e;
  }

  // A MESMA função que a confirmação usa para decidir o que gravar
  // (lib/csv-import.ts::planejarImportacao) — paridade por construção, do mesmo
  // jeito que `validarLinhaRecebida` já garantia para a validação de linha.
  // Antes a prévia tinha a sua própria varredura, que não enxergava duplicata
  // DENTRO do arquivo: um CSV com a mesma linha duas vezes anunciava "2 títulos
  // prontos" e a gravação importava 1. Agora os dois lados contam igual.
  //
  // Cliente que ainda não existe recebe uma chave sintética: ele não tem título
  // nenhum no banco, então só pode colidir com outra linha do próprio arquivo —
  // que é exatamente a duplicata interna que queremos detectar.
  const chavesParaPlano = new Map(clienteIdPorTelefone);
  for (const t of telefonesUnicos) {
    if (!chavesParaPlano.has(t)) chavesParaPlano.set(t, `novo:${t}`);
  }

  const plano = planejarImportacao(linhasValidas, chavesParaPlano, titulosExistentes);
  const duplicatas = plano.duplicatas;
  const linhasDoPlano = new Set(plano.aInserir.map((t) => t.linha));
  const linhasParaImportar = linhasValidas.filter((l) => linhasDoPlano.has(l.linha));
  // As iguais a um título pago também vão para o lote, senão a pessoa não teria
  // como autorizá-las na confirmação. Ficam fora de todo total da prévia.
  // As que só completam o número da nota também: sem elas, a confirmação veria a
  // segunda nota sozinha e a tomaria pelo título antigo, sem gravá-la.
  const outrasDoLote = new Set([...plano.jaPagas, ...plano.aCompletar].map((l) => l.linha));
  const linhasDoLote = linhasValidas.filter((l) => linhasDoPlano.has(l.linha) || outrasDoLote.has(l.linha));

  // ---- Breakdown financeiro pra exibir na prévia ----
  // Mesmo corte de urgência usado na lista do dia (lib/prioridade.ts) — antes
  // esse loop reimplementava a conta de "dias de atraso" por conta própria e
  // podia divergir do resto do sistema (ver ARCHITECTURE.md §6).
  const breakdown = {
    vencidos: { count: 0, valor: 0 },
    preventivos: { count: 0, valor: 0 },
    futuros: { count: 0, valor: 0 },
  };

  for (const l of linhasParaImportar) {
    const diasAtraso = calcularDiasAtraso(l.dataVencimento);
    const categoria = categorizarTitulo(diasAtraso);
    if (categoria === 'atraso_longo' || categoria === 'atraso_leve') {
      breakdown.vencidos.count++;
      breakdown.vencidos.valor += l.valor;
    } else if (categoria === 'preventivo') {
      breakdown.preventivos.count++;
      breakdown.preventivos.valor += l.valor;
    } else {
      breakdown.futuros.count++;
      breakdown.futuros.valor += l.valor;
    }
  }

  const colunasDetectadas: Record<string, string> = {};
  for (const [canonical, original] of Object.entries(mapping)) {
    if (!original) continue;
    colunasDetectadas[canonical] =
      original === canonical ? original : `"${original}" → ${canonical}`;
  }

  // PLANEJAMENTO.md §12.4: o telefone continua sendo a chave do cliente, mas
  // juntar nomes diferentes num cliente só deixa de ser silencioso.
  const fusoes = fusoesPorTelefone(linhasDoLote, nomeCadastradoPorTelefone);

  const totalValor = breakdown.vencidos.valor + breakdown.preventivos.valor + breakdown.futuros.valor;
  const leituraDetectada = descreverLeitura(perfilValor, perfilData);

  // ---- Passo 3: guardar o lote (só se há o que confirmar) ----
  // A "versão do mapeamento" do PLANEJAMENTO.md §9/#6: o que foi reconhecido e
  // como cada coluna foi lida, gravado junto das linhas que essa leitura gerou.
  let importacaoId: string | null = null;
  if (linhasDoLote.length > 0) {
    // Trilha de auditoria (migration-05): a célula que provou cada leitura e,
    // por linha, as quatro células mapeadas como vieram. Só as mapeadas: o
    // resto da planilha (CPF, endereço…) não é necessário para provar nada.
    const lote = await gravarLote(file.name, totalLinhas, linhasDoLote, {
      colunas: mapping,
      assinatura,
      versao: VERSAO_DA_LEITURA,
      origem: lida.origem,
      respostas: { situacoes: respostas.situacoes },
      separador: arquivo.separador,
      valor: perfilValor,
      data: perfilData,
      provas: lida.provas,
    }, lida.originais);
    if (!lote.ok) return NextResponse.json({ error: lote.mensagem }, { status: lote.status });
    importacaoId = lote.id;
  }

  return NextResponse.json({
    success: true,
    totalLinhas,
    count: linhasParaImportar.length,
    duplicatas,
    jaPagas: plano.jaPagas,
    notasACompletar: plano.aCompletar.length,
    comOutraNota: plano.comOutraNota,
    errors: importErrors,
    linhasIgnoradas,
    fora: lida.fora,
    telefonesEscolhidos: lida.telefonesEscolhidos,
    acentosPerdidos: arquivo.acentosPerdidos,
    colunasDetectadas,
    separadorDetectado,
    leituraDetectada,
    origemMapeamento: lida.origem,
    mapeamento: mapping,
    // Para a tela poder abrir "Alterar colunas" sem analisar o arquivo de novo.
    colunasDoArquivo,
    amostras,
    fusoes,
    breakdown,
    totalValor,
    // A confirmação manda só este id; as linhas ficam no banco, no lote.
    importacaoId,
    amostra: linhasParaImportar.slice(0, LINHAS_NA_AMOSTRA),
    // Erro de leitura costuma aparecer como valor grande demais, e quase nunca
    // está nas primeiras linhas.
    maioresValores: [...linhasParaImportar].sort((a, b) => b.valor - a.valor).slice(0, MAIORES_VALORES),
    message:
      `${linhasParaImportar.length} título(s) prontos pra importar` +
      (duplicatas > 0 ? ` · ${duplicatas} duplicata(s) ignorada(s)` : '') +
      (plano.jaPagas.length > 0 ? ` · ${plano.jaPagas.length} já paga(s), à espera da sua decisão` : '') +
      (importErrors.length > 0 ? ` · ${importErrors.length} aviso(s)` : ''),
  });
}
