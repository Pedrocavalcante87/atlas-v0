import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { ler, SupabaseIndisponivelError } from '@/lib/supabase-io';
import type { StatusDoLote } from '@/lib/lote-importacao';

/** Quantas importações a tela de dados lista. É histórico para escolher o que desfazer, não relatório. */
const IMPORTACOES_LISTADAS = 20;

interface ImportacaoListada {
  id: string;
  status: StatusDoLote;
  arquivo_nome: string | null;
  linhas_validas: number;
  criado_em: string;
  confirmada_em: string | null;
  desfeita_em: string | null;
}

// As últimas importações que chegaram à fila (ou pararam no meio dela). Prévia
// não confirmada fica de fora: não há nada dela na fila para desfazer.
// `ler` com limite, e não `lerPaginado`: esta lista não alimenta soma nenhuma,
// e a tela diz que mostra só as últimas.
export async function GET() {
  try {
    const { data } = await ler<ImportacaoListada[]>(
      (s) =>
        supabase
          .from('importacoes')
          .select('id, status, arquivo_nome, linhas_validas, criado_em, confirmada_em, desfeita_em')
          .in('status', ['confirmada', 'interrompida', 'confirmando', 'desfeita'])
          .order('criado_em', { ascending: false })
          .limit(IMPORTACOES_LISTADAS)
          .abortSignal(s),
      'importações recentes',
    );
    return NextResponse.json({ importacoes: data, limite: IMPORTACOES_LISTADAS });
  } catch (e) {
    if (e instanceof SupabaseIndisponivelError) {
      return NextResponse.json({ error: e.message, indisponivel: true }, { status: 503 });
    }
    throw e;
  }
}
