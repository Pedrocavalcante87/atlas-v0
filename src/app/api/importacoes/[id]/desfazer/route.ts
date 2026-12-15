import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { gravar } from '@/lib/supabase-io';
import { idDoLote } from '@/lib/lote-importacao';
import {
  lerRelatorioDoDesfazer,
  motivoNaoDesfaz,
  faltaMigrationDoDesfazer,
  MENSAGEM_FALTA_MIGRATION_DESFAZER,
} from '@/lib/desfazer-importacao';

// Desfaz um lote confirmado. A regra e a atomicidade moram na função do banco
// (supabase/migration-04): ela trava o lote e os títulos, apaga só o que está
// `aberto` e sem interação, e devolve o relatório. Esta rota só traduz.
//
// `gravar`, sem retry: se a resposta se perder, reenviar é seguro (a segunda
// chamada recebe "já foi desfeita"), mas quem decide reenviar é a pessoa, que
// vê o estado na lista.
export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id: bruto } = await ctx.params;
  const id = idDoLote({ importacaoId: bruto });
  if (!id) return NextResponse.json({ error: 'Importação inválida.' }, { status: 400 });

  const r = await gravar<unknown>(
    (s) => supabase.rpc('desfazer_importacao', { p_importacao: id }).abortSignal(s),
    'desfazer importação',
  );

  if (!r.ok) {
    if (faltaMigrationDoDesfazer(r.codigo)) {
      return NextResponse.json({ error: MENSAGEM_FALTA_MIGRATION_DESFAZER }, { status: 500 });
    }
    // A função roda numa transação: recusa do banco não removeu nada. Queda de
    // rede não permite afirmar isso — a resposta pode ter se perdido depois.
    return NextResponse.json(
      {
        error: r.indisponivel
          ? 'O banco de dados não respondeu, e não há como saber se a importação chegou a ser desfeita. ' +
            'Recarregue a lista: ela mostra o estado atual.'
          : 'O banco de dados recusou desfazer a importação. Nada foi removido.',
      },
      { status: r.indisponivel ? 503 : 500 },
    );
  }

  const lido = lerRelatorioDoDesfazer(r.data);
  if (lido.tipo === 'recusada') {
    const { http, mensagem } = motivoNaoDesfaz(lido.status);
    return NextResponse.json({ error: mensagem }, { status: http });
  }
  if (lido.tipo === 'invalido') {
    console.error('[importacoes/desfazer] relatório inesperado da função:', JSON.stringify(r.data));
    return NextResponse.json(
      {
        error:
          'A importação foi processada, mas o banco devolveu um relatório que o sistema não reconhece. ' +
          'Recarregue a lista para ver o estado atual.',
      },
      { status: 500 },
    );
  }
  return NextResponse.json({ relatorio: lido.relatorio });
}
