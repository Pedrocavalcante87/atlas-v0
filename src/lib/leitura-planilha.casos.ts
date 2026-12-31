// Os 63 arquivos da medição de 2026-12-31, com o que uma pessoa cuidadosa leria
// em cada um. Fictícios. `verdade`: [nome, telefone, valor, vencimento].
export interface Caso {
  nome: string;
  conteudo: string;
  /** Codificação do arquivo quando não é UTF-8. */
  codificacao?: 'latin1' | 'utf16le' | 'xlsx';
  verdade: [string, string, number, string][];
  /** Colunas que a pessoa escolheria se a tela perguntasse. */
  escolha?: Record<'nome' | 'telefone' | 'valor' | 'data_vencimento', string>;
}

export const CASOS: Caso[] = [
  {
    nome: "Arquivo limpo (controle)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Separado por tabulação",
    conteudo: "Cliente\tTelefone\tValor\tVencimento\nAna Lima\t(11) 98765-4321\t1.500,00\t25/10/2026\nBeto Souza\t(21) 99876-5432\t2.350,90\t03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Separado por barra vertical",
    conteudo: "Cliente|Telefone|Valor|Vencimento\nAna Lima|(11) 98765-4321|1.500,00|25/10/2026\nBeto Souza|(21) 99876-5432|2.350,90|03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Primeira linha \"sep=;\" do Excel",
    conteudo: "sep=;\nCliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Título do relatório antes do cabeçalho",
    conteudo: "Relatório de Contas a Receber\nEmpresa: Loja Modelo LTDA\nPeríodo: 01/10/2026 a 31/12/2026\n\nCliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Título antes do cabeçalho, com separadores",
    conteudo: "Contas a Receber;;;\nEmissão: 31/12/2026;;;\n;;;\nCliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Subtotais e total geral no meio",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nSubtotal;;1.500,00;\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\nTotal geral;;3.850,90;\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Cabeçalho repetido a cada página",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nPágina 2;;;\nCliente;Telefone;Valor;Vencimento\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Nome do cliente só na primeira linha do grupo",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\n;;300,00;25/11/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"],["Ana Lima","5511987654321",300,"2026-11-25"]],
  },
  {
    nome: "Sem cabeçalho nenhum",
    conteudo: "Ana Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
    escolha: {"nome":"Ana Lima","telefone":"(11) 98765-4321","valor":"1.500,00","data_vencimento":"25/10/2026"},
  },
  {
    nome: "Primeira linha de dados mais curta",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nCarteira 01\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Aspas aberta e nunca fechada",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\n\"Bar do Zé;(21) 99876-5432;200,00;03/11/2026\nCasa Conceição;(11) 3322-1100;400,00;04/11/2026\nDavi Rocha;(31) 98888-7777;500,00;05/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Bar do Zé","5521998765432",200,"2026-11-03"],["Casa Conceição","551133221100",400,"2026-11-04"],["Davi Rocha","5531988887777",500,"2026-11-05"]],
  },
  {
    nome: "Vírgula decimal sem aspas em arquivo de vírgula",
    conteudo: "Cliente,Telefone,Vencimento,Valor\nAna Lima,(11) 98765-4321,25/10/2026,1500,75\nBeto Souza,(21) 99876-5432,03/11/2026,2350,90\n",
    verdade: [["Ana Lima","5511987654321",1500.75,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Milhar e centavos sem aspas em arquivo de vírgula",
    conteudo: "Cliente,Telefone,Vencimento,Valor\nAna Lima,(11) 98765-4321,25/10/2026,1500,75\nBeto Souza,(21) 99876-5432,03/11/2026,2.350,90\n",
    verdade: [["Ana Lima","5511987654321",1500.75,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Separador sobrando no nome desloca as colunas",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto; Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Acentos em Windows-1252",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nCasa Conceição;(11) 3322-1100;400,00;04/11/2026\n",
    codificacao: 'latin1',
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Casa Conceição","551133221100",400,"2026-11-04"]],
  },
  {
    nome: "UTF-16 (\"Texto Unicode\" do Excel)",
    conteudo: "\uFEFFCliente\tTelefone\tValor\tVencimento\nAna Lima\t(11) 98765-4321\t1.500,00\t25/10/2026\nBeto Souza\t(21) 99876-5432\t2.350,90\t03/11/2026\n",
    codificacao: 'utf16le',
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Excel .xlsx renomeado para .csv",
    conteudo: "",
    codificacao: 'xlsx',
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Cabeçalhos desconhecidos",
    conteudo: "Fulano;Zap;Quanto;Quando\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
    escolha: {"nome":"Fulano","telefone":"Zap","valor":"Quanto","data_vencimento":"Quando"},
  },
  {
    nome: "Cabeçalho com acento (Razão Social)",
    conteudo: "Código;Razão Social;Telefone;Valor;Vencimento\n1;Ana Lima;(11) 98765-4321;1.500,00;25/10/2026\n2;Beto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
    escolha: {"nome":"Razão Social","telefone":"Telefone","valor":"Valor","data_vencimento":"Vencimento"},
  },
  {
    nome: "\"Cliente\" é o código, nome em \"Razão Social\"",
    conteudo: "Cliente;Razão Social;Telefone;Valor;Vencimento\n1001;Ana Lima;(11) 98765-4321;1.500,00;25/10/2026\n1002;Beto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Valor original e Saldo (pagamento parcial)",
    conteudo: "Cliente;Telefone;Valor;Saldo;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;200,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",200,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Duas colunas chamadas \"Valor\" (título e em aberto)",
    conteudo: "Cliente;Telefone;Valor;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;200,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",200,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "\"Data\" (emissão) e \"Vcto\"",
    conteudo: "Cliente;Telefone;Data;Vcto;Valor\nAna Lima;(11) 98765-4321;25/09/2026;25/10/2026;1.500,00\nBeto Souza;(21) 99876-5432;03/10/2026;03/11/2026;2.350,90\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "\"Prazo\" em dias e \"Data Vcto.\"",
    conteudo: "Cliente;Telefone;Prazo;Data Vcto.;Valor\nAna Lima;(11) 98765-4321;30;25/10/2026;1.500,00\nBeto Souza;(21) 99876-5432;30;03/11/2026;2.350,90\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Parcelas pagas junto com abertas (coluna Situação)",
    conteudo: "Cliente;Telefone;Valor;Vencimento;Situação\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026;Em aberto\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026;PAGO\nDavi Rocha;(31) 98888-7777;900,00;05/11/2026;Cancelado\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"]],
  },
  {
    nome: "Coluna \"Data Pagamento\" preenchida",
    conteudo: "Cliente;Telefone;Valor;Vencimento;Data Pagamento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026;\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026;05/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"]],
  },
  {
    nome: "Dois títulos reais iguais (NF diferentes)",
    conteudo: "Cliente;Telefone;NF;Valor;Vencimento\nAna Lima;(11) 98765-4321;101;1.500,00;25/10/2026\nAna Lima;(11) 98765-4321;102;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;103;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Formatos BR e US misturados",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2,350.90;03/11/2026\nDavi Rocha;(31) 98888-7777;1.500;05/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"],["Davi Rocha","5531988887777",1500,"2026-11-05"]],
  },
  {
    nome: "Negativo no início (-150,00)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;-150,00;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"]],
  },
  {
    nome: "Negativo no fim (150,00-)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;150,00-;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"]],
  },
  {
    nome: "Negativo entre parênteses",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;(150,00);03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"]],
  },
  {
    nome: "Débito/crédito com letra (150,00 D / 80,00 C)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;150,00 D;25/10/2026\nBeto Souza;(21) 99876-5432;80,00 C;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",150,"2026-10-25"]],
  },
  {
    nome: "Espaço como milhar (1 500,00)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1 500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2 350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Quatro casas decimais (1500,0000)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1500,0000;25/10/2026\nBeto Souza;(21) 99876-5432;2350,9000;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Três casas decimais (1500,000)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1500,000;25/10/2026\nBeto Souza;(21) 99876-5432;2350,900;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Texto depois do valor (150,00 + juros)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;150,00 + juros;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",150,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Parcela dentro do valor (3x 500,00)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;3x 500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Erro do Excel (#VALOR!, ####)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;#VALOR!;25/10/2026\nBeto Souza;(21) 99876-5432;########;03/11/2026\nDavi Rocha;(31) 98888-7777;900,00;05/11/2026\n",
    verdade: [["Davi Rocha","5531988887777",900,"2026-11-05"]],
  },
  {
    nome: "Data com hora (25/10/2026 00:00:00)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026 00:00:00\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026 00:00:00\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Ano com dois dígitos (25/10/26)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/26\nBeto Souza;(21) 99876-5432;2.350,90;03/11/26\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Mês por extenso (25/out/2026)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/out/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/nov/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Número de série do Excel (46320)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;46320\nBeto Souza;(21) 99876-5432;2.350,90;46329\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Mês primeiro, coluna prova",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;10/25/2026\nBeto Souza;(21) 99876-5432;2.350,90;11/03/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Mês primeiro, nada prova",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;10/05/2026\nBeto Souza;(21) 99876-5432;2.350,90;11/03/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-05"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "DD/MM e MM/DD misturados",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;11/25/2026\nDavi Rocha;(31) 98888-7777;900,00;05/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-25"],["Davi Rocha","5531988887777",900,"2026-11-05"]],
  },
  {
    nome: "Uma data que não existe (31/11/2026)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;31/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"]],
  },
  {
    nome: "Telefone ausente em um cliente",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Notação científica (5,51199E+12)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;5,51199E+12;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Dois telefones na mesma célula",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321 / (11) 3322-1100;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "DDD com zero (011) e celular .0",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(011) 98765-4321;1.500,00;25/10/2026\nBeto Souza;21998765432.0;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "DDD em coluna separada",
    conteudo: "Cliente;DDD;Telefone;Valor;Vencimento\nAna Lima;11;98765-4321;1.500,00;25/10/2026\nBeto Souza;21;99876-5432;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Número padrão (11) 99999-9999 em vários",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 99999-9999;1.500,00;25/10/2026\nBeto Souza;(11) 99999-9999;2.350,90;03/11/2026\n",
    verdade: [],
  },
  {
    nome: "Aspas aberta na Observação e nunca fechada",
    conteudo: "Cliente;Telefone;Valor;Vencimento;Obs\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026;\"cano 3/4 pol\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026;\nCasa Lar;(11) 3322-1100;400,00;04/11/2026;\nDavi Rocha;(31) 98888-7777;500,00;05/11/2026;\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"],["Casa Lar","551133221100",400,"2026-11-04"],["Davi Rocha","5531988887777",500,"2026-11-05"]],
  },
  {
    nome: "Arquivo de vírgula: só algumas linhas com centavos sem aspas",
    conteudo: "Cliente,Telefone,Vencimento,Valor\nCasa Lar,(11) 3322-1100,04/11/2026,400\nAna Lima,(11) 98765-4321,25/10/2026,1500,75\n",
    verdade: [["Casa Lar","551133221100",400,"2026-11-04"],["Ana Lima","5511987654321",1500.75,"2026-10-25"]],
  },
  {
    nome: "Negativo no fim, coluna sem outra prova",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1500;25/10/2026\nBeto Souza;(21) 99876-5432;150,00-;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"]],
  },
  {
    nome: "Crédito com letra e milhar (1.500,00 C)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2.350,90 C;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"]],
  },
  {
    nome: "Espaço como milhar em uma linha, coluna BR",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2 350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Quatro casas em coluna que prova BR",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\nBeto Souza;(21) 99876-5432;2350,9000;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
  {
    nome: "Linha em branco no meio (número da linha avisada)",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026\n\n\nBeto Souza;;2.350,90;03/11/2026\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"]],
  },
  {
    nome: "Arquivo vazio",
    conteudo: "",
    verdade: [],
  },
  {
    nome: "Só cabeçalho",
    conteudo: "Cliente;Telefone;Valor;Vencimento\n",
    verdade: [],
  },
  {
    nome: "Primeira linha com ; sobrando no fim",
    conteudo: "Cliente;Telefone;Valor;Vencimento\nAna Lima;(11) 98765-4321;1.500,00;25/10/2026;\nBeto Souza;(21) 99876-5432;2.350,90;03/11/2026;\n",
    verdade: [["Ana Lima","5511987654321",1500,"2026-10-25"],["Beto Souza","5521998765432",2350.9,"2026-11-03"]],
  },
];
