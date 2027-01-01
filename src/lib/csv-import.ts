// ---------------------------------------------------------------------------
// Domínio de importação de CSV — parsing de linha, normalização e validação.
// Sem I/O (não fala com o banco). Usado por DUAS rotas:
//   - api/upload-csv/route.ts            (prévia: parseia o arquivo inteiro)
//   - api/upload-csv/confirmar/route.ts  (confirmação: revalida cada linha
//     recebida do browser antes de gravar — não confia que o JSON que voltou
//     é de fato o que a prévia gerou)
// Extraído de api/upload-csv/route.ts, onde essa lógica vivia sozinha e não
// era reaproveitada pela rota de gravação (ver ARCHITECTURE.md §6 e §9).
// ---------------------------------------------------------------------------

import type { StatusTitulo } from '@/types';

// Mapa de aliases — colunas conhecidas de diferentes sistemas (ERP, planilhas)
export const COLUMN_ALIASES: Record<string, string[]> = {
  nome: [
    'nome', 'name', 'cliente', 'nome_cliente', 'razao_social', 'devedor',
    'sacado', 'nominativo', 'credor', 'beneficiario', 'pagador', 'empresa',
    'cliente_nome', 'nome_devedor', 'nome_sacado', 'titular', 'contratante',
  ],
  telefone: [
    'telefone', 'phone', 'celular', 'fone', 'tel', 'whatsapp', 'contato',
    'numero', 'telefone_celular', 'tel_celular', 'mobile', 'telefone_whatsapp',
    'cel', 'nr_celular', 'telefone1', 'fone1', 'tel1',
  ],
  valor: [
    'valor', 'value', 'montante', 'vl_titulo', 'vl_documento', 'saldo',
    'total', 'vlr', 'valor_total', 'valor_nominal', 'valor_cobrado',
    'vl_total', 'amount', 'saldo_devedor', 'vl_original', 'vl_saldo',
    'valor_aberto', 'vl_aberto', 'valor_due', 'vl_vencido',
  ],
  data_vencimento: [
    'data_vencimento', 'vencimento', 'due_date', 'dt_vencimento', 'data',
    'prazo', 'venc', 'data_venc', 'dt_venc', 'validade', 'data_limite',
    'expiry', 'expiration', 'dt_vencto', 'vencto', 'data_vencto',
    'dt_venc_titulo', 'data_vencimento_titulo', 'vencimento_titulo',
  ],
};

export function normalizarHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s\-\.\/]+/g, '_');
}

/** Minúsculas, sem acento e sem espaço repetido — para comparar texto digitado por gente. */
export function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Nome de coluna para RECONHECER ("Razão Social" → `razao_social`, "Pagou?" →
 * `pagou`). Separado de `normalizarHeader` de propósito: aquele compõe a
 * assinatura gravada nos lotes, e mudá-lo faria o sistema esquecer os
 * mapeamentos que alguém já confirmou.
 */
