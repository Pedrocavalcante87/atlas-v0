import { NextRequest, NextResponse } from 'next/server';
import Papa from 'papaparse';
import { supabase } from '@/lib/supabase';
import { calcularDiasAtraso, categorizarTitulo } from '@/lib/prioridade';
import {
  detectarMapeamentoColunas,
  normalizarValor,
  motivoValorRecusado,
  normalizarData,
  motivoDataRecusada,
  perfilarColunaValor,
  perfilarColunaData,
  provaDoPerfilDeValor,
  provaDoPerfilDeData,
  descreverLeitura,
  validarTelefone,
  dataEmFaixaRazoavel,
  validarLinhaRecebida,
  planejarImportacao,
  emLotes,
  type TituloExistente,
} from '@/lib/csv-import';
import { gravar, ler, lerPaginado, SupabaseIndisponivelError } from '@/lib/supabase-io';
import {
  assinaturaDoCabecalho,
  validarMapeamento,
  mapeamentoCompleto,
  amostrasPorColuna,
  fusoesPorTelefone,
  CAMPOS,
  type Campo,
  type Mapeamento,
  type OrigemDoMapeamento,
} from '@/lib/mapeamento';
import {
  limiteDaPrevia,
  faltaMigrationDoLote,
  MENSAGEM_FALTA_MIGRATION,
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

const MAX_LINHAS = 20_000; // teto de sanidade para um upload de planilha de PME

/** Linhas por insert em `importacao_linhas` — mesmo tamanho de lote da gravação de títulos. */
const LOTE_LINHAS_ENCENADAS = 500;

/** Quantas linhas lidas a prévia devolve para a tela mostrar como amostra. */
const LINHAS_NA_AMOSTRA = 8;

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
  linhas: { linha: number; nome: string; telefone: string; valor: number; dataVencimento: string }[],
  leitura: unknown,
  /** As células mapeadas como vieram no arquivo, por linha (migration-05). */
  originais: Map<number, Record<Campo, string>>,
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
async function mapeamentoLembrado(assinatura: string, headers: string[]): Promise<Mapeamento | null> {
  try {
    const r = await ler<{ leitura: { colunas?: unknown } }[]>(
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
    const salvo = r.data[0]?.leitura?.colunas;
    if (!salvo) return null;
    const v = validarMapeamento(salvo, headers);
    return v.ok ? v.mapeamento : null;
  } catch (e) {
    console.error('[upload-csv] memória de mapeamento indisponível:', e instanceof Error ? e.message : e);
    return null;
  }
}

function rotuloDoSeparador(delimiter: string): string {
  return delimiter === ';' ? 'ponto e vírgula (;)'
    : delimiter === '\t' ? 'tab'
    : delimiter === '|' ? 'pipe (|)'
    : 'vírgula (,)';
}

export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const file = formData.get('file') as File | null;
  if (!file) {
    return NextResponse.json({ error: 'Arquivo não encontrado.' }, { status: 400 });
  }

  const text = await file.text();

  const { data: rows, errors: parseErrors, meta } = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    delimiter: '',
    transformHeader: (h) => h.trim(),
  });

  if (parseErrors.length > 0 && rows.length === 0) {
    return NextResponse.json(
      { error: `Erro ao interpretar o arquivo: ${parseErrors[0].message}` },
      { status: 400 },
    );
  }

  if (rows.length === 0) {
    return NextResponse.json({ error: 'O arquivo CSV está vazio.' }, { status: 400 });
  }

  if (rows.length > MAX_LINHAS) {
    return NextResponse.json(
      { error: `Arquivo com ${rows.length} linhas excede o limite de ${MAX_LINHAS} por importação. Divida em arquivos menores.` },
      { status: 400 },
    );
  }

  const headers = Object.keys(rows[0]);
  const assinatura = assinaturaDoCabecalho(headers);

  // ---- Qual coluna é qual: escolhido na tela > lembrado > aliases ----
  // Ver lib/mapeamento.ts. Cabeçalho que ninguém reconhece não é mais 400:
  // a prévia devolve as colunas com amostras e a tela pede a escolha.
  let mapping: Mapeamento | null = null;
  let origemMapeamento: OrigemDoMapeamento = 'automatico';

  const informado = formData.get('mapeamento');
  if (typeof informado === 'string' && informado) {
    let entrada: unknown;
    try {
      entrada = JSON.parse(informado);
    } catch {
      entrada = null;
    }
    const v = validarMapeamento(entrada, headers);
    if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 400 });
    mapping = v.mapeamento;
    origemMapeamento = 'informado';
  } else {
    mapping = await mapeamentoLembrado(assinatura, headers);
    if (mapping) origemMapeamento = 'lembrado';
  }

  const sugestao = detectarMapeamentoColunas(headers).mapping;
  if (!mapping) mapping = mapeamentoCompleto(sugestao);

  const colunasDoArquivo = headers;
  const amostras = amostrasPorColuna(rows, headers);

  if (!mapping) {
    return NextResponse.json({
      precisaMapeamento: true,
      totalLinhas: rows.length,
      separadorDetectado: rotuloDoSeparador(meta.delimiter),
      colunasDoArquivo,
      amostras,
      sugestao,
      faltando: CAMPOS.filter((c) => !sugestao[c]),
    });
  }

  // ---- Passo 0: decidir o formato de valor e de data pela COLUNA ----
  // Uma célula como "1.500" ou "03/04/2026" não decide sozinha; a coluna
  // inteira às vezes decide (ver lib/csv-import.ts, "Formato decidido por
  // COLUNA"). A decisão é tomada uma vez, aqui, e aplicada a toda linha — e vai
  // na resposta para a pessoa ver antes de confirmar.
  const celulasValor = rows.map((r) => r[mapping.valor] ?? '');
  const celulasData = rows.map((r) => r[mapping.data_vencimento] ?? '');
  const perfilValor = perfilarColunaValor(celulasValor);
  const perfilData = perfilarColunaData(celulasData);

  // ---- Passo 1: parsear e validar cada linha (sem tocar no banco ainda) ----
  const linhasValidas: {
    linha: number;
    nome: string;
    telefone: string;
    valor: number;
    dataVencimento: string;
  }[] = [];
  const linhasIgnoradas: { linha: number; nome: string; motivo: string }[] = [];
  const importErrors: string[] = [];

  for (const [i, row] of rows.entries()) {
    const linha = i + 2;
    const nomeRaw = row[mapping.nome]?.trim();
    const nome = nomeRaw || `Linha ${linha}`;

    if (!nomeRaw) {
      linhasIgnoradas.push({ linha, nome, motivo: 'Nome em branco' });
      importErrors.push(`Linha ${linha}: nome em branco.`);
      continue;
    }

    const telefoneRaw = row[mapping.telefone]?.trim() ?? '';
    const resultadoTelefone = validarTelefone(telefoneRaw);
    if (!resultadoTelefone.ok) {
      linhasIgnoradas.push({ linha, nome, motivo: resultadoTelefone.motivo });
      importErrors.push(`Linha ${linha}: ${resultadoTelefone.motivo}`);
      continue;
    }
    const telefone = resultadoTelefone.telefone;

    const valorRaw = row[mapping.valor]?.trim() ?? '';
    const valor = normalizarValor(valorRaw, perfilValor.convencao);
    if (isNaN(valor) || valor <= 0) {
      // A recusa de um valor ambíguo ("1.500") precisa dizer como resolver —
      // "valor inválido" mandaria procurar erro de digitação onde o problema é
      // a convenção de milhar da planilha inteira (ver csv-import.ts).
      const motivo = motivoValorRecusado(valorRaw, perfilValor);
      linhasIgnoradas.push({ linha, nome, motivo });
      importErrors.push(`Linha ${linha}: ${motivo}`);
      continue;
    }

    const dataRaw = row[mapping.data_vencimento]?.trim() ?? '';
    const dataVencimento = normalizarData(dataRaw, perfilData.ordem);
    if (!dataVencimento) {
      const motivo = motivoDataRecusada(dataRaw, perfilData);
      linhasIgnoradas.push({ linha, nome, motivo });
      importErrors.push(`Linha ${linha}: ${motivo}`);
      continue;
    }
    if (!dataEmFaixaRazoavel(dataVencimento)) {
      linhasIgnoradas.push({
        linha,
        nome,
        motivo: `Data fora da faixa esperada — "${dataRaw}" (mais de 5 anos no passado ou no futuro; confira se a coluna certa foi mapeada)`,
      });
      importErrors.push(`Linha ${linha}: data fora da faixa esperada — "${dataRaw}".`);
      continue;
    }

    // Portão final: a MESMA validação que a gravação vai aplicar. As checagens
    // acima existem para dar mensagens boas sobre o texto cru do CSV; esta
    // garante que nada que a prévia aprove seja recusado depois na confirmação.
    const validada = validarLinhaRecebida({ linha, nome, telefone, valor, dataVencimento });
    if (!validada.ok) {
      linhasIgnoradas.push({ linha, nome, motivo: validada.motivo });
      importErrors.push(`Linha ${linha}: ${validada.motivo}.`);
      continue;
    }

    linhasValidas.push(validada.linha);
  }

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
          .select('id, cliente_id, valor, data_vencimento, status', { count: 'exact' })
          .in('cliente_id', lote);
        return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(s);
      }, 'títulos já existentes');
      titulosExistentes.push(...encontrados);
    }
  } catch (e) {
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
  const linhasDasPagas = new Set(plano.jaPagas.map((l) => l.linha));
  const linhasDoLote = linhasValidas.filter((l) => linhasDoPlano.has(l.linha) || linhasDasPagas.has(l.linha));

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
    colunasDetectadas[canonical] =
      original === canonical ? original! : `"${original}" → ${canonical}`;
  }

  const delimiterLabel = rotuloDoSeparador(meta.delimiter);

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
    const prova = (p: { indice: number; celula: string } | null) =>
      p ? { linha: p.indice + 2, celula: p.celula } : null;
    const originais = new Map<number, Record<Campo, string>>();
    for (const l of linhasDoLote) {
      const row = rows[l.linha - 2];
      originais.set(l.linha, {
        nome: row?.[mapping.nome] ?? '',
        telefone: row?.[mapping.telefone] ?? '',
        valor: row?.[mapping.valor] ?? '',
        data_vencimento: row?.[mapping.data_vencimento] ?? '',
      });
    }
    const lote = await gravarLote(file.name, rows.length, linhasDoLote, {
      colunas: mapping,
      assinatura,
      origem: origemMapeamento,
      separador: meta.delimiter,
      valor: perfilValor,
      data: perfilData,
      provas: {
        valor: prova(provaDoPerfilDeValor(celulasValor, perfilValor)),
        data: prova(provaDoPerfilDeData(celulasData, perfilData)),
      },
    }, originais);
    if (!lote.ok) return NextResponse.json({ error: lote.mensagem }, { status: lote.status });
    importacaoId = lote.id;
  }

  return NextResponse.json({
    success: true,
    totalLinhas: rows.length,
    count: linhasParaImportar.length,
    duplicatas,
    jaPagas: plano.jaPagas,
    errors: importErrors,
    linhasIgnoradas,
    colunasDetectadas,
    separadorDetectado: delimiterLabel,
    leituraDetectada,
    origemMapeamento,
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
    message:
      `${linhasParaImportar.length} título(s) prontos pra importar` +
      (duplicatas > 0 ? ` · ${duplicatas} duplicata(s) ignorada(s)` : '') +
      (plano.jaPagas.length > 0 ? ` · ${plano.jaPagas.length} já paga(s), à espera da sua decisão` : '') +
      (importErrors.length > 0 ? ` · ${importErrors.length} aviso(s)` : ''),
  });
}
