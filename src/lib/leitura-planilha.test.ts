import { describe, expect, it } from 'vitest';
import { abrirCsv, decodificar } from './arquivo-csv';
import { escolherColunas, interpretar, lerRespostas, VERSAO_DA_LEITURA, type Interpretacao } from './leitura-planilha';
import { CASOS, type Caso } from './leitura-planilha.casos';
import type { Mapeamento } from './mapeamento';

function bytesDe(c: Caso): Uint8Array {
  if (c.codificacao === 'xlsx') return new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  return new Uint8Array(Buffer.from(c.conteudo, c.codificacao ?? 'utf8'));
}

function abrir(texto: string) {
  const a = abrirCsv(texto);
  if (!a.ok) throw new Error(a.motivo);
  return a.arquivo;
}

function lida(r: Interpretacao) {
  if (r.tipo !== 'lida') throw new Error(`esperava leitura, veio ${r.tipo}: ${JSON.stringify(r)}`);
  return r;
}

const H = 'Cliente;Telefone;Valor;Vencimento\n';
const ANA = 'Ana Lima;(11) 98765-4321;';
const BETO = 'Beto Souza;(21) 99876-5432;';

/** Lidos/esperados, ou por que parou. É o retrato que não pode piorar calado. */
function desfecho(c: Caso): string {
  const d = decodificar(bytesDe(c));
  if (!d.ok) return 'erro';
  const a = abrirCsv(d.texto);
  if (!a.ok) return 'erro';
  let r = interpretar(a.arquivo);
  let antes = '';
  if (r.tipo === 'colunas' && c.escolha) {
    antes = 'pergunta colunas, ';
    const escolha = a.arquivo.semCabecalho
      ? (Object.fromEntries(Object.keys(c.escolha).map((k, i) => [k, a.arquivo.headers[i]])) as Mapeamento)
      : c.escolha;
    r = interpretar(a.arquivo, { informado: escolha });
  }
  if (r.tipo === 'colunas') return `pergunta ${Object.keys(r.disputas).join()}`;
  if (r.tipo === 'perguntas') return `${antes}pergunta ${r.dataAmbigua ? 'data' : 'situação'}`;
  return `${antes}leu ${r.linhas.length} de ${c.verdade.length}`;
}

// Placeholder repetido entra e é a prévia que avisa (fusoesPorTelefone).
const TELEFONE_PADRAO = 'Número padrão (11) 99999-9999 em vários';