export function chaveDoCabecalho(h: string): string {
  return semAcento(h).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function detectarMapeamentoColunas(
  headers: string[],
): { mapping: Record<string, string | null>; headerNorm: string[] } {
  const headerNorm = headers.map(chaveDoCabecalho);
  const mapping: Record<string, string | null> = {
    nome: null,
    telefone: null,
    valor: null,
    data_vencimento: null,
  };

  for (const canonical of Object.keys(mapping)) {
    for (const alias of COLUMN_ALIASES[canonical]) {
      const idx = headerNorm.findIndex((h) => h === alias);
      if (idx !== -1) {
        mapping[canonical] = headers[idx];
        break;
      }
    }
  }

  return { mapping, headerNorm };
}

// ---------------------------------------------------------------------------
// Formato decidido por COLUNA, não por célula (PLANEJAMENTO.md §5.3)
//
// `"1.500"` sozinho não diz se é mil e quinhentos (BR) ou um e meio (US), e
// `03/04/2026` sozinho não diz se é 3 de abril ou 4 de março. Mas a planilha
// quase nunca é só isso: o mesmo ERP que exporta `1.500` exporta `2.350,90` na
// linha de baixo, e o mesmo arquivo que tem `03/04/2026` tem `25/04/2026`.
//
// As funções abaixo olham a coluna inteira e só declaram uma convenção quando
// há PROVA — uma célula que só tem uma leitura possível. Três regras:
//   1. Célula ambígua nunca é prova de nada (não vota).
//   2. Prova nos dois sentidos na mesma coluna é conflito: o arquivo mistura
//      formatos, e nesse caso nenhuma célula ambígua é aceita — escolher um
//      lado seria adivinhar com um passo a mais.
//   3. Sem prova nenhuma, nada muda em relação a antes: valor ambíguo é
//      recusado com motivo, e data segue o padrão DD/MM que sempre seguiu.
//   4. Para valor, a prova só destrava a leitura de MILHAR (`1.500` = 1500
//      numa coluna BR; `1,500` = 1500 numa coluna US, como já era). A leitura
//      de três casas decimais nunca é aceita — ver `normalizarValor`.
//
// Ficam aqui, puras, porque é aqui que mora a regra que, se errar, grava
// dinheiro errado — e é aqui que os testes alcançam.
// ---------------------------------------------------------------------------

/** `br` = ponto é milhar e vírgula é decimal (1.500,00); `us` = o contrário (1,500.00). */
export type ConvencaoNumerica = 'br' | 'us';

export interface PerfilDeValor {
  /** Convenção provada pela coluna; `null` se não há prova ou se há conflito. */
  convencao: ConvencaoNumerica | null;
  /** Há células provando BR e células provando US na mesma coluna. */
  conflito: boolean;
}

function semMoeda(raw: string): string {
  return raw.trim().replace(/^R\$\s*/, '').replace(/^\$\s*/, '').trim();
}

/** `1 500,00` → `1500,00`: espaço só é milhar se separar grupos de exatamente três dígitos. */
function semEspacoDeMilhar(s: string): string {
  return /^-?\d{1,3}(?:\s\d{3})+(?:[.,]\d*)?$/.test(s) ? s.replace(/\s/g, '') : s;
}

/**
 * O que UM texto de valor significa, olhando só para ele:
 *   - `numero`: há uma leitura só; `prova` diz que convenção ela demonstra;
 *   - `milhar_ou_decimal`: um separador seguido de três dígitos (`1.500`,
 *     `1,500`) — só a coluna pode decidir;
 *   - `invalido`: o texto INTEIRO não forma um valor.
 *
 * "Inteiro" é o ponto. A versão anterior terminava em `parseFloat`, que lê o
 * começo e descarta o resto calado: `1 500,00` virava R$ 1, `3x 500,00` virava
 * R$ 3 e `150,00 D` virava R$ 15.000. Sobra de texto agora recusa a célula.
 */
type LeituraDeValor =
  | { tipo: 'numero'; valor: number; prova: ConvencaoNumerica | null }
  | { tipo: 'milhar_ou_decimal'; separador: '.' | ','; milhar: number }
  | { tipo: 'invalido' };

function lerValor(raw: string): LeituraDeValor {
  const invalido: LeituraDeValor = { tipo: 'invalido' };
  const texto = semEspacoDeMilhar(semMoeda(raw));
  const m = /^(-?)([\d.,]*\d[\d.,]*)$/.exec(texto);
  if (!m) return invalido;
  const sinal = m[1] ? -1 : 1;
  const s = m[2];

  /** Parte inteira já sem separador + decimais; terceira casa em diante só se for zero. */
  const numero = (inteiro: string, decimais: string, prova: ConvencaoNumerica | null): LeituraDeValor => {
    if (!/^\d*$/.test(inteiro) || !/^\d{0,2}0*$/.test(decimais)) return invalido;
    return { tipo: 'numero', valor: sinal * Number(`${inteiro || '0'}.${decimais || '0'}`), prova };
  };
  const emGrupos = (t: string, sep: string) => {
    const [primeiro, ...resto] = t.split(sep);
    return /^[1-9]\d{0,2}$/.test(primeiro) && resto.every((g) => /^\d{3}$/.test(g));
  };

  const ponto = s.lastIndexOf('.');
  const virgula = s.lastIndexOf(',');
  if (ponto < 0 && virgula < 0) return numero(s, '', null);

  if (ponto >= 0 && virgula >= 0) {
    const [milhar, decimal]: ['.' | ',', '.' | ','] = virgula > ponto ? ['.', ','] : [',', '.'];
    const partes = s.split(decimal);
    if (partes.length !== 2 || !emGrupos(partes[0], milhar)) return invalido;
    return numero(partes[0].split(milhar).join(''), partes[1], decimal === ',' ? 'br' : 'us');
  }

  const sep = ponto >= 0 ? '.' : ',';
  const partes = s.split(sep);
  if (partes.length > 2) {
    // Dois ou mais separadores iguais: não existe número com duas partes
    // decimais, então milhar é a única leitura — se os grupos forem de três.
    return emGrupos(s, sep) ? numero(partes.join(''), '', sep === '.' ? 'br' : 'us') : invalido;
  }
  if (partes[1].length === 3 && emGrupos(s, sep)) {
    return { tipo: 'milhar_ou_decimal', separador: sep, milhar: sinal * Number(partes.join('')) };
  }
  // Decimal sem ambiguidade. Inclui `1500,000` e `1500.0000`: "1500" não é
  // grupo de milhar (teria no máximo três dígitos), então o separador só pode
  // ser o decimal. Antes isso era lido como R$ 1.500.000 e R$ 15.000.000.
  return numero(partes[0], partes[1], partes[1] === '' ? null : sep === ',' ? 'br' : 'us');
}

/** Que convenção UMA célula prova, se prova alguma. Célula ambígua não vota. */
function convencaoProvadaPelaCelula(raw: string): ConvencaoNumerica | null {
  const l = lerValor(raw);
  return l.tipo === 'numero' ? l.prova : null;
}

/** Decide a convenção numérica da coluna de valor a partir de todas as células dela. */
export function perfilarColunaValor(celulas: string[]): PerfilDeValor {
  let br = false;
  let us = false;
  for (const c of celulas) {
    const prova = convencaoProvadaPelaCelula(c);
    if (prova === 'br') br = true;
    else if (prova === 'us') us = true;
  }
  if (br && us) return { convencao: null, conflito: true };
  return { convencao: br ? 'br' : us ? 'us' : null, conflito: false };
}

/**
 * Ordem de dia e mês nos formatos em que ela não está escrita no próprio texto
 * (`DD/MM/AAAA`, `DD-MM-AAAA`, `DD.MM.AAAA` e seus espelhos americanos).
 *   - `dmy`: dia primeiro (padrão brasileiro, e o comportamento de sempre);
 *   - `mdy`: mês primeiro (exportação americana);
 *   - `indefinida`: a coluna prova as duas — célula ambígua é recusada.
 */
export type OrdemDeData = 'dmy' | 'mdy' | 'indefinida';

export interface PerfilDeData {
  ordem: OrdemDeData;
  /** A ordem veio de prova na coluna (e não do padrão por falta de prova). */
  provada: boolean;
  /** A coluna não provou e quem está importando respondeu a ordem na tela. */
  informada?: boolean;
}

const DATA_COM_DIA_E_MES = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/;

/** Decide a ordem dia/mês da coluna de vencimento a partir de todas as células dela. */
export function perfilarColunaData(celulas: string[]): PerfilDeData {
  let dmy = false;
  let mdy = false;
  for (const c of celulas) {
    const m = DATA_COM_DIA_E_MES.exec(c.trim());
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[3]);
    // Só prova quem tem um lado que não pode ser mês.
    if (a > 12 && a <= 31 && b >= 1 && b <= 12) dmy = true;
    else if (b > 12 && b <= 31 && a >= 1 && a <= 12) mdy = true;
  }
  if (dmy && mdy) return { ordem: 'indefinida', provada: true };
  if (mdy) return { ordem: 'mdy', provada: true };
  return { ordem: 'dmy', provada: dmy };
}

/** Uma célula que provou a leitura da coluna, para a trilha de auditoria. */
export interface ProvaDaColuna {
  /** Posição da célula na lista recebida (0 = primeira linha de dados). */
  indice: number;
  celula: string;
}

