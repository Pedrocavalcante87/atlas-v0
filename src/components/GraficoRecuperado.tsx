'use client';

import { useState } from 'react';
import { formatarDataCurta, plural } from '@/lib/format';
import type { DiaRecuperado } from '@/lib/recuperacao';
import { AnimatedCurrency } from './ui/AnimatedNumber';
import Seletor from './ui/Seletor';
import GraficoDeColunas from './graficos/GraficoDeColunas';
import Vazio from './graficos/Vazio';

// ---------------------------------------------------------------------------
// Pagamentos registrados, uma coluna por dia. Na janela inteira a soma é o
// indicador "Recuperado" (lib/recuperacao.ts::recuperadoPorDia, com teste); os
// períodos menores são um recorte dela, sem nova leitura.
//
// "Marcados como pagos" de propósito: o número conta todo pagamento
// registrado, tenha ou não havido cobrança antes, e o gráfico não pode sugerir
// mais do que isso.
// ---------------------------------------------------------------------------

const PERIODOS = [
  { id: '7', rotulo: '7 dias' },
  { id: '15', rotulo: '15 dias' },
  { id: 'tudo', rotulo: '30 dias' },
] as const;

export default function GraficoRecuperado({ porDia }: { porDia: DiaRecuperado[] }) {
  const [periodo, setPeriodo] = useState<(typeof PERIODOS)[number]['id']>('tudo');

  if (porDia.every((d) => d.valor === 0)) {
    return (
      <Vazio titulo="Nenhum pagamento nos últimos 30 dias">
        Quando você marcar um título como pago, o valor entra aqui no mesmo dia.
      </Vazio>
    );
  }

  const dias = periodo === 'tudo' ? porDia : porDia.slice(-Number(periodo));
  const total = dias.reduce((s, d) => s + Math.round(d.valor * 100), 0) / 100;
  const comPagamento = dias.filter((d) => d.valor > 0).length;

  return (
    <div className="flex-1 flex flex-col">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div>
          <p className="text-titulo font-bold text-texto">
            <AnimatedCurrency valor={total} />
          </p>
          <p className="text-legenda text-texto-suave">
            {comPagamento === 0 ? 'nenhum pagamento no período' : `em ${plural(comPagamento, 'dia', 'dias')} com pagamento`}
          </p>
        </div>
        <Seletor
          compacto
          rotulo="Período"
          opcoes={PERIODOS.map((p) => ({ ...p }))}
          ativa={periodo}
          onMudar={setPeriodo}
        />
      </div>
      <GraficoDeColunas
        titulo="Recuperado por dia"
        unidade="moeda"
        colunas={dias.map((d) => ({ id: d.dia, nome: formatarDataCurta(d.dia), valor: d.valor, cor: 'bg-marca-500' }))}
        pontas={[formatarDataCurta(dias[0].dia), 'hoje']}
      />
    </div>
  );
}
