// ---------------------------------------------------------------------------
// Lote de importação — as regras puras em volta de `importacoes` e
// `importacao_linhas` (supabase/migration-03).
//
// A prévia grava o que leu num lote; a confirmação recebe só o id do lote e
// lê as linhas do banco. Antes a confirmação recebia as linhas de volta do
// navegador, então o servidor gravava o que o navegador mandasse — revalidado,
// mas vindo de fora, e com um corpo que crescia com o arquivo.
//
// Sem I/O aqui. A rota faz as consultas; este módulo decide o que elas
// significam, onde os testes alcançam.
// ---------------------------------------------------------------------------

export type StatusDoLote = 'previa' | 'confirmando' | 'confirmada' | 'interrompida' | 'desfeita';

/**
 * Por quanto tempo uma prévia não confirmada fica guardada. As linhas
 * encenadas têm nome e telefone; uma prévia abandonada é apagada na próxima
 * análise depois desse prazo. Não há job para isso, de propósito: o projeto
 * resolve "acontece com o tempo" na leitura, não com cron (CLAUDE.md).
 */
export const PRAZO_DA_PREVIA_HORAS = 24;

/** De quais estados uma confirmação pode partir. */
export const STATUS_CONFIRMAVEIS: StatusDoLote[] = ['previa', 'interrompida'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O corpo da confirmação traz um id de lote bem formado? */
export function idDoLote(corpo: unknown): string | null {
  if (!corpo || typeof corpo !== 'object') return null;
  const id = (corpo as Record<string, unknown>).importacaoId;
  return typeof id === 'string' && UUID.test(id) ? id : null;
}

/**
 * As linhas iguais a um título já pago que a pessoa marcou como cobrança nova.
 * Ausente = nenhuma. `null` = corpo malformado, que a rota recusa.
 *
 * Um número que não esteja no lote não precisa de recusa: a autorização só é
 * consultada para as linhas lidas do banco, então ele não autoriza nada.
 */
export function linhasAutorizadas(corpo: unknown): Set<number> | null {
  const valor = (corpo as Record<string, unknown> | null)?.linhasAutorizadas;
  if (valor === undefined) return new Set();
  if (!Array.isArray(valor) || !valor.every((n) => Number.isInteger(n) && n > 0)) return null;
  return new Set(valor as number[]);
}

/** Instante antes do qual uma prévia não confirmada já pode ser apagada. */
export function limiteDaPrevia(agora: Date): string {
  return new Date(agora.getTime() - PRAZO_DA_PREVIA_HORAS * 3_600_000).toISOString();
}

/**
 * Por que este lote não pode ser confirmado agora, dito para quem está na
 * tela. Chamado quando a tentativa de "reservar" o lote para confirmação não
 * pegou nenhuma linha — e então o estado atual diz o motivo.
 *
 * Cada caso pede uma ação diferente, e é por isso que não são um "erro"
 * genérico: confirmar duas vezes não pode gravar duas vezes, e quem clicou
 * duas vezes precisa saber que a primeira já valeu.
 */
export function motivoLoteIndisponivel(status: StatusDoLote | null): { http: number; mensagem: string } {
  switch (status) {
    case null:
      return {
        http: 404,
        mensagem:
          'Esta prévia não existe mais — ela expira depois de ' +
          `${PRAZO_DA_PREVIA_HORAS} horas sem confirmação. Analise o arquivo de novo.`,
      };
    case 'confirmada':
      return {
        http: 409,
        mensagem: 'Esta importação já foi confirmada. Nada foi gravado de novo.',
      };
    case 'confirmando':
      return {
        http: 409,
        mensagem:
          'Esta importação já está sendo gravada por outra confirmação. Aguarde e confira a fila; ' +
          'se ela não aparecer, reimportar o mesmo arquivo é seguro.',
      };
    case 'desfeita':
      return {
        http: 409,
        mensagem: 'Esta importação foi desfeita. Para importar de novo, analise o arquivo outra vez.',
      };
    default:
      // 'previa' e 'interrompida' são confirmáveis; chegar aqui com elas é a
      // corrida de duas confirmações em que a outra ganhou a reserva.
      return {
        http: 409,
        mensagem: 'Outra confirmação desta importação começou ao mesmo tempo. Confira a fila.',
      };
  }
}

/** Uma linha de `importacao_linhas` como o PostgREST a devolve. */
export interface LinhaEncenada {
  id: string;
  linha: number;
  nome: string;
  telefone: string;
  valor: number | string;
  data_vencimento: string;
  numero_nota?: string | null;
}

/**
 * Converte a linha encenada no formato que `validarLinhaRecebida` espera.
 *
 * A confirmação revalida mesmo lendo do próprio banco: a linha foi gravada
 * pela prévia depois de passar pela mesma validação, mas a regra é uma só nas
 * duas pontas (CLAUDE.md), e revalidar custa pouco perto de gravar errado.
 *
 * `Number(valor)`: o Postgres devolve `numeric` como número JSON, mas não há
 * garantia de que todo cliente devolva assim — string numérica também passa.
 */
export function paraLinhaRecebida(l: LinhaEncenada) {
  return {
    linha: l.linha,
    nome: l.nome,
    telefone: l.telefone,
    valor: typeof l.valor === 'number' ? l.valor : Number(l.valor),
    dataVencimento: l.data_vencimento,
    numeroNota: l.numero_nota ?? undefined,
  };
}

/**
 * O banco ainda não tem as tabelas do lote? O PostgREST responde `PGRST205`
 * para tabela fora do cache de schema e o Postgres `42P01` para tabela
 * inexistente; `42703` é coluna inexistente (`titulos.importacao_id`).
 *
 * Existe para que esquecer a migration-03 produza uma instrução, não um
 * "o banco recusou a operação" que ninguém sabe resolver.
 */
export function faltaMigrationDoLote(codigo: string): boolean {
  return codigo === 'PGRST205' || codigo === '42P01' || codigo === '42703';
}

export const MENSAGEM_FALTA_MIGRATION =
  'O banco ainda não tem as tabelas de lote de importação. Rode ' +
  'supabase/migration-03-lote-de-importacao.sql no SQL Editor do Supabase e tente de novo.';

/**
 * Falta a migration-08? O código do erro não basta: coluna inexistente tem o
 * mesmo `42703`/`PGRST204` das migrations 03 e 05, e mandaria a pessoa rodar o
 * arquivo errado. O nome da coluna (ou da função) está no texto do erro.
 */
export function faltaMigrationDaNota(detalhe: string): boolean {
  return /numero_nota|completar_notas/.test(detalhe) && /does not exist|could not find/i.test(detalhe);
}

export const MENSAGEM_FALTA_MIGRATION_DA_NOTA =
  'O banco ainda não guarda o número da nota. Rode supabase/migration-08-numero-da-nota.sql ' +
  'no SQL Editor do Supabase e tente de novo. Nada foi gravado na fila.';
