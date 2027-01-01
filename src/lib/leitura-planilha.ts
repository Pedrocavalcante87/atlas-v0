// ---------------------------------------------------------------------------
// Da grade de células aos títulos — a segunda metade da leitura da planilha.
// Puro, sem I/O. A rota de prévia abre o arquivo (`arquivo-csv.ts`), busca a
// memória de mapeamento no banco e entrega tudo aqui.
//
// Toda linha do arquivo termina em UM de quatro lugares, e a prévia mostra os
// quatro: lida, ignorada com motivo, fora por já estar paga/cancelada, ou
// esperando uma resposta. Quando o arquivo admite duas leituras (duas colunas
// de valor, situação desconhecida, 03/04 sem prova de ordem), o resultado é uma
// PERGUNTA, não um palpite: o palpite errado aqui é dinheiro cobrado errado.
// ---------------------------------------------------------------------------

import {
  COLUMN_ALIASES,
  chaveDoCabecalho,
  dataEmFaixaRazoavel,
  detectarMapeamentoColunas,
  motivoDataRecusada,
  motivoValorRecusado,
  normalizarData,
  normalizarValor,
  perfilarColunaData,
  perfilarColunaValor,
  provaDoPerfilDeData,
  provaDoPerfilDeValor,
  validarLinhaRecebida,
  validarTelefone,
  type LinhaImportacao,
  type PerfilDeData,
  type PerfilDeValor,
  type ProvaDaColuna,
} from './csv-import';
import {
  acharColunaDaNota,
  CAMPO_NOTA,
  CAMPOS,
  mapeamentoCompleto,
  type Campo,
  type Mapeamento,
  type OrigemDoMapeamento,
  type SugestaoDeMapeamento,
} from './mapeamento';
import {
  acharColunasDeSituacao,
  situacaoDaLinha,
  type RespostaDeSituacao,
} from './situacao';
import type { ArquivoAberto, LinhaDoArquivo } from './arquivo-csv';

/**
 * Gravada em `importacoes.leitura`. Um mapeamento confirmado antes da versão 2
 * não passou pela pergunta de colunas em disputa, então não pode dispensá-la.
 */
export const VERSAO_DA_LEITURA = 2;

/** Respostas da pessoa às perguntas da prévia. */
export interface Respostas {
  /** Texto da situação (chave) → ainda deve, ou fica fora. */
  situacoes: Record<string, RespostaDeSituacao>;
  ordemData?: 'dmy' | 'mdy';
  /**
   * A pessoa já respondeu às perguntas desta análise. O que ainda sobrar
   * desconhecido (texto livre demais) é recusado com motivo, sem nova pergunta.
   * Respostas lembradas de outra importação não contam: texto novo se pergunta.
   */
  concluidas?: boolean;
}

export interface LinhaIgnorada {
  linha: number;
  nome: string;
  motivo: string;
  /** Valor da célula, quando legível: é o dinheiro que ficou de fora. */
  valor: number | null;
}

/** Célula com mais de um telefone: qual o Atlas usou, e em que linhas. */
export interface TelefoneEscolhido {
  nome: string;
  celula: string;
  usado: string;
  linhas: number[];
}

export interface PerguntaDeSituacao {
  chave: string;
  texto: string;
  quantidade: number;
}

export type Interpretacao =
  | {
      tipo: 'colunas';
      sugestao: SugestaoDeMapeamento;
      faltando: Campo[];
      /** Campos com mais de uma coluna possível, e quais. */
      disputas: Partial<Record<Campo, string[]>>;
    }
  | {
      tipo: 'perguntas';
      mapeamento: Mapeamento;
      situacoes: PerguntaDeSituacao[];
      /** Uma data do arquivo que muda conforme a ordem; nulo se a coluna decide. */
      dataAmbigua: string | null;
    }
  | {
      tipo: 'lida';
      mapeamento: Mapeamento;
      origem: OrigemDoMapeamento;
      linhas: LinhaImportacao[];
      ignoradas: LinhaIgnorada[];
      /** Só as linhas lidas; a mesma célula repetida conta uma vez. */
      telefonesEscolhidos: TelefoneEscolhido[];
      /** Pagos, cancelados etc., agrupados pelo que a planilha dizia. */
      fora: { motivo: string; quantidade: number; valor: number }[];
      perfilValor: PerfilDeValor;
      perfilData: PerfilDeData;
      provas: { valor: { linha: number; celula: string } | null; data: { linha: number; celula: string } | null };
      originais: Map<number, CelulasOriginais>;
    };

