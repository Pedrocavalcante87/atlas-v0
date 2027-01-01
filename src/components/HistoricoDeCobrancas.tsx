import { supabase } from '@/lib/supabase';
import { lerPaginado } from '@/lib/supabase-io';
import { dataLocalISO, formatarDataCurta } from '@/lib/format';
import { inicioDoDia, somarDias } from '@/lib/fuso';
import { cobrancasPorDia, JANELA_COBRANCAS_DIAS, type EnvioRegistrado } from '@/lib/cobrancas-por-dia';
import { AnimatedNumber } from './ui/AnimatedNumber';
import GraficoDeColunas from './graficos/GraficoDeColunas';
import Vazio, { FalhaDoGrafico } from './graficos/Vazio';

/** Clientes cobrados por dia, da trilha de envios (lib/cobrancas-por-dia.ts). */
export default async function HistoricoDeCobrancas({ agora }: { agora: Date }) {
  const hoje = dataLocalISO(agora);
  // `data_envio` é timestamp SEM fuso, em UTC: o `Z` sai para a comparação ser
  // entre dois horários do mesmo tipo.
  const desde = inicioDoDia(somarDias(hoje, 1 - JANELA_COBRANCAS_DIAS)).toISOString().replace('Z', '');

  const envios = await lerPaginado<EnvioRegistrado & { id: string }>((s, apos, limite) => {
    const base = supabase
      .from('interacoes')
      .select('id, data_envio, telefone_destino', { count: 'exact' })
      .not('telefone_destino', 'is', null)
      .gte('data_envio', desde);
    return (apos ? base.gt('id', apos) : base).order('id').limit(limite).abortSignal(s);
  }, 'histórico de cobranças').catch((e) => {
    console.error('[cobrancas] falha ao ler o histórico de cobranças', e);
    return null;
  });
  if (!envios) return <FalhaDoGrafico oQue="o histórico de cobranças" />;

  const dias = cobrancasPorDia(envios, hoje);
  if (dias.every((d) => d.clientes === 0)) {
    return (
      <Vazio titulo={`Nenhuma cobrança nos últimos ${JANELA_COBRANCAS_DIAS} dias`}>
        Cada cliente que você cobra pela lista do dia entra aqui.
      </Vazio>
    );
  }
  const deHoje = dias[dias.length - 1].clientes;
  const ativos = dias.filter((d) => d.clientes > 0).length;
  return (
    <GraficoDeColunas
      titulo="Clientes cobrados por dia"
      unidade="clientes"
      resumo={{
        valor: (
          <>
            <AnimatedNumber valor={deHoje} /> {deHoje === 1 ? 'cliente' : 'clientes'} hoje
          </>
        ),
        nota: `houve cobrança em ${ativos} dos últimos ${JANELA_COBRANCAS_DIAS} dias`,
      }}
      colunas={dias.map((d) => ({ id: d.dia, nome: formatarDataCurta(d.dia), valor: d.clientes, cor: 'bg-marca-500' }))}
      pontas={[formatarDataCurta(dias[0].dia), 'hoje']}
    />
  );
}
