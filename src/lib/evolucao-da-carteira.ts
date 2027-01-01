// ---------------------------------------------------------------------------
// Quanto estava em aberto, e quanto já tinha vencido, no fim de cada dia.
//
// O Atlas não grava uma foto diária do saldo: a série é refeita a partir dos
// títulos que existem agora (`criado_em`, `resolvido_em`). Isso só é verdade
// nos dias em que nada foi apagado depois, porque título apagado some também
// do passado, e o gráfico mostraria uma dívida menor do que a que existia.
//
// Por isso a série começa no primeiro dia que dá para PROVAR (`inicioProvavel`)
// e, sem dias bastantes, não há gráfico: a tela diz que o histórico está
// começando. Nunca uma estimativa. São três os caminhos que apagam título:
//
//   Limpar tudo        não sobra nada mais antigo: o título mais velho que
//                      existe hoje já é posterior.
//   Limpar pagos       todo título marcado como pago deixa uma interação, e a
//                      trilha não se apaga (migration-06): ela fica com
//                      `titulo_id` nulo. Do dia do pagamento em diante aquele
//                      título já não contava.
//   Desfazer importação  o lote guarda a hora em `desfeita_em`.
//
// Antes da migration-06 as limpezas levavam o histórico junto, sem deixar
// pista. Nenhum dia anterior a ela entra.
//
// Domínio puro, sem I/O. Quem lê é components/EvolucaoDaCarteira.tsx.
// ---------------------------------------------------------------------------

import { dataLocalISO, diasEntre, somarDias } from './fuso';
import { instanteDoBanco } from './format';

/** O dia em que a trilha passou a ser somente inserção (migration-06). */
export const TRILHA_IMUTAVEL_DESDE = '2026-12-16';
export const MAXIMO_DE_DIAS = 90;
/** Com dois pontos qualquer par de números vira "tendência". */
export const MINIMO_DE_DIAS = 3;

export interface TituloDaEvolucao {
  valor: number;
  data_vencimento: string;
  criado_em: string;
  /** Só em título pago. */
  resolvido_em: string | null;
  status: string;
}

export interface Apagamentos {
  /** Pagamento mais recente de um título que já foi apagado (`resultado_em`). */
  ultimoPagoApagado: string | null;
  /** `desfeita_em` mais recente. */
  ultimaImportacaoDesfeita: string | null;
}

export interface DiaDaCarteira {
  dia: string;
  emAberto: number;
  vencido: number;
}

const diaDe = (instante: string) => dataLocalISO(instanteDoBanco(instante));

/** Primeiro dia cujo saldo dá para provar, ou null se não há título nenhum. */
export function inicioProvavel(
  titulos: TituloDaEvolucao[],
  apagamentos: Apagamentos,
  hoje: string,
): string | null {
  if (titulos.length === 0) return null;
  const maisAntigo = titulos.map((t) => diaDe(t.criado_em)).sort()[0];
  return [
    maisAntigo,
    TRILHA_IMUTAVEL_DESDE,
    somarDias(hoje, -(MAXIMO_DE_DIAS - 1)),
    apagamentos.ultimoPagoApagado && diaDe(apagamentos.ultimoPagoApagado),
    apagamentos.ultimaImportacaoDesfeita && diaDe(apagamentos.ultimaImportacaoDesfeita),
  ]
    .filter((d): d is string => !!d)
    .sort()
    .pop()!;
}

/**
 * Um item por dia, do primeiro provável até hoje. O último é o "Em aberto" da
 * tela. Vazio quando o histórico ainda é curto demais.
 *
 * @param titulos TODOS os títulos do banco, pagos e não pagos.
 */
export function evolucaoDaCarteira(
  titulos: TituloDaEvolucao[],
  apagamentos: Apagamentos,
  hoje: string,
): DiaDaCarteira[] {
  const inicio = inicioProvavel(titulos, apagamentos, hoje);
  if (!inicio) return [];
  const n = diasEntre(inicio, hoje) + 1;
  if (n < MINIMO_DE_DIAS) return [];

  // Soma de diferenças: cada título entra num dia e sai em outro, e a passada
  // final acumula. Percorrer todo título em todo dia seria 90 vezes mais conta.
  const aberto = new Array<number>(n + 1).fill(0);
  const vencido = new Array<number>(n + 1).fill(0);
  const indice = (dia: string) => Math.min(n, Math.max(0, diasEntre(inicio, dia)));

  for (const t of titulos) {
    // Pago sem data de pagamento é anterior ao registro dela (migration-01) e,
    // portanto, ao início da série.
    if (t.status === 'pago' && !t.resolvido_em) continue;
    const centavos = Math.round(Number(t.valor) * 100);
    const entra = indice(diaDe(t.criado_em));
    const sai = t.status === 'pago' ? indice(diaDe(t.resolvido_em!)) : n;
    if (sai <= entra) continue;
    aberto[entra] += centavos;
    aberto[sai] -= centavos;
    // Vence no dia D, atrasado a partir de D+1 (diasAtraso > 0).
    const atrasa = Math.max(entra, indice(somarDias(t.data_vencimento, 1)));
    if (atrasa < sai) {
      vencido[atrasa] += centavos;
      vencido[sai] -= centavos;
    }
  }

  let a = 0;
  let v = 0;
  return Array.from({ length: n }, (_, i) => {
    a += aberto[i];
    v += vencido[i];
    return { dia: somarDias(inicio, i), emAberto: a / 100, vencido: v / 100 };
  });
}
