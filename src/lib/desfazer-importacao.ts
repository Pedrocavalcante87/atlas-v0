// ---------------------------------------------------------------------------
// Desfazer uma importação — as regras puras (PLANEJAMENTO.md §9/#7).
//
// Quem apaga é a função `desfazer_importacao` no banco (migration-04), numa
// transação só, com os títulos do lote travados. Este módulo faz duas coisas
// fora dela, onde os testes alcançam:
//   1. a PRÉVIA do desfazer — o que sai e o que fica, com o valor —, para a
//      confirmação dizer o que vai acontecer antes de acontecer (CLAUDE.md:
//      ação sem volta pede confirmação com o valor);
//   2. ler o relatório que a função devolve, sem inventar número se ele vier
//      torto.
//
// A regra é a mesma nos dois lados: sai só título `aberto` e sem nenhuma
// interação. Pago fica (é dinheiro recebido). Com interação fica (é a prova
// de que a cobrança aconteceu). A prévia pode divergir do que a função faz se
// alguém registrar um envio no meio — e então vale o relatório da função,
// que é o que a tela mostra no fim.
// ---------------------------------------------------------------------------

import type { StatusDoLote } from './lote-importacao';

export interface Soma {
  quantidade: number;
  valor: number;
}

export interface PlanoDoDesfazer {
  /** Sai: `aberto` e sem interação — exatamente como a importação deixou. */
  remover: Soma;
  /** Fica: já pago. */
  pagos: Soma;
  /** Fica: não pago, mas com mensagem enviada, promessa ou sem resposta. */
  emCobranca: Soma;
}

export interface TituloDoLote {
  id: string;
  status: string;
  valor: number | string;
}

const vazia = (): Soma => ({ quantidade: 0, valor: 0 });

function somar(s: Soma, valor: number | string) {
  s.quantidade += 1;
  s.valor += typeof valor === 'number' ? valor : Number(valor);
}

export function planoDoDesfazer(titulos: TituloDoLote[], comHistorico: Set<string>): PlanoDoDesfazer {
  const plano: PlanoDoDesfazer = { remover: vazia(), pagos: vazia(), emCobranca: vazia() };
  for (const t of titulos) {
    if (t.status === 'pago') somar(plano.pagos, t.valor);
    else if (t.status !== 'aberto' || comHistorico.has(t.id)) somar(plano.emCobranca, t.valor);
    else somar(plano.remover, t.valor);
  }
  return plano;
}

/** De quais estados um lote pode ser desfeito. Os mesmos que a função aceita. */
export const STATUS_DESFAZIVEIS: StatusDoLote[] = ['confirmada', 'interrompida'];

export function podeDesfazer(status: StatusDoLote): boolean {
  return STATUS_DESFAZIVEIS.includes(status);
}

/** Por que a função recusou o desfazer, dito para quem está na tela. */
export function motivoNaoDesfaz(status: string | null): { http: number; mensagem: string } {
  switch (status) {
    case null:
      return { http: 404, mensagem: 'Esta importação não existe.' };
    case 'desfeita':
      return { http: 409, mensagem: 'Esta importação já foi desfeita. Nada foi removido de novo.' };
    case 'confirmando':
      return {
        http: 409,
        mensagem: 'Esta importação está sendo gravada agora. Espere terminar para desfazer.',
      };
    case 'previa':
      return {
        http: 409,
        mensagem: 'Esta importação nunca foi confirmada: não há nada na fila para desfazer.',
      };
    default:
      return { http: 409, mensagem: 'Esta importação não pode ser desfeita no estado atual.' };
  }
}

export interface RelatorioDoDesfazer {
  removidos: Soma;
  pagos: Soma;
  emCobranca: Soma;
  clientesRemovidos: number;
}

/**
 * Lê o jsonb que `desfazer_importacao` devolve. Recusa (null) qualquer campo
 * que não seja número finito: o relatório diz quanto dinheiro saiu da fila, e
 * um "R$ 0,00" inventado a partir de um campo ausente seria uma afirmação
 * falsa sobre dinheiro (CLAUDE.md: números de dinheiro nunca são inventados).
 */
export function lerRelatorioDoDesfazer(
  bruto: unknown,
):
  | { tipo: 'desfeita'; relatorio: RelatorioDoDesfazer }
  | { tipo: 'recusada'; status: string | null }
  | { tipo: 'invalido' } {
  if (!bruto || typeof bruto !== 'object') return { tipo: 'invalido' };
  const r = bruto as Record<string, unknown>;
  if (r.resultado === 'nao_encontrada') return { tipo: 'recusada', status: null };
  if (r.resultado === 'status_invalido') {
    return { tipo: 'recusada', status: typeof r.status === 'string' ? r.status : 'desconhecido' };
  }
  if (r.resultado !== 'desfeita') return { tipo: 'invalido' };

  const n = (k: string): number | null => {
    const v = typeof r[k] === 'string' ? Number(r[k]) : r[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const campos = [
    n('removidos'),
    n('valor_removido'),
    n('preservados_pagos'),
    n('valor_preservado_pago'),
    n('preservados_em_cobranca'),
    n('valor_preservado_em_cobranca'),
    n('clientes_removidos'),
  ];
  if (campos.some((c) => c === null)) return { tipo: 'invalido' };
  const [rq, rv, pq, pv, cq, cv, cl] = campos as number[];
  return {
    tipo: 'desfeita',
    relatorio: {
      removidos: { quantidade: rq, valor: rv },
      pagos: { quantidade: pq, valor: pv },
      emCobranca: { quantidade: cq, valor: cv },
      clientesRemovidos: cl,
    },
  };
}

/**
 * O banco ainda não tem a função? O PostgREST responde `PGRST202` para função
 * fora do cache de schema; o Postgres, `42883`. `23514` é o CHECK de status
 * antigo recusando 'desfeita'.
 */
export function faltaMigrationDoDesfazer(codigo: string): boolean {
  return codigo === 'PGRST202' || codigo === '42883' || codigo === '23514';
}

export const MENSAGEM_FALTA_MIGRATION_DESFAZER =
  'O banco ainda não sabe desfazer importações. Rode ' +
  'supabase/migration-04-desfazer-importacao.sql no SQL Editor do Supabase e tente de novo. Nada foi removido.';
