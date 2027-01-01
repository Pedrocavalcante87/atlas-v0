// ---------------------------------------------------------------------------
// Linha do tempo de um título — "de onde o Atlas tirou isto".
//
// Pedido de 2026-12-15: se alguém cobrar a pessoa errada e culpar o sistema,
// tem que dar para mostrar de onde veio cada informação. Esta função monta
// essa explicação a partir do que JÁ ESTÁ GRAVADO: o lote de importação
// (`importacoes`), a origem do título (`importacao_id`, `importacao_linha`) e
// as interações. Nada aqui é inferido para tapar buraco: o que o Atlas não
// registrou vai para `naoSabe`, dito com todas as letras. Uma trilha que
// preenche lacuna com suposição é pior do que nenhuma — ela vira prova falsa.
//
// Domínio puro: sem I/O e sem relógio. Quem chama passa os dias de atraso
// (calculados no servidor, como em toda tela) e o lote já lido — ou
// 'indisponivel', se a leitura falhou.
// ---------------------------------------------------------------------------

import { categorizarTitulo, REGRA_VERSAO } from './prioridade';
import { telefoneDoLink } from './fotografia';
import { descreverLeitura, normalizarNota, type PerfilDeData, type PerfilDeValor } from './csv-import';
import { CAMPO_NOTA, CAMPOS, ROTULO_DA_NOTA, ROTULO_DO_CAMPO, type Campo, type OrigemDoMapeamento } from './mapeamento';
import {
  dataLocalISO,
  formatarData,
  formatarHora,
  formatarMoeda,
  formatarTelefone,
  instanteDoBanco,
  plural,
} from './format';

export interface LoteParaLinhaDoTempo {
  id: string;
  arquivo_nome: string | null;
  status: string;
  criado_em: string;
  confirmada_em: string | null;
  desfeita_em: string | null;
  leitura: unknown;
}

export interface TituloParaLinhaDoTempo {
  valor: number;
  data_vencimento: string;
  status: string;
  resolvido_em: string | null;
  criado_em: string;
  importacao_id: string | null;
  importacao_linha: number | null;
  numero_nota?: string | null;
}

export interface InteracaoParaLinhaDoTempo {
  id: string;
  data_envio: string;
  mensagem_enviada: string | null;
  resultado: string | null;
  // Fotografia do envio (migration-05). Ausentes/nulos em interação antiga.
  resultado_em?: string | null;
  telefone_destino?: string | null;
  nome_destino?: string | null;
  link_aberto?: string | null;
  valor?: number | null;
  data_vencimento?: string | null;
  categoria?: string | null;
  dias_atraso?: number | null;
  regra_versao?: number | null;
}

/** A linha do arquivo de onde o título veio (`importacao_linhas`). */
export interface LinhaDoArquivo {
  nome: string;
  telefone: string;
  valor: number;
  data_vencimento: string;
  /** As células mapeadas como vieram (migration-05). Nulo em lote anterior. */
  original: unknown;
}

export interface EventoDaLinhaDoTempo {
  /** null = o Atlas não sabe quando. Nunca é preenchido com "agora". */
  quando: Date | null;
  titulo: string;
  detalhes: string[];
  /** Onde a informação está gravada — tabela e coluna, para quem for conferir. */
  fontes: string[];
}

export interface LinhaDoTempo {
  eventos: EventoDaLinhaDoTempo[];
  /** Como a prioridade é calculada HOJE. null para título pago (fora da fila). */
  calculo: { linhas: string[]; fontes: string[] } | null;
  /** O que o Atlas não registrou e, por isso, não pode afirmar. */
  naoSabe: string[];
}

const ROTULO_RESULTADO: Record<string, string> = {
  pago: 'pago',
  promessa: 'prometeu pagar',
  sem_resposta: 'sem resposta',
};

const ROTULO_ORIGEM: Record<OrigemDoMapeamento, string> = {
  informado: 'escolhidas na tela de importação',
  lembrado: 'lembradas da última importação confirmada com o mesmo cabeçalho',
  automatico: 'reconhecidas pelo nome da coluna',
};

// ---- Leitura defensiva de `importacoes.leitura` ----------------------------
// É jsonb gravado por versões diferentes da prévia: lotes anteriores à tela de
// mapeamento não têm `origem`. Campo ausente ou com forma inesperada vira
// "não registrado", nunca um valor padrão — o padrão seria uma afirmação.

interface ProvaGravada {
  linha: number;
  celula: string;
}

type PorCampo = Partial<Record<Campo | typeof CAMPO_NOTA, string>>;

