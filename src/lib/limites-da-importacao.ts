// ---------------------------------------------------------------------------
// Até que tamanho de planilha o Atlas importa de uma vez. Fonte única: é daqui
// que saem o que a tela promete antes do envio e o que o servidor recusa.
//
// Linhas, não clientes: cada linha é de um cliente só, então o teto de linhas já
// é o de clientes, e um segundo limite recusaria planilhas que funcionam.
//
// Medido em 2027-01-01 no pior caso (20.000 linhas em aberto, cada uma de um
// cliente, 150 ms por ida ao banco): prévia 39 s, confirmação 49 s, tudo gravado.
//
// O tamanho tem dois tetos por fora, e nenhum dos dois explica nada à pessoa: o
// Next corta em 10 MB o corpo que passa pelo proxy (a rota responde 500 vazio,
// reproduzido), e a Vercel recusa acima de 4,5 MB por padrão (documentação, não
// medido). 4 MB cabe nos dois, com folga para o resto do formulário; a mesma
// planilha de 20.000 linhas e 17 colunas tem 3,5 MB.
// ---------------------------------------------------------------------------

export const MAX_LINHAS = 20_000;
export const MAX_MB = 4;

const numero = (n: number) => n.toLocaleString('pt-BR');

export const LIMITE_DE_LINHAS = `${numero(MAX_LINHAS)} linhas`;

const O_QUE_FAZER =
  'Nada foi importado. Exporte do seu sistema só os títulos em aberto, ou divida por período de vencimento e importe uma parte de cada vez, com o cabeçalho em todas.';

/** Por que este número de linhas não passa, ou null. */
export function excessoDeLinhas(linhas: number): string | null {
  if (linhas <= MAX_LINHAS) return null;
  return `O arquivo tem ${numero(linhas)} linhas e o limite é de ${LIMITE_DE_LINHAS} por importação. ${O_QUE_FAZER}`;
}

/** Por que este tamanho não passa, ou null. */
export function excessoDeTamanho(bytes: number): string | null {
  if (bytes <= MAX_MB * 1_000_000) return null;
  // Para cima: 4,01 MB não pode aparecer como "tem 4 MB e o limite é de 4 MB".
  const mb = numero(Math.ceil(bytes / 100_000) / 10);
  return `O arquivo tem ${mb} MB e o limite é de ${MAX_MB} MB por importação. ${O_QUE_FAZER} Tirar colunas que o Atlas não usa, como observação e endereço, também ajuda.`;
}
