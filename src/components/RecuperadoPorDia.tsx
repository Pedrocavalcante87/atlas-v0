import Painel from '@/components/ui/Painel';
import { formatarDataCurta, formatarMoeda, plural } from '@/lib/format';
import { JANELA_RECUPERACAO_DIAS, type Recuperado } from '@/lib/recuperacao';

// ---------------------------------------------------------------------------
// Pagamentos registrados, um traço por dia. A soma dos traços é o indicador
// "Recuperado" (lib/recuperacao.ts::recuperadoPorDia, coberto por teste).
//
// O subtítulo diz "marcados como pagos" de propósito: o número conta todo
// pagamento registrado, tenha ou não havido cobrança antes, e o gráfico não
// pode sugerir mais do que isso.
// ---------------------------------------------------------------------------

export default function RecuperadoPorDia({ recuperado }: { recuperado: Recuperado | null }) {
  if (recuperado === null) {
    return (
      <Painel id="recuperado-dia" titulo="Recuperado por dia">
        <p className="px-4 py-3 text-corpo text-risco-700" role="status">
          Não foi possível apurar os pagamentos agora.
        </p>
      </Painel>
    );
  }

  const { porDia, total, quantidade } = recuperado;
  // Sem pagamento na janela o indicador já diz R$ 0,00; 31 traços vazios não
  // acrescentam nada.
  if (total === 0) return null;
  const maior = porDia.reduce((m, d) => (d.valor > m.valor ? d : m), porDia[0]);

  return (
    <Painel id="recuperado-dia" titulo="Recuperado por dia">
      <div className="px-4 py-3.5">
        <p className="text-legenda text-texto-suave">Títulos marcados como pagos</p>
        <div
          role="img"
          aria-label={`${formatarMoeda(total)} em ${plural(quantidade, 'título', 'títulos')} nos últimos ${JANELA_RECUPERACAO_DIAS} dias. Maior dia: ${formatarDataCurta(maior.dia)}, com ${formatarMoeda(maior.valor)}.`}
          className="mt-3 flex items-end gap-0.75 h-18"
        >
          {porDia.map((d) => (
            // Alvo do cursor na altura toda: o traço de um dia zerado tem 3px.
            <span
              key={d.dia}
              title={`${formatarDataCurta(d.dia)}: ${formatarMoeda(d.valor)}`}
              className="flex-1 h-full flex items-end"
            >
              <span
                className={`w-full min-h-0.75 rounded-xs ${d.valor > 0 ? 'bg-marca-600' : 'bg-tinta-200'}`}
                style={{ height: `${(d.valor / maior.valor) * 100}%` }}
              />
            </span>
          ))}
        </div>
        <div className="mt-2 flex justify-between gap-2 text-micro text-texto-suave numero">
          <span>{formatarDataCurta(porDia[0].dia)}</span>
          <span>Maior dia: {formatarMoeda(maior.valor)}</span>
          <span>{formatarDataCurta(porDia[porDia.length - 1].dia)}</span>
        </div>
      </div>
    </Painel>
  );
}