describe('os 63 arquivos da medição de 2026-12-31', () => {
  it.each(CASOS.map((c) => [c.nome, c] as const))('%s: nada lido errado, nada sumido', (nome, c) => {
    const d = decodificar(bytesDe(c));
    if (!d.ok) return expect(d.motivo).toContain('Salvar como');
    const a = abrirCsv(d.texto);
    if (!a.ok) return expect(a.motivo.length).toBeGreaterThan(20);
    const r = interpretar(a.arquivo, { respostas: { ordemData: undefined } });
    if (r.tipo !== 'lida') return;

    if (nome !== TELEFONE_PADRAO) {
      const verdade = c.verdade.map((v) => JSON.stringify(v));
      for (const l of r.linhas) {
        expect(verdade).toContain(JSON.stringify([l.nome, l.telefone, l.valor, l.dataVencimento]));
      }
    }
    // Conservação: cada linha do arquivo está em exatamente um lugar.
    const fora = r.fora.reduce((n, f) => n + f.quantidade, 0);
    expect(r.linhas.length + r.ignoradas.length + fora).toBe(a.arquivo.linhas.length);
  });

  it('o desfecho de cada um', () => {
    expect(Object.fromEntries(CASOS.map((c) => [c.nome, desfecho(c)]))).toMatchInlineSnapshot(`
      {
        ""Cliente" é o código, nome em "Razão Social"": "leu 2 de 2",
        ""Data" (emissão) e "Vcto"": "leu 2 de 2",
        ""Prazo" em dias e "Data Vcto."": "leu 2 de 2",
        "Acentos em Windows-1252": "leu 2 de 2",
        "Ano com dois dígitos (25/10/26)": "leu 0 de 2",
        "Arquivo de vírgula: só algumas linhas com centavos sem aspas": "pergunta data",
        "Arquivo limpo (controle)": "leu 2 de 2",
        "Arquivo vazio": "erro",
        "Aspas aberta e nunca fechada": "erro",
        "Aspas aberta na Observação e nunca fechada": "erro",
        "Cabeçalho com acento (Razão Social)": "leu 2 de 2",
        "Cabeçalho repetido a cada página": "leu 2 de 2",
        "Cabeçalhos desconhecidos": "pergunta colunas, leu 2 de 2",
        "Coluna "Data Pagamento" preenchida": "leu 1 de 1",
        "Crédito com letra e milhar (1.500,00 C)": "leu 1 de 1",
        "DD/MM e MM/DD misturados": "leu 1 de 3",
        "DDD com zero (011) e celular .0": "leu 0 de 2",
        "DDD em coluna separada": "leu 0 de 2",
        "Data com hora (25/10/2026 00:00:00)": "leu 0 de 2",
        "Dois telefones na mesma célula": "leu 2 de 2",
        "Dois títulos reais iguais (NF diferentes)": "leu 3 de 3",
        "Duas colunas chamadas "Valor" (título e em aberto)": "pergunta valor",
        "Débito/crédito com letra (150,00 D / 80,00 C)": "leu 0 de 1",
        "Erro do Excel (#VALOR!, ####)": "leu 1 de 1",
        "Espaço como milhar (1 500,00)": "leu 2 de 2",
        "Espaço como milhar em uma linha, coluna BR": "leu 2 de 2",
        "Excel .xlsx renomeado para .csv": "erro",
        "Formatos BR e US misturados": "leu 2 de 3",
        "Linha em branco no meio (número da linha avisada)": "leu 1 de 1",
        "Milhar e centavos sem aspas em arquivo de vírgula": "leu 0 de 2",
        "Mês por extenso (25/out/2026)": "leu 0 de 2",
        "Mês primeiro, coluna prova": "leu 2 de 2",
        "Mês primeiro, nada prova": "pergunta data",
        "Negativo entre parênteses": "leu 1 de 1",
        "Negativo no fim (150,00-)": "leu 1 de 1",
        "Negativo no fim, coluna sem outra prova": "leu 1 de 1",
        "Negativo no início (-150,00)": "leu 1 de 1",
        "Nome do cliente só na primeira linha do grupo": "leu 2 de 3",
        "Notação científica (5,51199E+12)": "leu 1 de 2",
        "Número de série do Excel (46320)": "leu 0 de 2",
        "Número padrão (11) 99999-9999 em vários": "leu 2 de 0",
        "Parcela dentro do valor (3x 500,00)": "leu 1 de 1",
        "Parcelas pagas junto com abertas (coluna Situação)": "leu 1 de 1",
        "Primeira linha "sep=;" do Excel": "leu 2 de 2",
        "Primeira linha com ; sobrando no fim": "leu 2 de 2",
        "Primeira linha de dados mais curta": "leu 2 de 2",
        "Quatro casas decimais (1500,0000)": "leu 2 de 2",
        "Quatro casas em coluna que prova BR": "leu 2 de 2",
        "Sem cabeçalho nenhum": "pergunta colunas, leu 2 de 2",
        "Separado por barra vertical": "leu 2 de 2",
        "Separado por tabulação": "leu 2 de 2",
        "Separador sobrando no nome desloca as colunas": "leu 1 de 2",
        "Subtotais e total geral no meio": "leu 2 de 2",
        "Só cabeçalho": "erro",
        "Telefone ausente em um cliente": "leu 1 de 2",
        "Texto depois do valor (150,00 + juros)": "leu 1 de 2",
        "Três casas decimais (1500,000)": "leu 2 de 2",
        "Título antes do cabeçalho, com separadores": "erro",
        "Título do relatório antes do cabeçalho": "erro",
        "UTF-16 ("Texto Unicode" do Excel)": "erro",
        "Uma data que não existe (31/11/2026)": "leu 1 de 1",
        "Valor original e Saldo (pagamento parcial)": "pergunta valor",
        "Vírgula decimal sem aspas em arquivo de vírgula": "leu 0 de 2",
      }
    `);
  });
});

describe('abrirCsv', () => {
  it('conta linhas físicas: em branco e célula com quebra de linha', () => {
    const a = abrir(`${H}\n"Ana\nLima";(11) 98765-4321;10,00;25/10/2026\n${BETO}20,00;25/10/2026\n`);
    expect(a.linhas.map((l) => l.linha)).toEqual([3, 5]);
  });
  it('endereço em duas linhas dentro de aspas não é aspa perdida', () => {
    expect(abrirCsv(`Cliente;Telefone;Valor;Vencimento;End\n${ANA}10,00;25/10/2026;"Rua A; 10\nCentro; SP"\n`).ok).toBe(true);
  });
  it('aspa fechada por acaso bem adiante ainda é detectada', () => {
    const a = abrirCsv(`Cliente;Telefone;Valor;Vencimento;Obs\n${ANA}10,00;25/10/2026;"cano\n${BETO}20,00;25/10/2026;x"\n`);
    expect(a.ok).toBe(false);
  });
  it('sem cabeçalho, a primeira linha continua sendo um título', () => {
    const a = abrir(`${ANA}10,00;25/10/2026\n${BETO}20,00;26/10/2026\n`);
    expect(a.semCabecalho).toBe(true);
    expect(a.linhas).toHaveLength(2);
  });
  it('avisa quando os acentos já vieram destruídos', () => {
    expect(abrir(`${H}Jos\uFFFD;(11) 98765-4321;10,00;25/10/2026\n`).acentosPerdidos).toBe(true);
  });
});