/** As células mapeadas como vieram no arquivo. */
export type CelulasOriginais = Record<Campo, string> & { [CAMPO_NOTA]?: string };

/** Além disto, a coluna é texto livre: perguntar tudo seria pior que recusar. */
const MAX_SITUACOES_PERGUNTADAS = 30;

const NAO_E_VALOR_DEVIDO =
  /(^|_)(pag[oa]|recebido|baixado|juros|multa|desconto|frete|comissao|imposto|pis|cofins|csll|ir|iss|inss|entrada|custo|unitario|dias|qtd|quantidade)(_|$)/;
const PARECE_VALOR = /(^|_)(valor|vl|vlr|saldo|montante|total|amount)(_|$)|^(em_aberto|a_receber|a_pagar)$/;
const PARECE_VENCIMENTO = /(^|_)(venc|vencto|vcto|vencimento|due_date|validade|data_limite|prazo|expiry|expiration)(_|$)/;

const PARECE_DATA = /^\d{1,4}[/.-](\d{1,2}|[a-zç]{3,9})[/.-]\d{2,4}(\s|$)|^\d{8}$/i;

/**
 * Qual coluna é cada campo, pelos nomes — e onde os nomes não bastam.
 *
 * Os aliases escolhiam a primeira coluna reconhecida e seguiam. Com "Valor" e
 * "Saldo" no mesmo arquivo isso cobrava o valor cheio de quem já tinha pago uma
 * parte; com "Data" e "Vcto", usava a emissão como vencimento. Agora duas
 * candidatas que DISCORDAM em alguma linha viram pergunta; se concordam em
 * todas, não importa qual, e ninguém é incomodado.
 */
export function escolherColunas(arquivo: ArquivoAberto): {
  sugestao: Record<Campo, string | null>;
  disputas: Partial<Record<Campo, string[]>>;
} {
  const { headers, linhas } = arquivo;
  const sugestao = detectarMapeamentoColunas(headers).mapping as Record<Campo, string | null>;
  const disputas: Partial<Record<Campo, string[]>> = {};
  const celulas = (h: string) => linhas.map((l) => (l.celulas[h] ?? '').trim());
  const alguma = (h: string, f: (c: string) => boolean) => celulas(h).some((c) => c !== '' && f(c));
  const discordam = (a: string, b: string) =>
    linhas.some((l) => (l.celulas[a] ?? '').trim() !== (l.celulas[b] ?? '').trim());

  const decidir = (campo: Campo, candidatas: string[]) => {
    if (candidatas.length === 0) return;
    if (candidatas.length > 1 && candidatas.some((c) => discordam(candidatas[0], c))) {
      disputas[campo] = candidatas;
      sugestao[campo] = null;
    } else if (!sugestao[campo] || !candidatas.includes(sugestao[campo])) {
      sugestao[campo] = candidatas[0];
    }
  };

  decidir(
    'valor',
    headers.filter((h) => {
      const k = chaveDoCabecalho(h);
      return (
        (COLUMN_ALIASES.valor.includes(k) || PARECE_VALOR.test(k)) &&
        !NAO_E_VALOR_DEVIDO.test(k) &&
        alguma(h, (c) => /^(R\$\s*)?-?[\d., ]*\d/.test(c) && !PARECE_DATA.test(c))
      );
    }),
  );

  const comData = headers.filter((h) => alguma(h, (c) => PARECE_DATA.test(c)));
  const vencimentos = comData.filter((h) => PARECE_VENCIMENTO.test(chaveDoCabecalho(h)));
  if (vencimentos.length > 0) decidir('data_vencimento', vencimentos);
  else if (sugestao.data_vencimento && chaveDoCabecalho(sugestao.data_vencimento) === 'data') {
    // "Data" sozinha pode ser emissão. Só serve se for a única data do arquivo.
    decidir('data_vencimento', comData);
  }

  // "Cliente" com o código e o nome em outra coluna: a mensagem sairia para "1001".
  const ehCodigo = (h: string) => !alguma(h, (c) => /\p{L}/u.test(c));
  if (sugestao.nome && ehCodigo(sugestao.nome)) {
    sugestao.nome = null;
    decidir(
      'nome',
      headers.filter((h) => {
        const k = chaveDoCabecalho(h);
        return (COLUMN_ALIASES.nome.includes(k) || k === 'nome_fantasia') && !ehCodigo(h);
      }),
    );
  }

  return { sugestao, disputas };
}

