import type { Carteira, FaixaDeVencimento } from '@/lib/carteira';
import { plural } from '@/lib/format';
import { AnimatedCurrency } from './ui/AnimatedNumber';
import GraficoDeColunas from './graficos/GraficoDeColunas';
import Vazio from './graficos/Vazio';

// ---------------------------------------------------------------------------
// Tudo o que está em aberto, pelo vencimento: o que já venceu à esquerda, o
// que ainda vai vencer à direita, hoje no meio. As oito colunas somam o
// indicador "Em aberto" (lib/carteira.ts, com teste).
//
// Vermelho que escurece com a idade, na mesma escala da fila. O que vence
// depois dos 3 dias da fila é neutro: ainda não pede ação.
// ---------------------------------------------------------------------------

const FAIXAS: Record<FaixaDeVencimento, { rotulo: string; nome: string; cor: string }> = {
  'vencido-mais-de-60': { rotulo: '60+', nome: 'Vencido há mais de 60 dias', cor: 'bg-risco-700' },
  'vencido-60': { rotulo: '60', nome: 'Vencido há 31 a 60 dias', cor: 'bg-risco-600' },
  'vencido-30': { rotulo: '30', nome: 'Vencido há 8 a 30 dias', cor: 'bg-risco-500' },
  'vencido-7': { rotulo: '7', nome: 'Vencido há 1 a 7 dias', cor: 'bg-atencao-500' },
  hoje: { rotulo: 'Hoje', nome: 'Vence hoje', cor: 'bg-atencao-300' },
  'vence-7': { rotulo: '7', nome: 'Vence em 1 a 7 dias', cor: 'bg-breve-500' },
  'vence-30': { rotulo: '30', nome: 'Vence em 8 a 30 dias', cor: 'bg-tinta-400' },
  'vence-mais-de-30': { rotulo: '30+', nome: 'Vence em mais de 30 dias', cor: 'bg-tinta-400' },
};

export default function DistribuicaoDosVencimentos({ porVencimento }: { porVencimento: Carteira['porVencimento'] }) {
  if (porVencimento.every((p) => p.quantidade === 0)) {
    return <Vazio titulo="Nada em aberto">Os títulos não pagos aparecem aqui, separados pelo vencimento.</Vazio>;
  }
  // Centavos inteiros: o total precisa ser o mesmo do indicador "Em aberto".
  const total = porVencimento.reduce((s, p) => s + Math.round(p.valor * 100), 0) / 100;
  const titulos = porVencimento.reduce((s, p) => s + p.quantidade, 0);
  return (
    <div className="flex-1 flex flex-col">
      <GraficoDeColunas
        titulo="Em aberto por vencimento"
        unidade="moeda"
        resumo={{ valor: <AnimatedCurrency valor={total} />, nota: `em aberto, ${plural(titulos, 'título', 'títulos')}` }}
        colunas={porVencimento.map((p) => ({
          id: p.faixa,
          ...FAIXAS[p.faixa],
          valor: p.valor,
          nota: plural(p.quantidade, 'título', 'títulos'),
        }))}
      />
      {/* Quatro faixas vencidas, hoje, três a vencer: a largura segue as colunas. */}
      <div aria-hidden className="mt-1.5 ml-19 flex gap-1 text-micro text-center text-texto-suave whitespace-nowrap">
        <span className="flex-4 border-t border-borda pt-1">em atraso</span>
        <span className="flex-1" />
        <span className="flex-3 min-w-0 border-t border-borda pt-1">a vencer</span>
      </div>
    </div>
  );
}