describe('colunas em disputa', () => {
  const dois = `Cliente;Telefone;Valor;Saldo;Vencimento\n${ANA}100,00;40,00;25/10/2026\n`;
  const M: Mapeamento = { nome: 'Cliente', telefone: 'Telefone', valor: 'Valor', data_vencimento: 'Vencimento' };

  it('não pergunta se as duas colunas concordam em todas as linhas', () => {
    const a = abrir(dois.replace('40,00', '100,00'));
    expect(escolherColunas(a).disputas).toEqual({});
  });
  it('escolha lembrada de antes desta pergunta não a dispensa; a nova, sim', () => {
    const a = abrir(dois);
    expect(interpretar(a, { lembrado: { mapeamento: M, versao: 1 } }).tipo).toBe('colunas');
    const r = lida(interpretar(a, { lembrado: { mapeamento: { ...M, valor: 'Saldo' }, versao: VERSAO_DA_LEITURA } }));
    expect(r.linhas[0].valor).toBe(40);
  });
  it('valor pago, juros e parcela não disputam com o valor devido', () => {
    const a = abrir(`Cliente;Telefone;Parcela;Valor;Valor Pago;Juros;Vencimento\n${ANA}1;100,00;0,00;3,00;25/10/2026\n`);
    expect(escolherColunas(a).disputas).toEqual({});
  });
  it('planilha sem cabeçalho não usa escolha lembrada de outra planilha', () => {
    const a = abrir(`${ANA}10,00;25/10/2026\n`);
    const lembrado = { nome: 'Coluna 1', telefone: 'Coluna 2', valor: 'Coluna 3', data_vencimento: 'Coluna 4' };
    expect(interpretar(a, { lembrado: { mapeamento: lembrado, versao: VERSAO_DA_LEITURA } }).tipo).toBe('colunas');
  });
});

it('lerRespostas descarta o que não reconhece', () => {
  expect(lerRespostas({ situacoes: { a: 'fora', b: 'talvez' }, ordemData: 'ymd', concluidas: 'sim' })).toEqual({
    situacoes: { a: 'fora' },
    concluidas: false,
  });
  expect(lerRespostas(null)).toEqual({ situacoes: {}, concluidas: false });
});

describe('perguntas', () => {
  it('data que muda com a ordem pede resposta, e a resposta vale', () => {
    const a = abrir(`${H}${ANA}10,00;10/05/2026\n`);
    expect(interpretar(a)).toMatchObject({ tipo: 'perguntas', dataAmbigua: '10/05/2026' });
    expect(lida(interpretar(a, { respostas: { ordemData: 'mdy' } })).linhas[0].dataVencimento).toBe('2026-10-05');
    expect(lida(interpretar(a, { respostas: { ordemData: 'dmy' } })).linhas[0].dataVencimento).toBe('2026-05-10');
  });
  it('a prova da coluna vence a resposta', () => {
    const a = abrir(`${H}${ANA}10,00;10/05/2026\n${BETO}10,00;25/05/2026\n`);
    expect(lida(interpretar(a, { respostas: { ordemData: 'mdy' } })).linhas[0].dataVencimento).toBe('2026-05-10');
  });
  it('07/07 é a mesma data nas duas ordens: não pergunta', () => {
    expect(interpretar(abrir(`${H}${ANA}10,00;07/07/2026\n`)).tipo).toBe('lida');
  });

  const comObs = `Cliente;Telefone;Valor;Vencimento;Pagou?\n${ANA}10,00;25/10/2026;falta 200\n${BETO}20,00;25/10/2026;\n`;
  it('situação desconhecida vira pergunta, e texto novo pergunta mesmo com respostas lembradas', () => {
    const a = abrir(comObs);
    const esperado = { tipo: 'perguntas', situacoes: [{ chave: 'falta 200', quantidade: 1 }] };
    expect(interpretar(a)).toMatchObject(esperado);
    expect(interpretar(a, { respostas: { situacoes: { outra: 'aberto' } } })).toMatchObject(esperado);
  });
  it('responde: fica fora, ainda deve, ou recusa o que sobrou', () => {
    const a = abrir(comObs);
    expect(lida(interpretar(a, { respostas: { situacoes: { 'falta 200': 'fora' } } })).fora[0].quantidade).toBe(1);
    expect(lida(interpretar(a, { respostas: { situacoes: { 'falta 200': 'aberto' } } })).linhas).toHaveLength(2);
    expect(lida(interpretar(a, { respostas: { concluidas: true } })).ignoradas[0].motivo).toContain('Situação não reconhecida');
  });
});
