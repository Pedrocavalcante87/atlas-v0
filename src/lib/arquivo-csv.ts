// ---------------------------------------------------------------------------
// Do arquivo à grade de células — a primeira metade da leitura da planilha.
// Puro, sem I/O: recebe os bytes, devolve cabeçalhos + linhas, ou um motivo que
// diz como consertar o arquivo.
//
// O que este módulo garante: nenhuma linha some calada. A rota usava o
// PapaParse com `header: true` e ignorava a lista de erros dele; uma aspa
// aberta e não fechada engolia todos os títulos seguintes e a prévia dizia
// "0 ignoradas". Uma coluna a mais na primeira linha derrubava a rota (500), e
// nas outras perdia centavos ("1500,75" num arquivo separado por vírgula).
// ---------------------------------------------------------------------------

import Papa from 'papaparse';
import { normalizarData, validarTelefone } from './csv-import';

export interface LinhaDoArquivo {
  /** Linha física no arquivo (1 = primeira), a que a pessoa vê ao abri-lo. */
  linha: number;
  celulas: Record<string, string>;
  /** Conteúdo além da última coluna do cabeçalho: as células podem estar deslocadas. */
  deslocada: boolean;
}

export interface ArquivoAberto {
  headers: string[];
  linhas: LinhaDoArquivo[];
  separador: string;
  /** A primeira linha já era dado: os nomes das colunas foram inventados aqui. */
  semCabecalho: boolean;
  /** Letras que já vieram destruídas no arquivo (�). Não há como recuperá-las. */
  acentosPerdidos: boolean;
}

export type Abertura = { ok: true; arquivo: ArquivoAberto } | { ok: false; motivo: string };

const COMO_SALVAR =
  'Abra-o no Excel, use Arquivo › Salvar como › "CSV UTF-8 (delimitado por vírgulas)" e importe o arquivo salvo.';

/** Mínimo de colunas com nome: nome, telefone, valor e vencimento. */
const COLUNAS_NECESSARIAS = 4;

/**
 * Bytes → texto. UTF-8 se for UTF-8 válido; senão Windows-1252, que é como o
 * Excel brasileiro salva "CSV". Ler 1252 como UTF-8 trocava cada acento por �,
 * e o nome corrompido seguia para a mensagem de cobrança.
 */