interface LeituraDoLote {
  colunas: PorCampo | null;
  origem: OrigemDoMapeamento | null;
  valor: PerfilDeValor | null;
  data: PerfilDeData | null;
  provas: { valor: ProvaGravada | null; data: ProvaGravada | null };
}

function lerProva(v: unknown): ProvaGravada | null {
  return ehObjeto(v) && typeof v.linha === 'number' && typeof v.celula === 'string'
    ? { linha: v.linha, celula: v.celula }
    : null;
}

function ehObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function lerLeituraDoLote(leitura: unknown): LeituraDoLote {
  if (!ehObjeto(leitura)) {
    return { colunas: null, origem: null, valor: null, data: null, provas: { valor: null, data: null } };
  }

  let colunas: PorCampo | null = null;
  if (ehObjeto(leitura.colunas)) {
    const c = leitura.colunas;
    colunas = {};
    for (const campo of [...CAMPOS, CAMPO_NOTA] as const) {
      if (typeof c[campo] === 'string') colunas[campo] = c[campo] as string;
    }
  }

  const origem =
    leitura.origem === 'informado' || leitura.origem === 'lembrado' || leitura.origem === 'automatico'
      ? leitura.origem
      : null;

  const v = leitura.valor;
  const valor: PerfilDeValor | null =
    ehObjeto(v) && (v.convencao === 'br' || v.convencao === 'us' || v.convencao === null) && typeof v.conflito === 'boolean'
      ? { convencao: v.convencao, conflito: v.conflito }
      : null;

  const d = leitura.data;
  const data: PerfilDeData | null =
    ehObjeto(d) && (d.ordem === 'dmy' || d.ordem === 'mdy' || d.ordem === 'indefinida') && typeof d.provada === 'boolean'
      ? { ordem: d.ordem, provada: d.provada, ...(d.informada === true ? { informada: true } : {}) }
      : null;

  const provas = ehObjeto(leitura.provas)
    ? { valor: lerProva(leitura.provas.valor), data: lerProva(leitura.provas.data) }
    : { valor: null, data: null };

  return { colunas, origem, valor, data, provas };
}

/** As células mapeadas de `importacao_linhas.original`, ou null se a forma não bate. */
function lerOriginal(original: unknown): PorCampo | null {
  if (!ehObjeto(original)) return null;
  const r: PorCampo = {};
  for (const c of [...CAMPOS, CAMPO_NOTA] as const) if (typeof original[c] === 'string') r[c] = original[c] as string;
  return Object.keys(r).length > 0 ? r : null;
}

// ---- Montagem ---------------------------------------------------------------

/** "21/09/2026 às 07:21", no fuso da empresa — o mesmo da fila e do histórico. */
function dataHora(instante: Date): string {
  return `${formatarData(dataLocalISO(instante))} às ${formatarHora(instante)}`;
}

function idCurto(id: string): string {
  return id.slice(0, 8);
}

