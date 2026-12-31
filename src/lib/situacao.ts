// ---------------------------------------------------------------------------
// O que a planilha diz sobre cada título já ter sido pago.
//
// Exportação de ERP traz o histórico inteiro, com pagos e cancelados ao lado
// dos abertos. Sem ler essa coluna, a importação cobrava quem já pagou — é o
// erro mais caro que a leitura pode cometer, porque chega ao cliente.
//
// Regra: texto conhecido decide; texto desconhecido vira PERGUNTA. Nunca
// presumimos "em aberto" para uma palavra que não entendemos.
// ---------------------------------------------------------------------------

import { chaveDoCabecalho, normalizarData, normalizarValor, semAcento, type ConvencaoNumerica } from './csv-import';

export type RespostaDeSituacao = 'aberto' | 'fora';

export interface ColunasDeSituacao {
  /** "Situação", "Status": o texto diz o estado. */
  status: string[];
  /** "Pago?", "Quitado": sim/não — ou, em alguns ERPs, o valor já pago. */
  simNao: string[];
  dataDePagamento: string[];
  valorPago: string[];
}

export type Situacao =
  | { tipo: 'aberto' }
  | { tipo: 'fora'; motivo: string }
  /** `chave` agrupa textos iguais, e é ela que a resposta da pessoa referencia. */
  | { tipo: 'pergunta'; chave: string; texto: string };

const PARTICIPIO = '(?:pag|quitad|recebid|baixad|liquidad)[oa]s?';

export function acharColunasDeSituacao(headers: string[]): ColunasDeSituacao {
  const com = (re: RegExp) => headers.filter((h) => re.test(chaveDoCabecalho(h)));
  return {
    status: com(/^(situacao|status|sit)(_|$)/),
    simNao: com(new RegExp(`^(foi_|ja_)?(${PARTICIPIO}|pagou|cancelad[oa])$`)),
    dataDePagamento: com(
      /^((data|dt)_(de_|do_|da_)?(pagamento|pagto|pgto|baixa|recebimento|quitacao|liquidacao|cancelamento)|(pago|recebido|baixado)_em)$/,
    ),
    valorPago: com(/^(valor|vl|vlr|total)_(ja_)?(pago|recebido|baixado)$/),
  };
}

/** A coluna de valor já é o que falta pagar? Então pagamento parcial não a altera. */
export function ehColunaDeSaldo(header: string): boolean {
  return /(^|_)(saldo|aberto|devedor|restante|pendente|a_receber|a_pagar)(_|$)/.test(chaveDoCabecalho(header));
}

const PARCIAL = /\bparcial|\bem parte\b/;
const ABERTO =
  /^(titulo )?(em )?abert[oa]$|^a vencer$|^vencid[oa]$|^vence hoje$|^atrasad[oa]$|^em atraso$|^pendente$|^a receber$|^inadimplente$|^nao (pag|recebid|quitad|liquidad|baixad)[oa]$/;
const FORA = new RegExp(
  `^(${PARTICIPIO}|pg|pgo|cancelad[oa]|estornad[oa]|estorno|devolucao|devolvid[oa]|anulad[oa]|excluid[oa])` +
    '( (no |em |via )?(pix|boleto|cartao|dinheiro|deposito))?$',
);
const SIM = /^(s|sim|ok|x)$/;
const NAO = /^(n|nao|-)$/;

function lerTexto(texto: string, simNao: boolean, valorEhSaldo: boolean): Situacao {
  const chave = semAcento(texto).replace(/[.!?]+$/, '');
  if (PARCIAL.test(chave)) return valorEhSaldo ? { tipo: 'aberto' } : { tipo: 'pergunta', chave, texto };
  if (ABERTO.test(chave) || (simNao && NAO.test(chave))) return { tipo: 'aberto' };
  if (FORA.test(chave)) return { tipo: 'fora', motivo: texto };
  if (simNao && SIM.test(chave)) return { tipo: 'fora', motivo: 'Pago' };
  return { tipo: 'pergunta', chave, texto };
}

/** Chave da pergunta sobre linhas com pagamento parcial e sem coluna de saldo. */
const CHAVE_PARCIAL = 'recebeu uma parte';

/**
 * A situação de uma linha, juntando tudo que a planilha diz sobre pagamento.
 * Prova de que foi pago em qualquer coluna vence; dúvida em qualquer coluna
 * vence "em aberto". Só fica em aberto quem nenhuma coluna contradiz.
 */
export function situacaoDaLinha(
  celulas: Record<string, string>,
  colunas: ColunasDeSituacao,
  valor: { coluna: string; lido: number; convencao: ConvencaoNumerica | null },
  respostas: Record<string, RespostaDeSituacao> = {},
): Situacao {
  const valorEhSaldo = ehColunaDeSaldo(valor.coluna);
  const cel = (h: string) => (celulas[h] ?? '').trim();
  const lidas: Situacao[] = [];

  const porValorPago = (texto: string) => {
    const pago = normalizarValor(texto, valor.convencao);
    if (!(pago > 0) || valorEhSaldo) return;
    if (pago >= valor.lido) lidas.push({ tipo: 'fora', motivo: 'Pago' });
    else lidas.push({ tipo: 'pergunta', chave: CHAVE_PARCIAL, texto: 'Já recebeu uma parte do valor' });
  };

  for (const h of colunas.status) if (cel(h)) lidas.push(lerTexto(cel(h), false, valorEhSaldo));
  for (const h of colunas.simNao) {
    const t = cel(h);
    if (!t) continue;
    // "Pago" pode ser uma coluna de dinheiro (é assim no Omie) ou de data.
    if (/^(R\$\s*)?[\d.,]+$/.test(t)) porValorPago(t);
    else if (normalizarData(t)) lidas.push({ tipo: 'fora', motivo: 'Pago' });
    else {
      const s = lerTexto(t, true, valorEhSaldo);
      lidas.push(/^cancelad/.test(chaveDoCabecalho(h)) && s.tipo === 'fora' ? { ...s, motivo: 'Cancelado' } : s);
    }
  }
  for (const h of colunas.valorPago) if (cel(h)) porValorPago(cel(h));

  // Data de pagamento só decide se nada mais falou do assunto: pagamento
  // parcial também tem data, e com saldo ainda a receber.
  if (lidas.length === 0) {
    const temData = colunas.dataDePagamento.some((h) => /\d/.test(cel(h)) && !/^[0/.\-\s:]+$/.test(cel(h)));
    if (temData && !(valorEhSaldo && valor.lido > 0)) lidas.push({ tipo: 'fora', motivo: 'Com data de pagamento' });
  }

  const resolvidas = lidas.map((s): Situacao => {
    if (s.tipo !== 'pergunta' || !Object.hasOwn(respostas, s.chave)) return s;
    return respostas[s.chave] === 'fora' ? { tipo: 'fora', motivo: s.texto } : { tipo: 'aberto' };
  });
  return (
    resolvidas.find((s) => s.tipo === 'fora') ??
    resolvidas.find((s) => s.tipo === 'pergunta') ?? { tipo: 'aberto' }
  );
}