/**
 * A primeira célula que prova a convenção decidida para a coluna de valor.
 * Não decide nada — `perfilarColunaValor` decide; isto só aponta a evidência,
 * para a linha do tempo poder dizer "porque a linha 12 tinha 2.350,90".
 * `null` quando a coluna não provou nada (ou provou os dois lados).
 */
export function provaDoPerfilDeValor(celulas: string[], perfil: PerfilDeValor): ProvaDaColuna | null {
  if (!perfil.convencao || perfil.conflito) return null;
  const indice = celulas.findIndex((c) => convencaoProvadaPelaCelula(c) === perfil.convencao);
  return indice >= 0 ? { indice, celula: celulas[indice].trim() } : null;
}

/** O mesmo para a ordem dia/mês: a primeira data em que um lado não pode ser mês. */
export function provaDoPerfilDeData(celulas: string[], perfil: PerfilDeData): ProvaDaColuna | null {
  if (!perfil.provada || perfil.ordem === 'indefinida') return null;
  const indice = celulas.findIndex((c) => {
    const m = DATA_COM_DIA_E_MES.exec(c.trim());
    if (!m) return false;
    const a = Number(m[1]);
    const b = Number(m[3]);
    return perfil.ordem === 'dmy'
      ? a > 12 && a <= 31 && b >= 1 && b <= 12
      : b > 12 && b <= 31 && a >= 1 && a <= 12;
  });
  return indice >= 0 ? { indice, celula: celulas[indice].trim() } : null;
}

/**
 * Como a prévia descreve, em português, o que a coluna provou. Mostrado na tela
 * antes de confirmar: a decisão por coluna é uma interpretação, e interpretação
 * só é aceitável com alguém vendo o que entendemos do arquivo antes de gravar
 * (PLANEJAMENTO.md §4.2, item 4).
 */
export function descreverLeitura(valor: PerfilDeValor, data: PerfilDeData): { valor: string; data: string } {
  const textoValor = valor.conflito
    ? 'a coluna mistura 1.500,00 e 1,500.00 — valores como "1.500" serão recusados'
    : valor.convencao === 'br'
      ? 'padrão brasileiro (1.500,00) — "1.500" lido como mil e quinhentos'
      : valor.convencao === 'us'
        ? 'ponto como decimal (1500.00) — valores como "1.500" serão recusados'
        : 'sem separador que decida — valores como "1.500" serão recusados';
  const textoData =
    data.ordem === 'indefinida'
      ? 'a coluna mistura DD/MM e MM/DD — datas como 03/04 serão recusadas'
      : data.informada
        ? `${data.ordem === 'mdy' ? 'mês primeiro (MM/DD/AAAA)' : 'dia primeiro (DD/MM/AAAA)'}, como você respondeu`
        : data.ordem === 'mdy'
        ? 'mês primeiro (MM/DD/AAAA), provado pela coluna'
        : data.provada
          ? 'dia primeiro (DD/MM/AAAA), provado pela coluna'
          : 'dia primeiro (DD/MM/AAAA), padrão — nenhuma data da coluna prova o contrário';
  return { valor: textoValor, data: textoData };
}

/**
 * Texto de valor → número, ou `NaN` quando não há uma leitura única.
 *
 * O caso ambíguo é o separador seguido de três dígitos. `1.500` é mil e
 * quinhentos em BR e um e meio em US; `1,500` é o espelho. Assumir decimal
 * gravava R$ 1,50 no lugar de R$ 1.500 em silêncio; assumir milhar cobraria
 * 1000x a mais. Número de dinheiro não se inventa (CLAUDE.md), então recusamos.
 *
 * Só a COLUNA desempata (`perfilarColunaValor`), e só a favor do MILHAR: ponto
 * numa coluna BR, vírgula numa coluna US. A leitura decimal com três casas
 * nunca é aceita — dinheiro não se escreve assim, e o caso real é o ERP que
 * exporta `2850.00` com uma célula digitada à mão como `1.500`.
 *
 * (Até 2026-12-31 `1,500` sem prova era lido como 1500 por regra fixa. Saiu:
 * um ERP que exporta três casas manda `150,000` para dizer cento e cinquenta.)
 */
export function normalizarValor(raw: string, convencao: ConvencaoNumerica | null = null): number {
  const l = lerValor(raw);
  if (l.tipo === 'numero') return l.valor;
  if (l.tipo === 'invalido') return NaN;
  return convencao === (l.separador === '.' ? 'br' : 'us') ? l.milhar : NaN;
}

/**
 * Monta AAAA-MM-DD recusando dia/mês que não existem no calendário.
 *
 * Sem esta checagem, um arquivo em formato americano (MM/DD/AAAA) produzia
 * data impossível em silêncio: `10/25/2026` virava `"2026-25-10"` — mês 25.
 * Isso passava o regex de `validarLinhaRecebida` e só era barrado adiante por
 * `dataEmFaixaRazoavel`, porque `new Date` devolve `Invalid Date` — ou seja, a
 * linha era recusada com o motivo ERRADO ("mais de 5 anos no passado ou no
 * futuro"), mandando o usuário procurar um problema que não existe. Recusar
 * aqui produz o diagnóstico certo.
 *
 * O que isto NÃO resolve, de propósito: `03/04/2026` é 3 de abril em DD/MM e
 * 4 de março em MM/DD, e as duas leituras são válidas. Uma célula isolada não
 * tem como decidir — só a coluna inteira tem (ver PLANEJAMENTO.md §5.3 e a
 * Fase 1). Aqui recusamos o impossível, não o ambíguo.
 */