function eventosDaOrigem(
  titulo: TituloParaLinhaDoTempo,
  lote: LoteParaLinhaDoTempo | null | 'indisponivel',
  linhaDoArquivo: LinhaDoArquivo | null | 'indisponivel',
  naoSabe: string[],
): EventoDaLinhaDoTempo[] {
  const gravado = `Gravado como ${formatarMoeda(titulo.valor)}, vencimento ${formatarData(titulo.data_vencimento)}.`;

  if (lote === 'indisponivel') {
    naoSabe.push('O registro da importação não pôde ser lido agora. Recarregue a página para ver a origem deste título.');
    return [];
  }

  // O número pode ter sido anotado por uma importação posterior à que criou o
  // título (`completar_notas`), e o banco não guarda qual foi.
  const notaDepois = `De que arquivo veio o número da nota (${titulo.numero_nota}): ele foi anotado depois que o título já existia.`;

  if (!titulo.importacao_id || !lote) {
    if (titulo.numero_nota && !titulo.importacao_id) naoSabe.push(notaDepois);
    const linhaConhecida = titulo.importacao_linha != null;
    naoSabe.push(
      linhaConhecida
        ? `De que arquivo veio: o título aponta a linha ${titulo.importacao_linha}, mas o registro da importação não existe mais.`
        : 'De que arquivo e de que linha veio: este título foi gravado antes de o Atlas registrar a origem de cada importação.',
    );
    return [
      {
        quando: instanteDoBanco(titulo.criado_em),
        titulo: 'Título gravado no Atlas',
        detalhes: [gravado],
        fontes: ['titulos.criado_em', 'titulos.valor', 'titulos.data_vencimento'],
      },
    ];
  }

  const leitura = lerLeituraDoLote(lote.leitura);
  const arquivo = lote.arquivo_nome ? `"${lote.arquivo_nome}"` : 'sem nome registrado';
  const detalhes: string[] = [
    `Arquivo ${arquivo}, linha ${titulo.importacao_linha ?? '(não registrada)'}.`,
    `Analisado em ${dataHora(instanteDoBanco(lote.criado_em))}` +
      (lote.confirmada_em ? `, confirmado em ${dataHora(instanteDoBanco(lote.confirmada_em))}.` : '.'),
  ];

  if (leitura.colunas) {
    const pares = CAMPOS.map((c) =>
      leitura.colunas?.[c] ? `${ROTULO_DO_CAMPO[c]} ← coluna "${leitura.colunas[c]}"` : `${ROTULO_DO_CAMPO[c]} ← (não registrado)`,
    );
    // Opcional: a maioria das planilhas antigas não a tem, e a falta não é lacuna.
    if (leitura.colunas[CAMPO_NOTA]) pares.push(`${ROTULO_DA_NOTA} ← coluna "${leitura.colunas[CAMPO_NOTA]}"`);
    detalhes.push(
      `Colunas ${leitura.origem ? ROTULO_ORIGEM[leitura.origem] : '(como foram escolhidas não foi registrado)'}: ${pares.join('; ')}.`,
    );
  } else {
    naoSabe.push('Quais colunas do arquivo viraram nome, telefone, valor e vencimento: o lote não registrou o mapeamento.');
  }

  const porProva = (p: ProvaGravada | null) => (p ? ` (a linha ${p.linha} tinha "${p.celula}")` : '');
  if (leitura.valor && leitura.data) {
    const texto = descreverLeitura(leitura.valor, leitura.data);
    detalhes.push(
      `Valores lidos em ${texto.valor}${porProva(leitura.provas.valor)}.`,
      `Datas lidas em ${texto.data}${porProva(leitura.provas.data)}.`,
    );
  } else {
    naoSabe.push('Como valor e data foram interpretados: o lote não registrou a leitura.');
  }

  const fontes = [
    `importacoes (lote ${idCurto(lote.id)}): arquivo_nome, criado_em, confirmada_em, leitura`,
    'titulos.importacao_id, titulos.importacao_linha',
  ];

  const original = linhaDoArquivo && linhaDoArquivo !== 'indisponivel' ? lerOriginal(linhaDoArquivo.original) : null;
  if (original) {
    const celulas = ([...CAMPOS, CAMPO_NOTA] as const).filter((c) => original[c] !== undefined).map(
      (c) => `${leitura.colunas?.[c] ? `"${leitura.colunas[c]}"` : c === CAMPO_NOTA ? ROTULO_DA_NOTA : ROTULO_DO_CAMPO[c]} = "${original[c]}"`,
    );
    detalhes.push(`No arquivo: ${celulas.join('; ')}.`);
    fontes.push('importacao_linhas.original');
  }
  if (linhaDoArquivo && linhaDoArquivo !== 'indisponivel') {
    detalhes.push(
      `Lido como: ${linhaDoArquivo.nome}, telefone ${formatarTelefone(linhaDoArquivo.telefone)}, ` +
        `${formatarMoeda(linhaDoArquivo.valor)}, vencimento ${formatarData(linhaDoArquivo.data_vencimento)}.`,
    );
    fontes.push('importacao_linhas: nome, telefone, valor, data_vencimento');
  }

  if (titulo.numero_nota && original && normalizarNota(original[CAMPO_NOTA]) !== titulo.numero_nota) naoSabe.push(notaDepois);

  detalhes.push(gravado);

  if (linhaDoArquivo === 'indisponivel') {
    naoSabe.push('A linha do arquivo não pôde ser lida agora. Recarregue a página para vê-la.');
  } else if (!linhaDoArquivo) {
    naoSabe.push(
      `O texto original da linha ${titulo.importacao_linha ?? ''} não foi guardado: até 15/12/2026, o Atlas apagava as linhas lidas ao confirmar. ` +
        'Valor e vencimento acima são o que foi gravado, já interpretados.',
      'O nome que estava no arquivo não foi guardado. Se outra importação trouxe outro nome para o mesmo telefone, o cadastro mostra o mais recente.',
    );
  } else if (!original) {
    naoSabe.push(
      'O texto das células como vieram no arquivo não foi guardado para este lote; acima está a linha já interpretada.',
    );
  }

  const eventos: EventoDaLinhaDoTempo[] = [
    {
      quando: instanteDoBanco(lote.confirmada_em ?? lote.criado_em),
      titulo: 'Importado de planilha',
      detalhes,
      fontes,
    },
  ];

  if (lote.status === 'desfeita') {
    eventos.push({
      quando: lote.desfeita_em ? instanteDoBanco(lote.desfeita_em) : null,
      titulo: 'Importação desfeita',
      detalhes: ['Este título ficou porque já estava pago ou já tinha histórico de cobrança — o desfazer nunca apaga esses.'],
      fontes: [`importacoes (lote ${idCurto(lote.id)}): status, desfeita_em`],
    });
  }

  return eventos;
}