/** Data em que trocar dia e mês muda o dia: a que precisa de prova ou de resposta. */
function dependeDaOrdem(celula: string): boolean {
  const dmy = normalizarData(celula, 'dmy');
  const mdy = normalizarData(celula, 'mdy');
  return dmy !== null && mdy !== null && dmy !== mdy;
}

export function interpretar(
  arquivo: ArquivoAberto,
  escolha: {
    informado?: Mapeamento | null;
    lembrado?: { mapeamento: Mapeamento; versao: number } | null;
    respostas?: Partial<Respostas>;
  } = {},
): Interpretacao {
  // ---- 1. Qual coluna é qual: informado > lembrado > nomes reconhecidos ----
  const { sugestao, disputas } = escolherColunas(arquivo);
  let mapeamento: Mapeamento;
  let origem: OrigemDoMapeamento;
  const semDisputa = Object.keys(disputas).length === 0;

  if (escolha.informado) {
    mapeamento = escolha.informado;
    origem = 'informado';
  } else if (
    escolha.lembrado &&
    !arquivo.semCabecalho &&
    (semDisputa || escolha.lembrado.versao >= VERSAO_DA_LEITURA)
  ) {
    mapeamento = escolha.lembrado.mapeamento;
    origem = 'lembrado';
  } else {
    const completo = semDisputa ? mapeamentoCompleto(sugestao) : null;
    if (completo) {
      mapeamento = completo;
      origem = 'automatico';
    } else {
      const usadas = [...CAMPOS.map((c) => sugestao[c]), ...Object.values(disputas).flat()].filter((h) => h !== null);
      return {
        tipo: 'colunas',
        sugestao: { ...sugestao, [CAMPO_NOTA]: acharColunaDaNota(arquivo.headers, arquivo.linhas, usadas) },
        faltando: CAMPOS.filter((c) => !sugestao[c]),
        disputas,
      };
    }
  }
  // Mapeamento automático, ou lembrado de antes de o Atlas guardar a nota: sem
  // isto, o formato que a pessoa já usa nunca passaria a trazer o número.
  if (mapeamento[CAMPO_NOTA] === undefined) {
    const usadas = CAMPOS.map((c) => mapeamento[c]);
    mapeamento = { ...mapeamento, [CAMPO_NOTA]: acharColunaDaNota(arquivo.headers, arquivo.linhas, usadas) };
  }
  const colunaDaNota = mapeamento[CAMPO_NOTA] ?? null;

  const cel = (l: LinhaDoArquivo, c: Campo) => (l.celulas[mapeamento[c]] ?? '').trim();

  // ---- 2. Formato de valor e de data, decidido pela coluna inteira ----
  // Linha deslocada não vota: a célula dela pode ser de outra coluna.
  const votantes = arquivo.linhas.filter((l) => !l.deslocada);
  const celulasValor = votantes.map((l) => cel(l, 'valor'));
  const celulasData = votantes.map((l) => cel(l, 'data_vencimento'));
  const perfilValor = perfilarColunaValor(celulasValor);
  let perfilData = perfilarColunaData(celulasData);
  const ordemData = escolha.respostas?.ordemData;
  if (!perfilData.provada && ordemData) perfilData = { ordem: ordemData, provada: false, informada: true };

  // ---- 3. Cada linha, para um lugar só ----
  const colunas = acharColunasDeSituacao(arquivo.headers.filter((h) => !Object.values(mapeamento).includes(h)));
  const respostas = escolha.respostas?.situacoes ?? {};
  const linhas: LinhaImportacao[] = [];
  const ignoradas: LinhaIgnorada[] = [];
  const fora = new Map<string, { motivo: string; quantidade: number; valor: number }>();
  const perguntas = new Map<string, PerguntaDeSituacao & { linhas: LinhaIgnorada[] }>();
  const originais = new Map<number, CelulasOriginais>();
  const telefonesEscolhidos = new Map<string, TelefoneEscolhido>();
  let dataAmbigua: string | null = null;

  for (const l of arquivo.linhas) {
    const nomeBruto = cel(l, 'nome');
    const valor = normalizarValor(cel(l, 'valor'), perfilValor.convencao);
    const nome = nomeBruto || `Linha ${l.linha}`;
    const legivel = valor > 0 ? valor : null;
    const ignorar = (motivo: string, v: number | null = legivel) =>
      ignoradas.push({ linha: l.linha, nome, motivo, valor: v });

    if (l.deslocada) {
      ignorar(
        'A linha tem mais colunas que o cabeçalho, então o valor pode estar cortado ou na coluna errada. ' +
          'Se os centavos usam vírgula, salve o arquivo separado por ponto e vírgula.',
        null,
      );
      continue;
    }

    // Subtotal, título de página, cabeçalho repetido: não é um título, e o
    // valor dele não pode ser somado como dinheiro que ficou de fora.
    if (!/\d/.test(cel(l, 'telefone')) && !/\d/.test(cel(l, 'data_vencimento'))) {
      ignorar('Linha sem telefone e sem vencimento — parece total ou título do relatório, não uma cobrança', null);
      continue;
    }

    const situacao = situacaoDaLinha(
      l.celulas,
      colunas,
      { coluna: mapeamento.valor, lido: valor, convencao: perfilValor.convencao },
      respostas,
    );
    if (situacao.tipo === 'fora') {
      const g = fora.get(situacao.motivo.toLowerCase()) ?? { motivo: situacao.motivo, quantidade: 0, valor: 0 };
      g.quantidade++;
      g.valor += legivel ?? 0;
      fora.set(situacao.motivo.toLowerCase(), g);
      continue;
    }

    if (!nomeBruto) {
      ignorar('Nome em branco');
      continue;
    }
    const telefone = validarTelefone(cel(l, 'telefone'));
    if (!telefone.ok) {
      ignorar(cel(l, 'telefone') ? telefone.motivo : 'Sem telefone');
      continue;
    }
    if (!(valor > 0)) {
      ignorar(motivoValorRecusado(cel(l, 'valor'), perfilValor), null);
      continue;
    }
    const dataBruta = cel(l, 'data_vencimento');
    const dataVencimento = normalizarData(dataBruta, perfilData.ordem);
    if (!dataVencimento) {
      ignorar(motivoDataRecusada(dataBruta, perfilData));
      continue;
    }
    if (!dataEmFaixaRazoavel(dataVencimento)) {
      ignorar(
        `Data fora da faixa esperada — "${dataBruta}" (mais de 5 anos no passado ou no futuro; confira se a coluna certa foi mapeada)`,
      );
      continue;
    }

    // Portão final: a MESMA validação que a gravação aplica depois.
    const validada = validarLinhaRecebida({
      linha: l.linha,
      nome: nomeBruto,
      telefone: telefone.telefone,
      valor,
      dataVencimento,
      numeroNota: colunaDaNota ? l.celulas[colunaDaNota] : undefined,
    });
    if (!validada.ok) {
      ignorar(validada.motivo);
      continue;
    }

    if (situacao.tipo === 'pergunta') {
      const p = perguntas.get(situacao.chave) ?? { ...situacao, quantidade: 0, linhas: [] };
      p.quantidade++;
      p.linhas.push({
        linha: l.linha,
        nome,
        valor: legivel,
        motivo: `Situação não reconhecida — "${situacao.texto}". Escreva "aberto" ou "pago" na planilha.`,
      });
      perguntas.set(situacao.chave, p);
      continue;
    }

    if (!perfilData.provada && !perfilData.informada) dataAmbigua ??= dependeDaOrdem(dataBruta) ? dataBruta : null;

    linhas.push(validada.linha);
    if (telefone.escolhidoEntreVarios) {
      const celula = cel(l, 'telefone');
      // Pela célula, não pelo nome: "ANA LIMA" e "Ana Lima" são o mesmo cliente.
      const t = telefonesEscolhidos.get(celula) ?? { nome, celula, usado: telefone.telefone, linhas: [] };
      t.linhas.push(l.linha);
      telefonesEscolhidos.set(celula, t);
    }
    originais.set(l.linha, {
      ...(Object.fromEntries(CAMPOS.map((c) => [c, l.celulas[mapeamento[c]] ?? ''])) as Record<Campo, string>),
      ...(colunaDaNota ? { [CAMPO_NOTA]: l.celulas[colunaDaNota] ?? '' } : {}),
    });
  }

  const porFrequencia = [...perguntas.values()].sort((a, b) => b.quantidade - a.quantidade);
  const aPerguntar = porFrequencia.slice(0, MAX_SITUACOES_PERGUNTADAS);
  // Uma linha com situação desconhecida também pode ter data ambígua; ela só
  // seria vista na rodada seguinte, o que faria a pessoa responder duas vezes.
  if (!perfilData.provada && !perfilData.informada && aPerguntar.length > 0) {
    dataAmbigua ??= celulasData.find(dependeDaOrdem) ?? null;
  }
  // Texto livre demais para perguntar um a um: recusado com motivo. Só depois
  // de respondidas as primeiras, para que ninguém responda à toa.
  const jaRespondeu = escolha.respostas?.concluidas === true;
  if (dataAmbigua || (aPerguntar.length > 0 && !jaRespondeu)) {
    return {
      tipo: 'perguntas',
      mapeamento,
      situacoes: aPerguntar.map(({ chave, texto, quantidade }) => ({ chave, texto, quantidade })),
      dataAmbigua,
    };
  }
  for (const p of porFrequencia) ignoradas.push(...p.linhas);
  ignoradas.sort((a, b) => a.linha - b.linha);

  const prova = (p: ProvaDaColuna | null) => (p ? { linha: votantes[p.indice].linha, celula: p.celula } : null);
  return {
    tipo: 'lida',
    mapeamento,
    origem,
    linhas,
    ignoradas,
    telefonesEscolhidos: [...telefonesEscolhidos.values()],
    fora: [...fora.values()].sort((a, b) => b.quantidade - a.quantidade),
    perfilValor,
    perfilData,
    provas: {
      valor: prova(provaDoPerfilDeValor(celulasValor, perfilValor)),
      data: prova(provaDoPerfilDeData(celulasData, perfilData)),
    },
    originais,
  };
}

/** Lê as respostas vindas da tela (ou de um lote antigo) sem confiar na forma delas. */
export function lerRespostas(entrada: unknown): Respostas {
  const e = (entrada && typeof entrada === 'object' ? entrada : {}) as Record<string, unknown>;
  const situacoes: Respostas['situacoes'] = {};
  if (e.situacoes && typeof e.situacoes === 'object') {
    for (const [chave, r] of Object.entries(e.situacoes)) if (r === 'aberto' || r === 'fora') situacoes[chave] = r;
  }
  return {
    situacoes,
    ...(e.ordemData === 'dmy' || e.ordemData === 'mdy' ? { ordemData: e.ordemData } : {}),
    concluidas: e.concluidas === true,
  };
}
