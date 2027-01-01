import { supabase } from '@/lib/supabase';
import { ler, lerPaginado } from '@/lib/supabase-io';
import { dataLocalISO, formatarData } from '@/lib/format';
import {
  evolucaoDaCarteira,
  inicioProvavel,
  MINIMO_DE_DIAS,
  TRILHA_IMUTAVEL_DESDE,
  type TituloDaEvolucao,
} from '@/lib/evolucao-da-carteira';
import { inicioDoDia } from '@/lib/fuso';
import GraficoDeLinhas from './graficos/GraficoDeLinhas';
import Vazio, { FalhaDoGrafico } from './graficos/Vazio';

// ---------------------------------------------------------------------------
// Em aberto e vencido no fim de cada dia (lib/evolucao-da-carteira.ts explica
// de onde a série vem e quando ela NÃO pode ser mostrada).
//
// Lê o que a home ainda não leu: os pagos e os dois últimos apagamentos. Fica
// atrás de um `Suspense`, para a lista do dia não esperar por ela, e uma falha
// aqui só tira o gráfico.
// ---------------------------------------------------------------------------

async function lerHistorico() {
  const [pagos, orfa, desfeita] = await Promise.all([
    lerPaginado<TituloDaEvolucao & { id: string }>((s, apos, limite) => {
      const base = supabase
        .from('titulos')
        .select('id, valor, data_vencimento, criado_em, resolvido_em, status', { count: 'exact' })
        .eq('status', 'pago')
        // Pago antes da série começar nunca apareceria nela.
        .gte('resolvido_em', inicioDoDia(TRILHA_IMUTAVEL_DESDE).toISOString());
      return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(s);
    }, 'pagos da evolução da carteira'),
    ler<{ resultado_em: string }[]>(
      (s) =>
        supabase
          .from('interacoes')
          .select('resultado_em')
          .is('titulo_id', null)
          .eq('resultado', 'pago')
          .not('resultado_em', 'is', null)
          .order('resultado_em', { ascending: false })
          .limit(1)
          .abortSignal(s),
      'pagos já removidos',
    ),
    ler<{ desfeita_em: string }[]>(
      (s) =>
        supabase
          .from('importacoes')
          .select('desfeita_em')
          .eq('status', 'desfeita')
          .not('desfeita_em', 'is', null)
          .order('desfeita_em', { ascending: false })
          .limit(1)
          .abortSignal(s),
      'importações desfeitas',
    ),
  ]);
  return {
    pagos,
    apagamentos: {
      ultimoPagoApagado: orfa.data[0]?.resultado_em ?? null,
      ultimaImportacaoDesfeita: desfeita.data[0]?.desfeita_em ?? null,
    },
  };
}

export default async function EvolucaoDaCarteira({
  naoPagos,
  agora,
}: {
  naoPagos: TituloDaEvolucao[];
  agora: Date;
}) {
  const lido = await lerHistorico().catch((e) => {
    console.error('[evolucao] falha ao ler o histórico da carteira', e);
    return null;
  });
  if (!lido) return <FalhaDoGrafico oQue="a evolução da carteira" />;

  const hoje = dataLocalISO(agora);
  const titulos = [...naoPagos, ...lido.pagos];
  const serie = evolucaoDaCarteira(titulos, lido.apagamentos, hoje);

  if (serie.length === 0) {
    const inicio = inicioProvavel(titulos, lido.apagamentos, hoje);
    return inicio ? (
      <Vazio titulo="O histórico está começando">
        O Atlas acompanha a sua carteira desde {formatarData(inicio)}. Com {MINIMO_DE_DIAS} dias o gráfico aparece aqui.
      </Vazio>
    ) : (
      <Vazio titulo="Sem carteira para acompanhar">
        Importe uma planilha e, em {MINIMO_DE_DIAS} dias, a evolução aparece aqui.
      </Vazio>
    );
  }

  return (
    <GraficoDeLinhas
      titulo="Evolução da carteira"
      series={[
        { rotulo: 'Em aberto', tom: 'aberto' },
        { rotulo: 'Vencido', tom: 'risco' },
      ]}
      pontos={serie.map((d) => ({ dia: d.dia, valores: [d.emAberto, d.vencido] }))}
    />
  );
}
