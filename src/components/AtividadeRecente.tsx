import type { ReactNode } from 'react';
import Link from 'next/link';
import Painel from '@/components/ui/Painel';
import Badge, { type TomBadge } from '@/components/ui/Badge';
import { IconeArquivo, IconeWhatsApp } from '@/components/ui/Icone';
import { formatarMoeda } from '@/lib/format';

// ---------------------------------------------------------------------------
// Atividade recente da home: as últimas importações e os últimos registros de
// cobrança. É contexto, não a tarefa do dia — fica ao lado da fila, ou
// abaixo dela quando falta largura. Devolve os dois painéis soltos: quem os
// posiciona é a página.
//
// Cada lado é uma leitura própria, e uma que falhou diz que falhou: "nenhuma
// importação" quando a verdade é "não consegui ler" seria um estado inventado
// (CLAUDE.md, §Falha de dependência). A falha aqui não derruba a fila — a
// lista do dia continua sendo o que a tela existe para mostrar.
//
// Componente de servidor: todo rótulo com relógio ("hoje às 10:32") chega
// pronto da página, calculado no mesmo relógio de calcularDiasAtraso.
// ---------------------------------------------------------------------------

export type Leitura<T> = { ok: true; itens: T[] } | { ok: false };

export interface ImportacaoRecente {
  id: string;
  arquivo: string;
  linhas: number;
  quando: string;
  status: 'confirmada' | 'interrompida' | 'confirmando' | 'desfeita';
}

export interface RegistroRecente {
  id: string;
  nome: string;
  clienteId: string | null;
  quando: string;
  /** Null quando nem a fotografia do envio nem o título guardam o valor. */
  valor: number | null;
  resultado: string | null;
}

export const LIMITE_IMPORTACOES = 3;
export const LIMITE_REGISTROS = 5;

const ESTADO_IMPORTACAO: Record<ImportacaoRecente['status'], { tom: TomBadge; rotulo: string } | null> = {
  confirmada: null,
  interrompida: { tom: 'atencao', rotulo: 'Interrompida' },
  confirmando: { tom: 'neutro', rotulo: 'Gravando' },
  desfeita: { tom: 'neutro', rotulo: 'Desfeita' },
};

// Mesmo vocabulário do histórico do cliente (app/clientes/[id]). "Mensagem
// enviada" e não "cobrança feita": o registro prova que o Atlas abriu o
// WhatsApp, não que a mensagem saiu (lib/linha-do-tempo.ts).
const RESULTADO: Record<string, { tom: TomBadge; rotulo: string }> = {
  pago: { tom: 'marca', rotulo: 'pago' },
  promessa: { tom: 'neutro', rotulo: 'prometeu pagar' },
  sem_resposta: { tom: 'neutro', rotulo: 'sem resposta' },
};

function Indisponivel({ oQue }: { oQue: string }) {
  return (
    <p className="px-4 py-3 text-corpo text-risco-700" role="status">
      Não foi possível carregar {oQue} agora. A lista do dia não depende disso.
    </p>
  );
}

function Vazio({ children }: { children: ReactNode }) {
  return <p className="px-4 py-3 text-corpo text-texto-suave">{children}</p>;
}

export default function AtividadeRecente({
  importacoes,
  registros,
}: {
  importacoes: Leitura<ImportacaoRecente>;
  registros: Leitura<RegistroRecente>;
}) {
  return (
    <>
      <Painel id="registros-recentes" titulo="Últimos registros">
        {!registros.ok ? (
          <Indisponivel oQue="os registros de cobrança" />
        ) : registros.itens.length === 0 ? (
          <Vazio>Nenhuma cobrança registrada ainda. Cada envio pela lista do dia aparece aqui.</Vazio>
        ) : (
          <ul className="divide-y divide-borda">
            {registros.itens.map((r) => {
              const resultado = r.resultado ? RESULTADO[r.resultado] : null;
              return (
                <li key={r.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="grid place-items-center w-8 h-8 shrink-0 rounded-md bg-superficie-afundada text-texto-suave">
                    <IconeWhatsApp className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-corpo font-medium text-texto truncate">
                      {r.clienteId ? (
                        <Link href={`/clientes/${r.clienteId}`} className="hover:underline underline-offset-2">
                          {r.nome}
                        </Link>
                      ) : (
                        r.nome
                      )}
                    </p>
                    <p className="text-legenda text-texto-suave">
                      {resultado ? (
                        <Badge tom={resultado.tom}>{resultado.rotulo}</Badge>
                      ) : (
                        'mensagem enviada'
                      )}{' '}
                      · {r.quando}
                    </p>
                  </div>
                  {r.valor !== null && (
                    <span className="numero text-corpo text-texto shrink-0">{formatarMoeda(r.valor)}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Painel>

      <Painel
        id="importacoes-recentes"
        titulo="Importações recentes"
        acoes={
          <Link href="/dados" className="text-corpo text-texto-suave hover:text-texto transition-colors">
            Ver todas
          </Link>
        }
      >
        {!importacoes.ok ? (
          <Indisponivel oQue="as importações" />
        ) : importacoes.itens.length === 0 ? (
          <Vazio>Nenhuma importação ainda. A carteira entra por uma planilha de títulos em aberto.</Vazio>
        ) : (
          <ul className="divide-y divide-borda">
            {importacoes.itens.map((imp) => {
              const estado = ESTADO_IMPORTACAO[imp.status];
              return (
                <li key={imp.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="grid place-items-center w-8 h-8 shrink-0 rounded-md bg-superficie-afundada text-texto-suave">
                    <IconeArquivo className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-corpo font-medium text-texto truncate">
                      {imp.arquivo} {estado && <Badge tom={estado.tom}>{estado.rotulo}</Badge>}
                    </p>
                    <p className="text-legenda text-texto-suave">
                      <span className="numero">{imp.linhas.toLocaleString('pt-BR')}</span>{' '}
                      {imp.linhas === 1 ? 'linha' : 'linhas'} · {imp.quando}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Painel>
    </>
  );
}