const ROTULO_CATEGORIA: Record<string, string> = {
  atraso_longo: 'atraso longo',
  atraso_leve: 'atraso leve',
  preventivo: 'preventivo',
};

/** O que o Atlas entregou no clique, quando a fotografia existe (migration-05). */
function detalhesDaFotografia(i: InteracaoParaLinhaDoTempo): string[] {
  if (!i.telefone_destino) return [];
  const d = [
    `WhatsApp aberto para ${formatarTelefone(i.telefone_destino)}` +
      (i.nome_destino ? `, cliente "${i.nome_destino}" no cadastro naquele momento.` : '.'),
  ];
  const noLink = i.link_aberto ? telefoneDoLink(i.link_aberto) : null;
  if (i.link_aberto && noLink !== i.telefone_destino) {
    d.push(
      noLink
        ? `Atenção: o link aberto apontava para ${formatarTelefone(noLink)}, diferente do cadastro.`
        : 'Atenção: o link registrado não é um link de WhatsApp reconhecido.',
    );
  }
  if (i.valor != null && i.data_vencimento && i.dias_atraso != null) {
    const situacao =
      i.dias_atraso > 0
        ? `${plural(i.dias_atraso, 'dia', 'dias')} em atraso`
        : i.dias_atraso === 0
          ? 'vencendo no dia'
          : `a ${plural(-i.dias_atraso, 'dia', 'dias')} do vencimento`;
    d.push(
      `Naquele momento: ${formatarMoeda(i.valor)}, vencimento ${formatarData(i.data_vencimento)}, ${situacao}` +
        (i.categoria ? `, ${ROTULO_CATEGORIA[i.categoria] ?? i.categoria}` : '') +
        (i.regra_versao != null ? ` (regra versão ${i.regra_versao}).` : '.'),
    );
  }
  return d;
}

function eventosDasInteracoes(
  interacoes: InteracaoParaLinhaDoTempo[],
  naoSabe: string[],
): EventoDaLinhaDoTempo[] {
  if (interacoes.length === 0) return [];

  const eventos: EventoDaLinhaDoTempo[] = [];
  for (const i of interacoes) {
    const texto = i.mensagem_enviada ? `Texto montado pelo Atlas: "${i.mensagem_enviada}"` : 'Nenhum texto registrado.';
    const rotulo = i.resultado ? (ROTULO_RESULTADO[i.resultado] ?? i.resultado) : null;
    const fonte = `interacoes (${idCurto(i.id)})`;

    // Resultado marcado sem clique em "Enviar" (migration-05 em diante): só
    // a marcação. O texto aqui é o que a fila mostrava, não algo que saiu.
    if (rotulo && i.resultado_em && !i.telefone_destino) {
      eventos.push({
        quando: instanteDoBanco(i.resultado_em),
        titulo: `Resultado marcado: ${rotulo}`,
        detalhes: ['Sem envio registrado antes da marcação.'],
        fontes: [`${fonte}: resultado, resultado_em`],
      });
      continue;
    }

    // Com `resultado_em`, envio e marcação são dois momentos; sem ele
    // (interação antiga), só se sabe quando a cobrança começou.
    const separado = !!(rotulo && i.resultado_em);
    eventos.push({
      quando: instanteDoBanco(i.data_envio),
      titulo: !rotulo || separado ? 'Mensagem aberta no WhatsApp' : `Cobrança registrada · resultado: ${rotulo}`,
      detalhes: [...detalhesDaFotografia(i), texto],
      fontes: [
        i.telefone_destino
          ? `${fonte}: data_envio, mensagem_enviada, telefone_destino, nome_destino, link_aberto, valor, data_vencimento, categoria, dias_atraso, regra_versao`
          : `${fonte}: data_envio, mensagem_enviada, resultado`,
      ],
    });
    if (separado) {
      eventos.push({
        quando: instanteDoBanco(i.resultado_em!),
        titulo: `Resultado marcado: ${rotulo}`,
        detalhes: [],
        fontes: [`${fonte}: resultado, resultado_em`],
      });
    }
  }

  naoSabe.push(
    'Se a mensagem foi enviada, editada ou mandada para outro contato: o Atlas abre o WhatsApp com o número e o texto, e o envio acontece fora dele.',
  );
  const envios = interacoes.filter((i) => !(i.resultado && i.resultado_em && !i.telefone_destino));
  if (envios.some((i) => !i.telefone_destino)) {
    naoSabe.push(
      'Nos envios anteriores a 15/12/2026, para qual número e com qual nome o WhatsApp foi aberto: o clique não guardava isso. O telefone do cadastro não muda por importação (é a chave do cliente), mas o nome pode mudar.',
    );
  }
  if (interacoes.some((i) => i.resultado && !i.resultado_em)) {
    naoSabe.push('Quando os resultados antigos foram marcados: a data mostrada é a de quando a cobrança começou, e o resultado foi escrito por cima depois.');
  }

  return eventos;
}

