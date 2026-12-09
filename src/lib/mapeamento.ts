// ---------------------------------------------------------------------------
// Mapeamento de colunas — qual coluna do arquivo é nome, telefone, valor e
// vencimento. PLANEJAMENTO.md §5.1: antes, cabeçalho que nenhum alias
// reconhecia terminava em HTTP 400, sem saída. Agora a pessoa escolhe, e a
// escolha confirmada é lembrada para a próxima vez que o mesmo formato chegar.
//
// Ordem de quem decide, da mais forte para a mais fraca:
//   1. a escolha que a pessoa acabou de fazer na tela (`informado`);
//   2. a escolha confirmada da última vez que este cabeçalho apareceu
//      (`lembrado`) — vence os aliases, porque foi um humano que confirmou;
//   3. os aliases de `COLUMN_ALIASES` (`automatico`).
// Se nenhum completa os quatro campos, a prévia pede o mapeamento.
//
// O mapeamento só diz QUAL coluna é qual. Quem converte a célula em número ou
// data continua sendo o parser determinístico (§9, barreira #1).
// ---------------------------------------------------------------------------

import { normalizarHeader } from './csv-import';

export const CAMPOS = ['nome', 'telefone', 'valor', 'data_vencimento'] as const;
export type Campo = (typeof CAMPOS)[number];
export type Mapeamento = Record<Campo, string>;
export type OrigemDoMapeamento = 'informado' | 'lembrado' | 'automatico';

export const ROTULO_DO_CAMPO: Record<Campo, string> = {
  nome: 'Nome do cliente',
  telefone: 'Telefone (WhatsApp)',
  valor: 'Valor em aberto',
  data_vencimento: 'Vencimento',
};

/**
 * Identidade de um formato de arquivo: o conjunto dos cabeçalhos, normalizados
 * e em ordem alfabética. Ordem das colunas não muda o significado de cada uma,
 * então não muda a assinatura; uma coluna a mais ou a menos muda — é outro
 * layout, e o mapeamento lembrado pode não valer mais.
 */
export function assinaturaDoCabecalho(headers: string[]): string {
  return [...new Set(headers.map(normalizarHeader))].sort().join('|');
}

/**
 * Valida um mapeamento vindo de fora (a tela, ou um lote antigo) contra os
 * cabeçalhos reais do arquivo. Toda coluna precisa existir e nenhuma pode
 * servir a dois campos — telefone e valor lidos da mesma coluna seria um
 * número de telefone virando dinheiro.
 */
export function validarMapeamento(
  entrada: unknown,
  headers: string[],
): { ok: true; mapeamento: Mapeamento } | { ok: false; motivo: string } {
  if (!entrada || typeof entrada !== 'object') {
    return { ok: false, motivo: 'Mapeamento de colunas ausente ou em formato inválido.' };
  }
  const m = entrada as Record<string, unknown>;
  const existentes = new Set(headers);
  const resultado = {} as Mapeamento;
  const usadas = new Map<string, Campo>();

  for (const campo of CAMPOS) {
    const coluna = m[campo];
    if (typeof coluna !== 'string' || coluna === '') {
      return { ok: false, motivo: `Escolha a coluna de ${ROTULO_DO_CAMPO[campo].toLowerCase()}.` };
    }
    if (!existentes.has(coluna)) {
      return { ok: false, motivo: `A coluna "${coluna}" não existe neste arquivo.` };
    }
    const outro = usadas.get(coluna);
    if (outro) {
      return {
        ok: false,
        motivo:
          `A coluna "${coluna}" foi escolhida para ${ROTULO_DO_CAMPO[outro].toLowerCase()} e para ` +
          `${ROTULO_DO_CAMPO[campo].toLowerCase()}. Cada campo precisa de uma coluna diferente.`,
      };
    }
    usadas.set(coluna, campo);
    resultado[campo] = coluna;
  }
  return { ok: true, mapeamento: resultado };
}

/** O mapeamento parcial dos aliases está completo? */
export function mapeamentoCompleto(parcial: Record<string, string | null>): Mapeamento | null {
  for (const campo of CAMPOS) if (!parcial[campo]) return null;
  return parcial as Mapeamento;
}

/**
 * Até `n` valores não vazios de cada coluna, para a pessoa reconhecer a coluna
 * pelo conteúdo e não só pelo nome — `VL_DOC` sozinho não diz se é valor
 * original ou saldo, e `12/03/2026` ao lado resolve na hora.
 */
export function amostrasPorColuna(
  rows: Record<string, string>[],
  headers: string[],
  n = 3,
): Record<string, string[]> {
  const amostras: Record<string, string[]> = {};
  for (const h of headers) {
    const vistos: string[] = [];
    for (const r of rows) {
      const bruto = (r[h] ?? '').trim();
      const v = bruto.length > 40 ? `${bruto.slice(0, 40)}…` : bruto;
      if (v && !vistos.includes(v)) vistos.push(v);
      if (vistos.length >= n) break;
    }
    amostras[h] = vistos;
  }
  return amostras;
}

export interface FusaoPorTelefone {
  telefone: string;
  /** Os nomes diferentes que vão parar no mesmo cliente, na ordem em que apareceram. */
  nomes: string[];
  /** O nome já cadastrado com este telefone, se ele existia antes deste arquivo. */
  cadastrado?: string;
}

/**
 * Telefones que vão juntar nomes diferentes num cliente só.
 *
 * O telefone é a chave do cliente (CLAUDE.md): duas linhas com o mesmo número
 * e nomes diferentes viram UM cliente, com o último nome visto, e a cobrança
 * dos dois sai numa mensagem só. Isso pode estar certo (a mesma pessoa escrita
 * de dois jeitos) ou errado (duas pessoas da mesma casa). O sistema não tem
 * como saber — PLANEJAMENTO.md §12.4 decidiu manter a chave e parar de fazer
 * isso em silêncio: a prévia mostra, e a pessoa decide antes de confirmar.
 *
 * A comparação ignora caixa e espaços repetidos: "ANA SILVA" e "Ana  Silva"
 * são o mesmo nome escrito de outro jeito, não uma fusão.
 */
export function fusoesPorTelefone(
  linhas: { telefone: string; nome: string }[],
  cadastrados: Map<string, string> = new Map(),
): FusaoPorTelefone[] {
  const chave = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
  const porTelefone = new Map<string, string[]>();

  for (const l of linhas) {
    const nomes = porTelefone.get(l.telefone) ?? [];
    if (!nomes.some((n) => chave(n) === chave(l.nome))) nomes.push(l.nome);
    porTelefone.set(l.telefone, nomes);
  }

  const fusoes: FusaoPorTelefone[] = [];
  for (const [telefone, nomes] of porTelefone) {
    const cadastrado = cadastrados.get(telefone);
    const divergeDoCadastro = cadastrado !== undefined && nomes.some((n) => chave(n) !== chave(cadastrado));
    if (nomes.length > 1 || divergeDoCadastro) {
      fusoes.push(cadastrado !== undefined ? { telefone, nomes, cadastrado } : { telefone, nomes });
    }
  }
  return fusoes;
}
