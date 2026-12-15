import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { ler, lerPaginado, SupabaseIndisponivelError } from '@/lib/supabase-io';
import { emLotes } from '@/lib/csv-import';
import { idDoLote, type StatusDoLote } from '@/lib/lote-importacao';
import { planoDoDesfazer, podeDesfazer, type TituloDoLote } from '@/lib/desfazer-importacao';

/** Ids num filtro `.in(...)` viajam na query string — lotes pequenos evitam URL longa demais. */
const LOTE_IDS_EM_FILTRO = 100;

// A prévia do desfazer: quanto sai da fila e quanto fica, com o valor. Só
// leitura. Quem decide de verdade é a função do banco, na hora de apagar —
// esta conta é para a confirmação dizer o que vai acontecer antes.
//
// `lerPaginado` nas duas leituras: o resultado vira soma de dinheiro na tela.
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id: bruto } = await ctx.params;
  const id = idDoLote({ importacaoId: bruto });
  if (!id) return NextResponse.json({ error: 'Importação inválida.' }, { status: 400 });

  try {
    const { data: lote } = await ler<{ status: StatusDoLote; arquivo_nome: string | null } | null>(
      (s) => supabase.from('importacoes').select('status, arquivo_nome').eq('id', id).abortSignal(s).maybeSingle(),
      'importação',
    );
    if (!lote) return NextResponse.json({ error: 'Esta importação não existe.' }, { status: 404 });

    const titulos = await lerPaginado<TituloDoLote>((s, apos, limite) => {
      const base = supabase.from('titulos').select('id, status, valor', { count: 'exact' }).eq('importacao_id', id);
      return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(s);
    }, 'títulos da importação');

    // Só os abertos podem sair, então só deles importa saber se há histórico.
    const abertos = titulos.filter((t) => t.status === 'aberto').map((t) => t.id);
    const comHistorico = new Set<string>();
    for (const lote of emLotes(abertos, LOTE_IDS_EM_FILTRO)) {
      const interacoes = await lerPaginado<{ id: string; titulo_id: string }>((s, apos, limite) => {
        const base = supabase.from('interacoes').select('id, titulo_id', { count: 'exact' }).in('titulo_id', lote);
        return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(s);
      }, 'histórico dos títulos da importação');
      for (const i of interacoes) comHistorico.add(i.titulo_id);
    }

    return NextResponse.json({
      status: lote.status,
      arquivoNome: lote.arquivo_nome,
      podeDesfazer: podeDesfazer(lote.status),
      plano: planoDoDesfazer(titulos, comHistorico),
    });
  } catch (e) {
    if (e instanceof SupabaseIndisponivelError) {
      return NextResponse.json({ error: e.message, indisponivel: true }, { status: 503 });
    }
    throw e;
  }
}
