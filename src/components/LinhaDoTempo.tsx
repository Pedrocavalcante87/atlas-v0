import type { LinhaDoTempo as Dados } from '@/lib/linha-do-tempo';
import { dataLocalISO, formatarData, formatarHora } from '@/lib/format';

// ---------------------------------------------------------------------------
// "De onde veio isto" — a linha do tempo de um título, recolhida por padrão.
//
// Server Component, sem estado: `<details>` abre e fecha sem JavaScript. Fica
// recolhida porque é consulta de exceção (alguém contestou uma cobrança), não
// leitura do dia a dia — aberta em todo título, empurraria o histórico de
// contatos para fora da tela.
//
// O bloco "O que o Atlas não registrou" vem sempre junto e não é opcional: a
// linha do tempo serve de prova, e uma prova que esconde o que não cobre passa
// por mais completa do que é.
// ---------------------------------------------------------------------------

function quandoLegivel(quando: Date | null): string {
  if (!quando) return 'data não registrada';
  return `${formatarData(dataLocalISO(quando))} às ${formatarHora(quando)}`;
}

function Fontes({ fontes }: { fontes: string[] }) {
  return (
    <p className="mt-1 text-micro text-texto-fraco">
      Fonte: {fontes.map((f, i) => (
        <span key={f}>
          {i > 0 && ' · '}
          <code className="font-mono">{f}</code>
        </span>
      ))}
    </p>
  );
}

export default function LinhaDoTempo({ dados }: { dados: Dados }) {
  return (
    <details className="mt-3 group">
      <summary className="cursor-pointer select-none text-legenda font-medium text-texto-suave hover:text-texto w-fit">
        De onde veio isto
      </summary>

      <div className="mt-2 border border-borda rounded-md bg-superficie-sutil px-3 py-3 space-y-4">
        {dados.eventos.length > 0 && (
          <ol className="ml-1 border-l border-borda pl-4 space-y-3" aria-label="Linha do tempo do título">
            {dados.eventos.map((e, i) => (
              <li key={i} className="relative">
                <span
                  aria-hidden
                  className="absolute -left-5 top-1.5 w-2 h-2 rounded-full bg-borda-forte ring-2 ring-superficie-sutil"
                />
                <p className="text-legenda text-texto-suave">
                  <span className="numero">{quandoLegivel(e.quando)}</span>
                  {' · '}
                  <span className="text-texto font-medium">{e.titulo}</span>
                </p>
                <ul className="mt-1 space-y-0.5 text-corpo text-texto-suave max-w-3xl break-words">
                  {e.detalhes.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
                <Fontes fontes={e.fontes} />
              </li>
            ))}
          </ol>
        )}

        {dados.calculo && (
          <div>
            <p className="text-legenda font-medium text-texto">Por que está nesta posição da lista</p>
            <ul className="mt-1 space-y-0.5 text-corpo text-texto-suave max-w-3xl">
              {dados.calculo.linhas.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <Fontes fontes={dados.calculo.fontes} />
          </div>
        )}

        <div>
          <p className="text-legenda font-medium text-texto">O que o Atlas não registrou</p>
          <ul className="mt-1 space-y-0.5 text-corpo text-texto-suave max-w-3xl list-disc pl-4">
            {dados.naoSabe.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  );
}
