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

import { categorizarTitulo } from './prioridade';
import { descreverLeitura, type PerfilDeData, type PerfilDeValor } from './csv-import';
import { CAMPOS, ROTULO_DO_CAMPO, type Campo, type OrigemDoMapeamento } from './mapeamento';
import { dataLocalISO, formatarData, formatarHora, formatarMoeda, instanteDoBanco, plural } from './format';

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
}

export interface InteracaoParaLinhaDoTempo {
  id: string;
  data_envio: string;
  mensagem_enviada: string | null;
  resultado: string | null;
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

interface LeituraDoLote {
  colunas: Partial<Record<Campo, string>> | null;
  origem: OrigemDoMapeamento | null;
  valor: PerfilDeValor | null;
  data: PerfilDeData | null;
}

function ehObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function lerLeituraDoLote(leitura: unknown): LeituraDoLote {
  if (!ehObjeto(leitura)) return { colunas: null, origem: null, valor: null, data: null };

  let colunas: Partial<Record<Campo, string>> | null = null;
  if (ehObjeto(leitura.colunas)) {
    const c = leitura.colunas;
    colunas = {};
    for (const campo of CAMPOS) {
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
      ? { ordem: d.ordem, provada: d.provada }
      : null;

  return { colunas, origem, valor, data };
}

// ---- Montagem ---------------------------------------------------------------

/** "21/09/2026 às 07:21", no relógio do servidor — o mesmo da fila e do histórico. */
function dataHora(instante: Date): string {
  return `${formatarData(dataLocalISO(instante))} às ${formatarHora(instante)}`;
}

function idCurto(id: string): string {
  return id.slice(0, 8);
}

function eventosDaOrigem(
  titulo: TituloParaLinhaDoTempo,
  lote: LoteParaLinhaDoTempo | null | 'indisponivel',
  naoSabe: string[],
): EventoDaLinhaDoTempo[] {
  const gravado = `Gravado como ${formatarMoeda(titulo.valor)}, vencimento ${formatarData(titulo.data_vencimento)}.`;

  if (lote === 'indisponivel') {
    naoSabe.push('O registro da importação não pôde ser lido agora. Recarregue a página para ver a origem deste título.');
    return [];
  }

  if (!titulo.importacao_id || !lote) {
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
    detalhes.push(
      `Colunas ${leitura.origem ? ROTULO_ORIGEM[leitura.origem] : '(como foram escolhidas não foi registrado)'}: ${pares.join('; ')}.`,
    );
  } else {
    naoSabe.push('Quais colunas do arquivo viraram nome, telefone, valor e vencimento: o lote não registrou o mapeamento.');
  }

  if (leitura.valor && leitura.data) {
    const texto = descreverLeitura(leitura.valor, leitura.data);
    detalhes.push(`Valores lidos em ${texto.valor}.`, `Datas lidas em ${texto.data}.`);
  } else {
    naoSabe.push('Como valor e data foram interpretados: o lote não registrou a leitura.');
  }

  detalhes.push(gravado);

  naoSabe.push(
    `O texto original da linha ${titulo.importacao_linha ?? ''} não foi guardado: ao confirmar, o Atlas apagava as linhas lidas. ` +
      'Valor e vencimento acima são o que foi gravado, já interpretados.',
    'O nome que estava no arquivo não foi guardado. Se outra importação trouxe outro nome para o mesmo telefone, o cadastro mostra o mais recente.',
  );

  const eventos: EventoDaLinhaDoTempo[] = [
    {
      quando: instanteDoBanco(lote.confirmada_em ?? lote.criado_em),
      titulo: 'Importado de planilha',
      detalhes,
      fontes: [
        `importacoes (lote ${idCurto(lote.id)}): arquivo_nome, criado_em, confirmada_em, leitura`,
        'titulos.importacao_id, titulos.importacao_linha',
      ],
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

function eventosDasInteracoes(
  interacoes: InteracaoParaLinhaDoTempo[],
  naoSabe: string[],
): EventoDaLinhaDoTempo[] {
  if (interacoes.length === 0) return [];

  const eventos = interacoes.map((i) => ({
    quando: instanteDoBanco(i.data_envio),
    titulo: i.resultado
      ? `Cobrança registrada · resultado: ${ROTULO_RESULTADO[i.resultado] ?? i.resultado}`
      : 'Mensagem aberta no WhatsApp',
    detalhes: i.mensagem_enviada ? [`Texto montado pelo Atlas: "${i.mensagem_enviada}"`] : ['Nenhum texto registrado.'],
    fontes: [`interacoes (${idCurto(i.id)}): data_envio, mensagem_enviada, resultado`],
  }));

  naoSabe.push(
    'Se a mensagem foi enviada, editada ou mandada para outro contato: o Atlas abre o WhatsApp com o número e o texto, e o envio acontece fora dele.',
    'Para qual número e com qual nome o WhatsApp foi aberto: o clique não guardava isso. O telefone do cadastro não muda por importação (é a chave do cliente), mas o nome pode mudar.',
  );
  if (interacoes.some((i) => i.resultado)) {
    naoSabe.push('Quando cada resultado foi marcado: a data mostrada é a de quando a cobrança começou, e o resultado é escrito por cima depois.');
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
  linhas.push('Calculado agora, com a regra de hoje. O Atlas não guardava o cálculo do momento de cada envio.');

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
): LinhaDoTempo {
  const naoSabe: string[] = [];
  const eventos = [...eventosDaOrigem(titulo, lote, naoSabe), ...eventosDasInteracoes(interacoes, naoSabe)];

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