function montarDataISO(dia: string, mes: string, ano: string): string | null {
  const d = Number(dia);
  const m = Number(mes);
  if (!(m >= 1 && m <= 12) || !(d >= 1)) return null;
  // Último dia do mês de verdade. `31/11/2026` passava aqui e só o Postgres
  // recusava — derrubando a prévia do arquivo inteiro sem dizer qual linha.
  if (d > new Date(Date.UTC(Number(ano), m, 0)).getUTCDate()) return null;
  return `${ano}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Por que este texto de valor foi recusado, em linguagem que diz o que fazer.
 *
 * Existe porque `normalizarValor` devolve `NaN` para dois motivos bem
 * diferentes, e "Valor inválido" para os dois manda o usuário procurar um erro
 * de digitação quando o problema é o formato da planilha inteira. Uma recusa
 * que não diz como sair dela é quase tão ruim quanto o valor errado que ela
 * veio evitar.
 */
export function motivoValorRecusado(raw: string, perfil?: PerfilDeValor): string {
  const s = semMoeda(raw);
  const grupos = s.includes(',') ? [] : s.split('.').slice(1);

  if (perfil?.convencao === 'br' && /^\d+,\d{3,}$/.test(s)) {
    return (
      `Valor ambíguo — "${raw.trim()}": esta coluna usa vírgula como decimal, ` +
      `então seria R$ ${s}, com três casas. Confira a célula na planilha.`
    );
  }

  if (grupos.length === 1 && /^\d{3}$/.test(grupos[0]) && perfil?.convencao === 'us') {
    return (
      `Valor ambíguo — "${raw.trim()}": esta coluna usa ponto como decimal, então ` +
      `seria R$ ${parseFloat(s).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ` +
      `escrito com três casas — improvável para dinheiro. Se for mil e quinhentos, ` +
      `escreva "${s.replace('.', '')}" ou "${s.replace('.', '')}.00".`
    );
  }

  if (grupos.length === 1 && /^\d{3}$/.test(grupos[0]) && perfil?.conflito) {
    return (
      `Valor ambíguo — "${raw.trim()}": a coluna de valor mistura o padrão ` +
      `brasileiro (1.500,00) e o americano (1,500.00), então ela não decide. ` +
      `Padronize a coluna na planilha e importe de novo.`
    );
  }

  if (grupos.length === 1 && /^\d{3}$/.test(grupos[0])) {
    // As duas leituras, escritas como o usuário as veria na tela. A decimal é
    // calculada, não montada por substituição de texto: "1.500" lido como
    // decimal é 1,5 — ou seja R$ 1,50, e não "R$ 1,500", que nem existe em real.
    const comoMilhar = `${s.replace('.', '.')},00`;
    const comoDecimal = parseFloat(s).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return (
      `Valor ambíguo — "${raw.trim()}" pode significar R$ ${comoMilhar} ` +
      `(ponto como milhar) ou R$ ${comoDecimal} (ponto como decimal). ` +
      `Escreva com os centavos ("${comoMilhar}") ou sem separador ` +
      `("${s.replace('.', '')}") para não deixar dúvida.`
    );
  }

  if (grupos.length > 1 && !grupos.every((g) => /^\d{3}$/.test(g))) {
    return (
      `Valor em formato não reconhecido — "${raw.trim()}" tem mais de um ponto, ` +
      `mas os grupos não são de três dígitos, então não é separador de milhar ` +
      `nem decimal. Confira a coluna de valor na planilha.`
    );
  }

  if (/^\d{1,3},\d{3}$/.test(s)) {
    return (
      `Valor ambíguo — "${raw.trim()}" pode significar R$ ${s.replace(',', '.')},00 ` +
      `(vírgula como milhar) ou R$ ${s.replace(/0$/, '')} (vírgula como decimal). ` +
      `Escreva com os centavos ("${s.replace(',', '.')},00") para não deixar dúvida.`
    );
  }

  if (/^(-.*|\(.*\)|.*\d\s*-)$/.test(s) && /\d/.test(s)) {
    return `Valor negativo — "${raw.trim()}" parece crédito ou estorno, não uma cobrança.`;
  }

  if (/\d/.test(s) && /[^\d.,\s]/.test(s)) {
    return `Valor com texto junto — "${raw.trim()}". Deixe só o número na célula para não haver leitura errada.`;
  }

  return raw.trim() ? `Valor inválido — "${raw.trim()}"` : 'Valor em branco';
}

export function normalizarData(raw: string, ordem: OrdemDeData = 'dmy'): string | null {
  const s = raw.trim();

  // Dia e mês sem ordem escrita no texto: quem decide é a coluna
  // (`perfilarColunaData`). Sem prova, dia primeiro — o comportamento de sempre.
  const dm = DATA_COM_DIA_E_MES.exec(s);
  if (dm) {
    const [, a, , b, y] = dm;
    if (ordem === 'mdy') return montarDataISO(b, a, y);
    if (ordem === 'indefinida' && Number(a) <= 12 && Number(b) <= 12 && Number(a) !== Number(b)) {
      return null;
    }
    return montarDataISO(a, b, y);
  }

  // Ano primeiro: dia e mês estão em posição conhecida, mas ainda precisam
  // existir — "2026-25-10" chegava até aqui e era devolvido como se fosse
  // válido, só porque tinha o formato certo.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-');
    return montarDataISO(d, m, y);
  }

  if (/^\d{4}\/\d{2}\/\d{2}$/.test(s)) {
    const [y, m, d] = s.split('/');
    return montarDataISO(d, m, y);
  }

  if (/^\d{8}$/.test(s)) {
    return montarDataISO(s.slice(6, 8), s.slice(4, 6), s.slice(0, 4));
  }

  return null;
}

/**
 * Por que este texto de data foi recusado. Separa o caso em que a data é
 * legível mas a coluna não deixa decidir a ordem — dizer só "data inválida"
 * mandaria procurar erro de digitação numa célula que está certa.
 */
export function motivoDataRecusada(raw: string, perfil?: PerfilDeData): string {
  const dm = DATA_COM_DIA_E_MES.exec(raw.trim());
  if (dm && perfil?.ordem === 'indefinida' && Number(dm[1]) <= 12 && Number(dm[3]) <= 12) {
    return (
      `Data ambígua — "${raw.trim()}": a coluna de vencimento tem datas com o dia ` +
      `primeiro e outras com o mês primeiro, então ela não decide. Padronize a ` +
      `coluna na planilha e importe de novo.`
    );
  }
  const formatos =
    perfil?.ordem === 'mdy'
      ? 'MM/DD/AAAA (como o resto da coluna), AAAA-MM-DD, AAAAMMDD'
      : 'DD/MM/AAAA, AAAA-MM-DD, DD-MM-AAAA, DD.MM.AAAA, AAAA/MM/DD, AAAAMMDD';
  return `Data inválida — "${raw.trim()}". Aceitos: ${formatos}`;
}

/**
 * Quantos dígitos tem um número brasileiro que JÁ inclui o DDI: 55 + DDD (2) +
 * assinante (8 em fixo, 9 em celular). Sem DDI são 10 ou 11.
 */
const DIGITOS_COM_DDI = new Set([12, 13]);

/**
 * Normaliza o telefone para o formato que o link `wa.me` espera (só dígitos,
 * com DDI).
 *
 * O teste `startsWith('55')` sozinho não decide, e isso tinha consequência
 * real: **55 também é o DDD de Santa Maria/RS**. Um celular de lá,
 * `(55) 99999-8888`, vira `55999998888` — 11 dígitos, começa com 55 — e era
 * lido como "já tem DDI". O número ia para o banco sem país, passava a
 * validação de 10 a 15 dígitos sem reclamar, e o link de WhatsApp apontava
 * para outro número. Cobrança enviada para a pessoa errada, sem nenhum aviso.
 *
 * O comprimento desempata: `55` só é DDI se o total já for de número completo
 * com DDI (12 ou 13 dígitos). Com 10 ou 11, o `55` inicial é DDD e o DDI falta.
 */
export function limparTelefone(tel: string): string {
  const digits = tel.replace(/\D/g, '');
  const temDDI = digits.startsWith('55') && DIGITOS_COM_DDI.has(digits.length);
  return temDDI ? digits : `55${digits}`;
}

/**
 * Telefone já normalizado (com DDI) tem a forma de um número brasileiro?
 *   55 + DDD (2 dígitos, nenhum zero) + assinante: 8 dígitos (fixo) ou 9 começando
 *   em 9 (celular).
 *
 * Existe porque `limparTelefone` prefixa `55` sem perguntar, e o teste antigo de
 * "10 a 15 dígitos" não distinguia número completo de número SEM DDD: `9999-1111`
 * (8 dígitos) virava `559999 1111` — 10 dígitos, passava — e o `55` acrescentado
 * era lido como DDD de Santa Maria/RS. A cobrança ia para um número que ninguém
 * informou, e o aviso de "Telefone inválido" nunca aparecia. O comprimento exato
 * fecha isso: sem DDD, o total fica em 10 ou 11 dígitos e não casa com 12/13.
 *
 * Não confere se o DDD existe de fato (a lista muda) — só que tem a forma de um.
 */
export function telefoneComFormaBrasileira(telefone: string): boolean {
  return /^55[1-9][1-9](?:[2-8]\d{7}|9\d{8})$/.test(telefone);
}

/** Separa dois números escritos na mesma célula. */
const ENTRE_TELEFONES = /[/;,|\n]|\s(?:ou|e)\s|(?<=\d)\s*(?=[(+])/i;
/** Com " - " também, que só serve na segunda tentativa: "98765 - 4321" é um número só. */
const ENTRE_TELEFONES_COM_TRACO = /[/;,|\n]|\s(?:ou|e)\s|(?<=\d)\s*(?=[(+])|\s[-–—]\s/i;

const partesComDigito = (raw: string, separador: RegExp) => raw.split(separador).filter((p) => /\d/.test(p));

/**
 * Normaliza o telefone de uma célula e, se não tiver a forma de um número
 * brasileiro, diz por quê — em linguagem que aponta o que corrigir na planilha.
 * É o que a prévia usa; `validarLinhaRecebida` aplica o mesmo critério depois.
 *
 * Dois números na célula ("(11) 98765-4321 / (11) 3322-1100") não recusam mais o
 * título: vale o primeiro celular completo, que é quem recebe WhatsApp, e na
 * falta dele o primeiro fixo completo. `escolhidoEntreVarios` existe para a
 * prévia mostrar qual foi usado. Número sem DDD não empresta o do vizinho, e
 * pedaços de números diferentes nunca são juntados.
 */
export function validarTelefone(
  raw: string,
): { ok: true; telefone: string; escolhidoEntreVarios?: true } | { ok: false; motivo: string } {
  const digitos = raw.replace(/\D/g, '');
  if (!digitos) {
    return { ok: false, motivo: `Telefone inválido — "${raw.trim()}"` };
  }

  const partes = partesComDigito(raw, ENTRE_TELEFONES);
  // "99912-3456/78" tem 11 dígitos: juntos, virariam um celular de outro DDD.
  const saoVarios = partes.length > 1 && partes[0].replace(/\D/g, '').length >= 8;

  const telefone = limparTelefone(raw);
  if (!saoVarios && telefoneComFormaBrasileira(telefone)) return { ok: true, telefone };

  for (const tentativa of [partes, partesComDigito(raw, ENTRE_TELEFONES_COM_TRACO)]) {
    if (tentativa.length < 2) continue;
    const completos = tentativa.map(limparTelefone).filter(telefoneComFormaBrasileira);
    const usado = completos.find((t) => t.length === 13) ?? completos[0];
    if (!usado) continue;
    // O mesmo número escrito duas vezes não é uma escolha.
    const unico = completos.length === tentativa.length && completos.every((t) => t === usado);
    return unico ? { ok: true, telefone: usado } : { ok: true, telefone: usado, escolhidoEntreVarios: true };
  }
  if (saoVarios) {
    return {
      ok: false,
      motivo:
        `Mais de um telefone e nenhum completo — "${raw.trim()}". Deixe na célula um número com DDD ` +
        `(2 dígitos) mais 8 dígitos (fixo) ou 9 (celular).`,
    };
  }

  if (digitos.length === 8 || digitos.length === 9) {
    return {
      ok: false,
      motivo:
        `Telefone sem DDD — "${raw.trim()}" tem só ${digitos.length} dígitos. Sem o DDD o ` +
        `WhatsApp abriria o número de outra cidade; acrescente os 2 dígitos do DDD na planilha.`,
    };
  }
  return {
    ok: false,
    motivo:
      `Telefone fora do padrão brasileiro — "${raw.trim()}". Esperado DDD (2 dígitos) mais ` +
      `8 dígitos (fixo) ou 9 dígitos começando em 9 (celular), com ou sem o +55.`,
  };
}

// Um ano pra cada lado é uma faixa generosa pra atraso/adiantamento real de
// cobrança; datas fora disso quase sempre são erro de digitação ou de coluna
// trocada na planilha (ex: campo de valor caindo na coluna de data).
const ANOS_PASSADO_MAX = 5;
const ANOS_FUTURO_MAX = 5;

export function dataEmFaixaRazoavel(dataISO: string): boolean {
  const data = new Date(`${dataISO}T12:00:00`);
  if (Number.isNaN(data.getTime())) return false;
  const hoje = new Date();
  const min = new Date(hoje);
  min.setFullYear(min.getFullYear() - ANOS_PASSADO_MAX);
  const max = new Date(hoje);
  max.setFullYear(max.getFullYear() + ANOS_FUTURO_MAX);
  return data >= min && data <= max;
}

/** Linha já normalizada e pronta para gravação. */
export interface LinhaImportacao {
  linha: number;
  nome: string;
  telefone: string;
  valor: number;
  dataVencimento: string;
  /** Já normalizado (`normalizarNota`). Ausente quando a planilha não traz. */
  numeroNota?: string;
}

const NOTA_TAMANHO_MAXIMO = 60;

/**
 * O número da nota numa escrita só. Ele decide se duas linhas são a mesma
 * cobrança, e a mesma nota chega como `21001`, `021.001`, `NF-e 21001` ou
 * `21001.0` conforme o sistema que exportou: comparar o texto cru cobraria a
 * mesma dívida duas vezes.
 *
 * `null` = não há número confiável (vazio, "s/n", notação científica do Excel,
 * que já perdeu dígitos). A linha segue sem nota, com a regra de sempre.
 */
export function normalizarNota(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = semAcento(raw).toUpperCase();
  if (/^\d+([.,]\d+)?E\+?\d+$/.test(s)) return null;
  s = s
    .replace(/^(?:NOTA(?: FISCAL)?|NFS-?E|NFC-?E|NF-?E|NFS|NF|DUPLICATA|DUPL?)[\s.:#-]*(?=N|\d)/, '')
    .replace(/^N(?:[º°O]|RO?|UMERO)?[\s.:#-]*(?=\d)/, '')
    .replace(/\s*([/-])\s*/g, '$1')
    .replace(/^(\d+)[.,]0$/, '$1');
  if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  s = s.replace(/(^|[/-])0+(?=\d)/g, '$1');
  return /[1-9]/.test(s) && s.length <= NOTA_TAMANHO_MAXIMO ? s : null;
}

const VALOR_MAXIMO = 1_000_000_000; // 1 bilhão — teto de sanidade, não regra de negócio
export const NOME_TAMANHO_MAXIMO = 200;

export type ResultadoValidacao =
  | { ok: true; linha: LinhaImportacao }
  | { ok: false; motivo: string };

/**
 * Validação estrutural de uma linha já normalizada — a ÚNICA fonte de verdade
 * sobre "esta linha pode ser gravada".
 *
 * Chamada nos dois pontos do fluxo de importação, de propósito:
 *   1. na prévia (api/upload-csv), como último portão antes de dizer ao
 *      usuário "N títulos prontos pra importar";
 *   2. na confirmação (api/upload-csv/confirmar), onde o corpo do POST não é
 *      confiável (vem do browser e pode ter sido forjado).
 *
 * Chamar nos dois lugares garante por construção que a prévia nunca aprove uma
 * linha que a gravação vá recusar — antes as duas tinham regras próprias
 * (telefone >= 8 dígitos na prévia vs. 10-15 aqui), e a diferença virava
 * descarte silencioso na hora de gravar.
 *
 * Devolve o motivo da recusa para que quem chamou possa dizer ao usuário o que
 * há de errado com a linha, em vez de um contador anônimo.
 */
export function validarLinhaRecebida(input: unknown): ResultadoValidacao {
  if (!input || typeof input !== 'object') {
    return { ok: false, motivo: 'Formato de linha inválido' };
  }
  const l = input as Record<string, unknown>;

  const linha = typeof l.linha === 'number' && Number.isFinite(l.linha) ? l.linha : null;
  const nome = typeof l.nome === 'string' ? l.nome.trim() : '';
  const telefone = typeof l.telefone === 'string' ? l.telefone.trim() : '';
  const valor = typeof l.valor === 'number' ? l.valor : NaN;
  const dataVencimento = typeof l.dataVencimento === 'string' ? l.dataVencimento.trim() : '';

  if (linha === null) {
    return { ok: false, motivo: 'Número da linha ausente ou inválido' };
  }
  if (!nome) {
    return { ok: false, motivo: 'Nome em branco' };
  }
  if (nome.length > NOME_TAMANHO_MAXIMO) {
    return { ok: false, motivo: `Nome com mais de ${NOME_TAMANHO_MAXIMO} caracteres` };
  }
  if (!telefoneComFormaBrasileira(telefone)) {
    return {
      ok: false,
      motivo: `Telefone fora do padrão esperado (55 + DDD + 8 ou 9 dígitos) — "${telefone}"`,
    };
  }
  if (!Number.isFinite(valor) || valor <= 0) {
    return { ok: false, motivo: `Valor inválido — "${String(l.valor)}"` };
  }
  if (valor > VALOR_MAXIMO) {
    return { ok: false, motivo: `Valor acima do limite aceito — "${String(l.valor)}"` };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataVencimento)) {
    return { ok: false, motivo: `Data fora do formato AAAA-MM-DD — "${dataVencimento}"` };
  }
  if (!dataEmFaixaRazoavel(dataVencimento)) {
    return {
      ok: false,
      motivo: `Data fora da faixa esperada — "${dataVencimento}" (mais de 5 anos no passado ou no futuro)`,
    };
  }

  // Nota ilegível não recusa a linha: o dinheiro é devido com ou sem o número.
  const numeroNota = normalizarNota(l.numeroNota);
  return { ok: true, linha: { linha, nome, telefone, valor, dataVencimento, ...(numeroNota ? { numeroNota } : {}) } };
}

// ---------------------------------------------------------------------------
// Planejamento da gravação em lote
//
// A confirmação da importação fazia 3 idas ao banco POR LINHA (upsert cliente
// → consulta duplicata → insert título): 90 linhas = 270 requisições, ~67s
// medidos, crescimento linear. As funções abaixo movem TODA a decisão para a
// memória, para que a rota precise de um punhado de requisições em lote em vez
// de três por linha.
//
// Elas são puras de propósito: é aqui que moram as regras que, se quebrarem,
// duplicam dado financeiro — então é aqui que os testes conseguem alcançá-las.
// ---------------------------------------------------------------------------

/** Um título já existente no banco, no formato mínimo para detectar duplicata. */
export interface TituloExistente {
  id: string;
  cliente_id: string;
  valor: number;
  data_vencimento: string;
  /** Decide se o título já é a mesma cobrança (não pago) ou uma já encerrada (pago). */
  status: StatusTitulo;
  numero_nota?: string | null;
}

/** Título pronto para inserção, com a linha de origem para relatar erro. */
export interface TituloParaInserir {
  linha: number;
  cliente_id: string;
  valor: number;
  data_vencimento: string;
  numero_nota?: string;
}

/** Um título já gravado sem número de nota que passa a ter o da planilha. */
export interface NotaACompletar {
  id: string;
  numero_nota: string;
  linha: number;
}

export interface PlanoDeImportacao {
  aInserir: TituloParaInserir[];
  duplicatas: number;
  /**
   * Linhas iguais a um título já PAGO, que ninguém autorizou. Não entram
   * sozinhas: tanto pode ser cobrança nova quanto baixa que ainda não foi feita
   * no sistema de origem, e só quem conhece o cliente sabe.
   */
  jaPagas: LinhaImportacao[];
  /** Entre as duplicatas, as que dizem o número da nota de um título que não o tinha. */
  aCompletar: NotaACompletar[];
  /**
   * Entre as que entram, as iguais a um título gravado com OUTRA nota que não
   * está neste arquivo. Costuma ser cobrança nova mesmo; mas se a coluna da nota
   * mudou de uma exportação para outra, é a mesma dívida, e só a pessoa sabe.
   */
  comOutraNota: LinhaImportacao[];
  /** Linhas cujo cliente não voltou do upsert — nunca devem sumir caladas. */
  semCliente: LinhaImportacao[];
}

/**
 * O que um título precisa ter igual para PODER ser a mesma cobrança: cliente,
 * valor e vencimento. Com número de nota dos dois lados, ele desempata (ver
 * `planejarImportacao`). O status não entra na chave; quem decide o que fazer com um
 * título pago é `planejarImportacao`.
 *
 * `Number(valor)` normaliza os dois lados antes de comparar: o Postgres devolve
 * `numeric` como número JSON (2850.00 vira 2850, 1200.50 vira 1200.5) e o CSV
 * passa por `parseFloat` — sem normalizar, "2850.00" e 2850 gerariam chaves
 * diferentes e o título entraria duplicado.
 */
function chaveDoTitulo(clienteId: string, valor: number, dataVencimento: string): string {
  return `${clienteId}|${Number(valor)}|${dataVencimento}`;
}

/**
 * Dos títulos que iam ser inseridos, quais ainda não existem no banco.
 *
 * Usada quando o índice único (`supabase/migration-07`) recusa um lote porque
 * outra importação gravou parte dele no meio do caminho: reconsultamos o que
 * existe agora e reenviamos só o que falta. Título pago não conta: ele não
 * está no índice, e uma linha igual a ele só chega aqui se foi autorizada.
 *
 * Vive aqui, junto de `planejarImportacao`, porque as duas precisam concordar
 * sobre o que é "o mesmo título" — se a chave divergir entre a decisão inicial
 * e a reconciliação pós-conflito, o retry reenvia algo que já existe e a
 * importação entra em laço ou reporta número errado.
 */
export function removerJaExistentes<
  T extends { cliente_id: string; valor: number; data_vencimento: string; numero_nota?: string },
>(pendentes: T[], existentes: TituloExistente[]): T[] {
  const jaExiste = new Set<string>();
  for (const t of existentes) {
    if (t.status === 'pago') continue;
    const chave = chaveDoTitulo(t.cliente_id, t.valor, t.data_vencimento);
    jaExiste.add(chave);
    if (t.numero_nota) jaExiste.add(`${chave}|${t.numero_nota}`);
  }
  // Com nota, só a mesma nota é o mesmo título; sem nota, qualquer um igual é.
  return pendentes.filter((t) => {
    const chave = chaveDoTitulo(t.cliente_id, t.valor, t.data_vencimento);
    return !jaExiste.has(t.numero_nota ? `${chave}|${t.numero_nota}` : chave);
  });
}

/**
 * Clientes únicos por telefone, prontos para um único upsert em lote.
 *
 * Deduplicar é OBRIGATÓRIO, não uma otimização: mandar o mesmo telefone duas
 * vezes no mesmo `upsert` faz o Postgres recusar o comando inteiro com
 * "ON CONFLICT DO UPDATE command cannot affect row a second time" (SQLSTATE
 * 21000, confirmado contra o banco real) — ou seja, um CSV com duas linhas do
 * mesmo cliente derrubaria o lote todo.
 *
 * Vence o ÚLTIMO nome visto, preservando o comportamento do loop anterior, em
 * que cada linha sobrescrevia o nome do cliente ao passar pelo upsert.
 */
export function clientesParaUpsert(
  linhas: LinhaImportacao[],
): { nome: string; telefone: string }[] {
  const porTelefone = new Map<string, string>();
  for (const l of linhas) porTelefone.set(l.telefone, l.nome);
  return [...porTelefone].map(([telefone, nome]) => ({ nome, telefone }));
}

/**
 * Decide, em memória, quais títulos inserir e quais já existem.
 *
 * Reproduz exatamente a semântica do loop sequencial anterior, incluindo a
 * parte que era fácil perder na conversão para lote: **duplicatas dentro do
 * próprio arquivo**. No loop antigo isso funcionava por acidente de ordem — a
 * segunda linha idêntica consultava o banco depois de a primeira já ter sido
 * inserida e a encontrava. Aqui o mesmo efeito é explícito: a chave de cada
 * título aceito entra no conjunto `vistos`, então a próxima linha igual conta
 * como duplicata em vez de virar um segundo registro.
 *
 * `titulosExistentes` traz TODOS os status. Até 2026-12-31 vinha só o que
 * estava `aberto`, e reimportar a planilha no meio de uma promessa criava uma
 * segunda cobrança da mesma dívida. Agora:
 *
 *   - não pago (aberto, promessa, sem resposta) → duplicata, o título fica como está;
 *   - pago → `jaPagas`, a menos que a linha esteja em `autorizadas`.
 *
 * Se existem os dois, vence o não pago: a cobrança já está em andamento.
 *
 * O número da nota (migration-08) separa duas cobranças que antes contavam como
 * uma. Ele só separa quando os DOIS lados o têm:
 *
 *   - linha com nota × título com a mesma nota → a mesma cobrança;
 *   - linha com nota × título com outra nota → cobranças diferentes;
 *   - linha com nota × título não pago SEM nota → a mesma dívida, gravada antes
 *     de o Atlas guardar o número. Cada título assim responde por UMA linha e
 *     recebe o número dela (`aCompletar`); a segunda nota igual é cobrança nova;
 *   - linha com nota × título PAGO sem nota → `jaPagas` para todas: não há como
 *     saber qual das notas foi paga, e cobrar quem pagou é o erro mais caro;
 *   - linha sem nota × qualquer título igual → a mesma cobrança, como sempre foi.
 *
 * As linhas com nota são decididas antes das sem nota, para o resultado não
 * depender da ordem do arquivo.
 */
export function planejarImportacao(
  linhas: LinhaImportacao[],
  clienteIdPorTelefone: Map<string, string>,
  titulosExistentes: TituloExistente[],
  autorizadas: ReadonlySet<number> = new Set(),
): PlanoDeImportacao {
  /** Tudo que já existe ou já foi aceito com o mesmo cliente, valor e vencimento. */
  interface Grupo {
    emCobranca: boolean;
    notas: Set<string>;
    semNota: string[];
    pago: boolean;
    pagoSemNota: boolean;
    notasPagas: Set<string>;
    /** Notas gravadas no banco, pagas ou não — para `comOutraNota`. */
    notasGravadas: Set<string>;
    notasDoArquivo: Set<string>;
  }
  const grupos = new Map<string, Grupo>();
  const grupoDe = (chave: string): Grupo => {
    let g = grupos.get(chave);
    if (!g) {
      g = {
        emCobranca: false, notas: new Set(), semNota: [], pago: false, pagoSemNota: false,
        notasPagas: new Set(), notasGravadas: new Set(), notasDoArquivo: new Set(),
      };
      grupos.set(chave, g);
    }
    return g;
  };

  for (const t of titulosExistentes) {
    const g = grupoDe(chaveDoTitulo(t.cliente_id, t.valor, t.data_vencimento));
    if (t.numero_nota) g.notasGravadas.add(t.numero_nota);
    if (t.status === 'pago') {
      g.pago = true;
      if (t.numero_nota) g.notasPagas.add(t.numero_nota);
      else g.pagoSemNota = true;
    } else {
      g.emCobranca = true;
      if (t.numero_nota) g.notas.add(t.numero_nota);
      else g.semNota.push(t.id);
    }
  }

  const aInserir: TituloParaInserir[] = [];
  const semCliente: LinhaImportacao[] = [];
  const jaPagas: LinhaImportacao[] = [];
  const aCompletar: NotaACompletar[] = [];
  const comNota: { l: LinhaImportacao; nota: string; clienteId: string; g: Grupo }[] = [];
  const semNota: { l: LinhaImportacao; clienteId: string; g: Grupo }[] = [];
  let duplicatas = 0;

  for (const l of linhas) {
    const clienteId = clienteIdPorTelefone.get(l.telefone);
    if (!clienteId) {
      semCliente.push(l);
      continue;
    }
    const g = grupoDe(chaveDoTitulo(clienteId, l.valor, l.dataVencimento));
    if (l.numeroNota) {
      g.notasDoArquivo.add(l.numeroNota);
      comNota.push({ l, nota: l.numeroNota, clienteId, g });
    } else semNota.push({ l, clienteId, g });
  }

  const aceitar = (l: LinhaImportacao, clienteId: string, foiPaga: boolean) => {
    if (foiPaga && !autorizadas.has(l.linha)) {
      jaPagas.push(l);
      return;
    }
    aInserir.push({
      linha: l.linha,
      cliente_id: clienteId,
      valor: l.valor,
      data_vencimento: l.dataVencimento,
      ...(l.numeroNota ? { numero_nota: l.numeroNota } : {}),
    });
  };

  for (const { l, nota, clienteId, g } of comNota) {
    if (g.notas.has(nota)) {
      duplicatas++;
      continue;
    }
    g.notas.add(nota);
    g.emCobranca = true;
    const anterior = g.semNota.shift();
    if (anterior) {
      aCompletar.push({ id: anterior, numero_nota: nota, linha: l.linha });
      duplicatas++;
      continue;
    }
    aceitar(l, clienteId, g.pagoSemNota || g.notasPagas.has(nota));
  }

  for (const { l, clienteId, g } of semNota) {
    if (g.emCobranca) {
      duplicatas++;
      continue;
    }
    g.emCobranca = true;
    aceitar(l, clienteId, g.pago);
  }

  const inseridas = new Set(aInserir.map((t) => t.linha));
  const comOutraNota = comNota
    .filter(({ l, g }) => inseridas.has(l.linha) && [...g.notasGravadas].some((n) => !g.notasDoArquivo.has(n)))
    .map(({ l }) => l);

  // Decidido com nota antes de sem nota; devolvido na ordem do arquivo.
  aInserir.sort((a, b) => a.linha - b.linha);
  jaPagas.sort((a, b) => a.linha - b.linha);

  return { aInserir, duplicatas, jaPagas, aCompletar, comOutraNota, semCliente };
}

/** Quebra uma lista em lotes de no máximo `tamanho`. */
export function emLotes<T>(itens: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}