export function decodificar(bytes: Uint8Array): { ok: true; texto: string } | { ok: false; motivo: string } {
  const comecaCom = (...b: number[]) => b.every((x, i) => bytes[i] === x);
  if (comecaCom(0x50, 0x4b, 0x03, 0x04) || comecaCom(0xd0, 0xcf, 0x11, 0xe0)) {
    return { ok: false, motivo: `Este arquivo é uma planilha do Excel, mesmo com nome de CSV. ${COMO_SALVAR}` };
  }
  if (comecaCom(0xff, 0xfe) || comecaCom(0xfe, 0xff) || bytes.subarray(0, 2000).includes(0)) {
    return { ok: false, motivo: `Este arquivo está num formato de texto que o Atlas ainda não lê (Unicode/UTF-16). ${COMO_SALVAR}` };
  }
  try {
    return { ok: true, texto: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { ok: true, texto: new TextDecoder('windows-1252').decode(bytes) };
  }
}

const contar = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const quebras = (s: string) => contar(s, /\r\n|\n|\r/g);

/** O cabeçalho é, na verdade, a primeira linha de dados? */
function pareceDado(celulas: string[]): boolean {
  const tem = (f: (c: string) => boolean) => celulas.some((c) => f(c.trim()));
  const sinais = [
    tem((c) => validarTelefone(c).ok),
    tem((c) => normalizarData(c, 'dmy') !== null || normalizarData(c, 'mdy') !== null),
    tem((c) => /^(R\$\s*)?[\d.]*\d[.,]\d{2}$/.test(c)),
  ];
  return sinais.filter(Boolean).length >= 2;
}

/** Nomes únicos: repetidos ganham `_1`, `_2`; sem nome mas com conteúdo, "Coluna N". */
function nomearColunas(cabecalho: string[], temConteudo: (i: number) => boolean): (string | null)[] {
  const usados = new Set<string>();
  return cabecalho.map((bruto, i) => {
    const nome = bruto.trim() || (temConteudo(i) ? `Coluna ${i + 1} (sem nome)` : '');
    if (!nome) return null;
    let unico = nome;
    for (let n = 1; usados.has(unico); n++) unico = `${nome}_${n}`;
    usados.add(unico);
    return unico;
  });
}

export function abrirCsv(textoBruto: string): Abertura {
  // `sep=;` é instrução do Excel para si mesmo, não é dado.
  const instrucao = /^\uFEFF?sep=(.)\r?\n/i.exec(textoBruto);
  const texto = instrucao ? textoBruto.slice(instrucao[0].length) : textoBruto.replace(/^\uFEFF/, '');
  if (!texto.trim()) return { ok: false, motivo: 'O arquivo está vazio.' };

  // Sem `skipEmptyLines`: a linha em branco precisa ser contada para que o
  // número mostrado seja o do arquivo.
  const { data, errors, meta } = Papa.parse<string[]>(texto, { delimiter: instrucao?.[1] ?? '' });
  const separador = meta.delimiter;

  const registros: { linha: number; celulas: string[] }[] = [];
  let linhaFisica = instrucao ? 2 : 1;
  for (const celulas of data) {
    registros.push({ linha: linhaFisica, celulas });
    linhaFisica += 1 + celulas.reduce((n, c) => n + quebras(c), 0);
  }

  // Aspas malformadas: daqui em diante não dá para saber onde cada célula
  // termina. Parar é a única saída que não perde título em silêncio.
  const erroDeAspas = errors.find((e) => e.type === 'Quotes');
  const engoliu = registros.find(({ celulas }) =>
    // Uma célula com quebra de linha E o separador repetido não é endereço em
    // duas linhas: são outras linhas da planilha presas entre duas aspas.
    celulas.some((c) => c.split(/\r\n|\n|\r/).slice(1).some((l) => l.split(separador).length >= COLUNAS_NECESSARIAS)),
  );
  if (erroDeAspas || engoliu) {
    const linha = engoliu?.linha ?? registros[erroDeAspas?.row ?? 0]?.linha ?? 1;
    return {
      ok: false,
      motivo:
        `Há uma aspa (") aberta e não fechada perto da linha ${linha}. Ela faria os títulos seguintes ` +
        'sumirem da leitura. Corrija ou apague essa aspa na planilha e importe de novo.',
    };
  }

  const comConteudo = registros.filter((r) => r.celulas.some((c) => c.trim()));
  const primeira = comConteudo[0];
  const preenchidas = (celulas: string[]) => celulas.filter((c) => c.trim()).length;

  if (preenchidas(primeira.celulas) < COLUNAS_NECESSARIAS) {
    const provavel = comConteudo.find((r) => preenchidas(r.celulas) >= COLUNAS_NECESSARIAS);
    return {
      ok: false,
      motivo: provavel
        ? `A linha ${primeira.linha} não tem os nomes das colunas: eles parecem estar na linha ${provavel.linha}. ` +
          `Apague as linhas acima dela na planilha e importe de novo.`
        : `O arquivo precisa ter pelo menos ${COLUNAS_NECESSARIAS} colunas: nome, telefone, valor e vencimento.`,
    };
  }

  const semCabecalho = pareceDado(primeira.celulas);
  const dados = semCabecalho ? comConteudo : comConteudo.slice(1);
  if (dados.length === 0) return { ok: false, motivo: 'O arquivo só tem o cabeçalho, sem nenhum título.' };

  const nomes = semCabecalho
    ? primeira.celulas.map((_, i) => `Coluna ${i + 1}`)
    : nomearColunas(primeira.celulas, (i) => dados.some((r) => (r.celulas[i] ?? '').trim()));

  const linhas = dados.map(({ linha, celulas }) => {
    const porNome: Record<string, string> = {};
    nomes.forEach((n, i) => {
      if (n) porNome[n] = celulas[i] ?? '';
    });
    return { linha, celulas: porNome, deslocada: celulas.slice(nomes.length).some((c) => c.trim()) };
  });

  return {
    ok: true,
    arquivo: {
      headers: nomes.filter((n): n is string => n !== null),
      linhas,
      separador,
      semCabecalho,
      acentosPerdidos: texto.includes('\uFFFD'),
    },
  };
}

/** O separador como a pessoa o conhece. */
export function rotuloDoSeparador(delimiter: string): string {
  return delimiter === ';' ? 'ponto e vírgula (;)'
    : delimiter === '\t' ? 'tab'
    : delimiter === '|' ? 'pipe (|)'
    : 'vírgula (,)';
}