function calculoDeHoje(titulo: TituloParaLinhaDoTempo, diasAtraso: number): LinhaDoTempo['calculo'] {
  if (titulo.status === 'pago') return null;

  const categoria = categorizarTitulo(diasAtraso);
  const situacao =
    diasAtraso > 0
      ? `${plural(diasAtraso, 'dia', 'dias')} em atraso`
      : diasAtraso === 0
        ? 'vence hoje'
        : `vence em ${plural(-diasAtraso, 'dia', 'dias')}`;

  const faixa =
    categoria === 'atraso_longo'
      ? 'Mais de 7 dias de atraso: atraso longo.'
      : categoria === 'atraso_leve'
        ? 'De 1 a 7 dias de atraso: atraso leve.'
        : categoria === 'preventivo'
          ? 'Vence hoje ou nos próximos 3 dias: lembrete preventivo.'
          : 'Vence em mais de 3 dias: ainda fora da lista do dia.';

  const linhas = [`Vencimento ${formatarData(titulo.data_vencimento)}: ${situacao}.`, faixa];
  if (diasAtraso > 0) {
    const pontos = (diasAtraso * titulo.valor).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    linhas.push(
      `Prioridade = dias de atraso × valor = ${diasAtraso} × ${formatarMoeda(titulo.valor)} = ${pontos}. Quanto maior, mais acima na lista.`,
    );
  } else {
    linhas.push('A vencer não tem pontuação: entra na lista pelo vencimento mais próximo.');
  }
  linhas.push(`Calculado agora, com a regra de hoje (versão ${REGRA_VERSAO}). O cálculo do momento de cada envio, quando guardado, está no próprio envio.`);

  return {
    linhas,
    fontes: ['titulos.valor, titulos.data_vencimento', 'regra de prioridade do Atlas (lib/prioridade.ts)'],
  };
}

export function montarLinhaDoTempo(
  titulo: TituloParaLinhaDoTempo,
  interacoes: InteracaoParaLinhaDoTempo[],
  lote: LoteParaLinhaDoTempo | null | 'indisponivel',
  diasAtraso: number,
  /** A linha do arquivo, se ainda existe. null = não guardada (lote anterior à migration-05). */
  linhaDoArquivo: LinhaDoArquivo | null | 'indisponivel' = null,
): LinhaDoTempo {
  const naoSabe: string[] = [];
  const eventos = [
    ...eventosDaOrigem(titulo, lote, linhaDoArquivo, naoSabe),
    ...eventosDasInteracoes(interacoes, naoSabe),
  ];

  if (titulo.status === 'pago' && titulo.resolvido_em) {
    eventos.push({
      quando: instanteDoBanco(titulo.resolvido_em),
      titulo: 'Marcado como pago',
      detalhes: [`${formatarMoeda(titulo.valor)} entra na receita recuperada nesta data.`],
      fontes: ['titulos.resolvido_em'],
    });
  }

  // Ordem cronológica; o que não tem data vai para o fim, sem inventar uma.
  // `sort` é estável: empates mantêm a ordem de montagem (origem primeiro).
  eventos.sort((a, b) => {
    if (!a.quando) return b.quando ? 1 : 0;
    if (!b.quando) return -1;
    return a.quando.getTime() - b.quando.getTime();
  });

  naoSabe.push('Quem fez cada passo: o Atlas tem um acesso único, sem usuário individual. Ele registra o que aconteceu, não quem.');

  return { eventos, calculo: calculoDeHoje(titulo, diasAtraso), naoSabe };
}
