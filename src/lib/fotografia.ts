// ---------------------------------------------------------------------------
// Fotografia do envio — o que o Atlas entregou no clique em "Enviar".
//
// Trilha de auditoria, Etapa 2 (migration-05). O envio acontece fora do Atlas,
// no WhatsApp de quem clica; o que dá para provar é o que o Atlas entregou
// naquele instante: para qual número, em nome de quem, com que valor, com que
// cálculo e com qual versão da regra. Sem a fotografia, a tela mostraria o
// nome e o cálculo de HOJE ao lado de uma cobrança antiga — e o nome muda
// quando outra importação traz outro nome para o mesmo telefone.
//
// Domínio puro: quem chama lê título e cliente do banco (nunca do navegador)
// e passa os dias de atraso calculados no servidor.
// ---------------------------------------------------------------------------

import type { Categoria } from '@/types';
import { calcularDiasAtraso, categorizarTitulo, REGRA_VERSAO } from './prioridade';

/** O link que a lista do dia abre. Um lugar só: o mesmo texto que o navegador
 *  abre é o que a fotografia compara. */
export function linkWhatsApp(telefone: string, mensagem: string): string {
  return `https://wa.me/${telefone}?text=${encodeURIComponent(mensagem)}`;
}

/** Número para o qual um link `wa.me` aponta, ou null se não for um. */
export function telefoneDoLink(link: string): string | null {
  const m = /^https:\/\/wa\.me\/(\d+)(?:[?#]|$)/.exec(link.trim());
  return m ? m[1] : null;
}

export interface FotografiaDoEnvio {
  telefone_destino: string;
  nome_destino: string;
  link_aberto: string | null;
  valor: number;
  data_vencimento: string;
  categoria: Categoria;
  dias_atraso: number;
  regra_versao: number;
}

/** Tamanho máximo guardado do link. A mensagem cabe folgada; o teto existe
 *  porque o valor vem do navegador. */
const TETO_DO_LINK = 4000;

export function fotografarEnvio(args: {
  titulo: { valor: number; data_vencimento: string };
  cliente: { nome: string; telefone: string };
  /** O link que o navegador abriu. Guardado como veio: é a prova do clique. */
  linkAberto: string | null;
  diasAtraso: number;
}): FotografiaDoEnvio {
  const link = args.linkAberto?.trim() ? args.linkAberto.trim().slice(0, TETO_DO_LINK) : null;
  return {
    telefone_destino: args.cliente.telefone,
    nome_destino: args.cliente.nome,
    link_aberto: link,
    valor: args.titulo.valor,
    data_vencimento: args.titulo.data_vencimento,
    // A MESMA categoria que a fila usou para escolher o texto
    // (`priorizarTitulos`): um título que reentrou com vencimento distante
    // não tem faixa e é tratado como preventivo.
    categoria: categorizarTitulo(args.diasAtraso) ?? 'preventivo',
    dias_atraso: args.diasAtraso,
    regra_versao: REGRA_VERSAO,
  };
}

/** O que o servidor lê de cada título antes de registrar o envio. */
export interface TituloDoEnvio {
  id: string;
  valor: number;
  data_vencimento: string;
  clientes: { nome: string; telefone: string } | null;
}

/**
 * Uma linha de histórico por título da mensagem, cada uma com a SUA fotografia.
 * Título que o banco não devolveu não vira linha nem some: volta em
 * `naoEncontrados`, para a tela dizer qual ficou sem registro.
 */
export function montarRegistros(args: {
  ids: string[];
  titulos: TituloDoEnvio[];
  mensagem: string;
  linkAberto: string | null;
}) {
  const porId = new Map(args.titulos.map((t) => [t.id, t]));
  const naoEncontrados: string[] = [];
  const linhas = args.ids.flatMap((id) => {
    const titulo = porId.get(id);
    if (!titulo?.clientes) {
      naoEncontrados.push(id);
      return [];
    }
    return [
      {
        titulo_id: id,
        mensagem_enviada: args.mensagem,
        resultado: null,
        ...fotografarEnvio({
          titulo,
          cliente: titulo.clientes,
          linkAberto: args.linkAberto,
          diasAtraso: calcularDiasAtraso(titulo.data_vencimento),
        }),
      },
    ];
  });
  return { linhas, naoEncontrados };
}

/** Código de erro de coluna que não existe: a migration-05 não foi rodada. */
export function faltaMigrationDaTrilha(codigo: string): boolean {
  return codigo === 'PGRST204' || codigo === '42703';
}

export const MENSAGEM_FALTA_MIGRATION_DA_TRILHA =
  'O banco ainda não tem as colunas da trilha de auditoria. Rode ' +
  'supabase/migration-05-trilha-de-auditoria.sql no SQL Editor do Supabase e tente de novo.';
