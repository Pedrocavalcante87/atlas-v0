'use client';

import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import { dataLocalISO, formatarData, formatarMoeda, formatarHora, instanteDoBanco, plural } from '@/lib/format';
import { chamarApi, mensagemDeFalha, type FalhaDeResposta } from '@/lib/resposta-http';
import type { StatusDoLote } from '@/lib/lote-importacao';
import type { PlanoDoDesfazer, RelatorioDoDesfazer, Soma } from '@/lib/desfazer-importacao';
import Painel from '@/components/ui/Painel';
import Aviso from '@/components/ui/Aviso';
import Badge, { type TomBadge } from '@/components/ui/Badge';
import { Botao } from '@/components/ui/Botao';
import Placa from '@/components/ui/Placa';
import { IconeArquivo, IconeCamadas, IconeImportar, IconePromessa } from '@/components/ui/Icone';

// ---------------------------------------------------------------------------
// Importações recentes, com "Desfazer" (PLANEJAMENTO.md §9/#7, etapa 4 da §14).
//
// Desfazer tira da fila só o que continua como a importação deixou: título
// `aberto` e sem nenhuma mensagem registrada. Pago fica; com histórico fica.
// A confirmação mostra o que sai e o que fica, com o valor, ANTES de apagar
// (CLAUDE.md: ação sem volta pede confirmação com o valor). O relatório do fim
// vem da função do banco, não da prévia — se alguém registrou um envio no
// meio, vale o que o banco fez.
// ---------------------------------------------------------------------------

interface ImportacaoListada {
  id: string;
  status: StatusDoLote;
  arquivo_nome: string | null;
  linhas_validas: number;
  criado_em: string;
  confirmada_em: string | null;
  desfeita_em: string | null;
}

interface PreviaDoDesfazer {
  podeDesfazer: boolean;
  plano: PlanoDoDesfazer;
}

const ESTADO: Partial<Record<StatusDoLote, { tom: TomBadge; rotulo: string }>> = {
  confirmada: { tom: 'marca', rotulo: 'Na fila' },
  interrompida: { tom: 'atencao', rotulo: 'Interrompida' },
  confirmando: { tom: 'neutro', rotulo: 'Gravando' },
  desfeita: { tom: 'neutro', rotulo: 'Desfeita' },
};

function quando(iso: string): string {
  const d = instanteDoBanco(iso);
  return `${formatarData(dataLocalISO(d))} às ${formatarHora(d)}`;
}

/** "38 títulos (R$ 41.250,90)", com o dinheiro na fonte de número (CLAUDE.md: `.numero`). */
function Quantia({ s, singular, pluralForma }: { s: Soma; singular: string; pluralForma: string }) {
  return (
    <>
      {plural(s.quantidade, singular, pluralForma)} (<span className="numero">{formatarMoeda(s.valor)}</span>)
    </>
  );
}

const fica = (n: number) => (n === 1 ? 'Fica' : 'Ficam');

// Desfazer APAGA: cada falha diz o que se sabe sobre o que foi apagado. Só a
// sessão expirada garante que nada saiu — o proxy barrou antes da rota.
function textoFalhaDesfazer(falha: FalhaDeResposta): string {
  switch (falha.tipo) {
    case 'sessao_expirada':
      return 'Sua sessão expirou. Nada foi removido: entre de novo para continuar.';
    case 'sem_conexao':
      return 'Não foi possível falar com o servidor, e não há como saber se a importação foi desfeita. A lista abaixo mostra o estado atual.';
    case 'invalida':
      return `${mensagemDeFalha(falha, '')} Confira a lista abaixo antes de tentar de novo.`;
    case 'erro':
      return mensagemDeFalha(falha, 'Não foi possível desfazer a importação.');
  }
}

export default function ImportacoesRecentes({
  recarga,
  onAlterou,
}: {
  /** Mudou, relê a lista (o "Atualizar dados" da página). */
  recarga: number;
  onAlterou: () => void;
}) {
  const [lista, setLista] = useState<ImportacaoListada[] | null>(null);
  const [filtro, setFiltro] = useState<StatusDoLote | 'todas'>('todas');
  const [limite, setLimite] = useState(0);
  const [falhaLista, setFalhaLista] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [previa, setPrevia] = useState<PreviaDoDesfazer | null>(null);
  const [carregandoPrevia, setCarregandoPrevia] = useState(false);
  const [desfazendo, setDesfazendo] = useState(false);
  const [erro, setErro] = useState('');
  const [relatorio, setRelatorio] = useState<{ arquivo: string; r: RelatorioDoDesfazer } | null>(null);

  const carregar = useCallback(async () => {
    const leitura = await chamarApi<{ importacoes: ImportacaoListada[]; limite: number }>('/api/importacoes', {
      cache: 'no-store',
    });
    if (leitura.tipo === 'ok') {
      setLista(leitura.dados.importacoes);
      setLimite(leitura.dados.limite);
      setFalhaLista('');
    } else {
      setLista(null);
      setFalhaLista(mensagemDeFalha(leitura, 'Não foi possível carregar as importações.'));
    }
  }, []);

  useEffect(() => {
    // Mesmo padrão de fetch-on-mount da página de dados (ver o comentário lá).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar, recarga]);

  function fechar() {
    setAberta(null);
    setPrevia(null);
    setErro('');
  }

  async function pedirDesfazer(id: string) {
    setRelatorio(null);
    setErro('');
    setPrevia(null);
    setAberta(id);
    setCarregandoPrevia(true);
    const leitura = await chamarApi<PreviaDoDesfazer>(`/api/importacoes/${id}`, { cache: 'no-store' });
    if (leitura.tipo === 'ok') setPrevia(leitura.dados);
    else setErro(mensagemDeFalha(leitura, 'Não foi possível calcular o que seria desfeito. Nada foi removido.'));
    setCarregandoPrevia(false);
  }

  async function desfazer(imp: ImportacaoListada) {
    setDesfazendo(true);
    setErro('');
    const leitura = await chamarApi<{ relatorio: RelatorioDoDesfazer }>(`/api/importacoes/${imp.id}/desfazer`, {
      method: 'POST',
    });
    if (leitura.tipo === 'ok') {
      setRelatorio({ arquivo: imp.arquivo_nome ?? 'importação', r: leitura.dados.relatorio });
      fechar();
    } else {
      setErro(textoFalhaDesfazer(leitura));
    }
    setDesfazendo(false);
    // Sempre recarrega, inclusive na falha: o estado real é o que a lista mostra.
    await carregar();
    onAlterou();
  }

  // Só os estados que a lista tem. Se o filtrado sumir (a última "na fila" foi
  // desfeita), volta para todas em vez de mostrar uma lista vazia.
  const estados = [...new Set((lista ?? []).map((i) => i.status))];
  const filtroValido = filtro !== 'todas' && estados.includes(filtro) ? filtro : 'todas';
  const visiveis = (lista ?? []).filter((i) => filtroValido === 'todas' || i.status === filtroValido);

  return (
    <Painel
      id="importacoes"
      titulo="Importações"
      complemento={limite ? `As últimas ${limite} planilhas importadas` : undefined}
      icone={
        <Placa tom="marca" tamanho="md">
          <IconeImportar className="w-5 h-5" />
        </Placa>
      }
      acoes={
        estados.length > 1 && (
          <select
            aria-label="Filtrar importações"
            value={filtroValido}
            disabled={desfazendo}
            onChange={(e) => {
              // A confirmação aberta pode ser de uma linha que vai sumir.
              fechar();
              setFiltro(e.target.value as StatusDoLote | 'todas');
            }}
            className="h-11 sm:h-9 rounded-md border border-borda-forte bg-superficie px-3 text-base sm:text-corpo text-texto cursor-pointer"
          >
            <option value="todas">Todas</option>
            {estados.map((s) => (
              <option key={s} value={s}>
                {ESTADO[s]?.rotulo ?? s}
              </option>
            ))}
          </select>
        )
      }
    >
      {relatorio && (
        <div className="px-4 pt-3">
          <Aviso tom="marca" papel="status" titulo={`Importação desfeita: ${relatorio.arquivo}`}>
            <p>
              Saíram da fila <Quantia s={relatorio.r.removidos} singular="título" pluralForma="títulos" />.
              {relatorio.r.clientesRemovidos > 0 &&
                ` ${plural(relatorio.r.clientesRemovidos, 'cliente ficou', 'clientes ficaram')} sem nenhum título e ${
                  relatorio.r.clientesRemovidos === 1 ? 'saiu' : 'saíram'
                } também.`}
            </p>
            {relatorio.r.pagos.quantidade > 0 && (
              <p className="mt-1">
                {relatorio.r.pagos.quantidade === 1 ? 'Ficou' : 'Ficaram'}{' '}
                <Quantia s={relatorio.r.pagos} singular="título pago" pluralForma="títulos pagos" />.
              </p>
            )}
            {relatorio.r.emCobranca.quantidade > 0 && (
              <p className="mt-1">
                {relatorio.r.emCobranca.quantidade === 1 ? 'Ficou' : 'Ficaram'}{' '}
                <Quantia
                  s={relatorio.r.emCobranca}
                  singular="título com cobrança registrada"
                  pluralForma="títulos com cobrança registrada"
                />
                .
              </p>
            )}
          </Aviso>
        </div>
      )}

      {falhaLista ? (
        <div className="px-4 py-3">
          <Aviso tom="risco" acao={<Botao tamanho="sm" onClick={carregar}>Tentar de novo</Botao>}>
            {falhaLista}
          </Aviso>
        </div>
      ) : lista === null ? (
        <p className="px-4 py-3 text-corpo text-texto-suave" role="status">
          Carregando importações…
        </p>
      ) : lista.length === 0 ? (
        <p className="px-4 py-3 text-corpo text-texto-suave">Nenhuma importação confirmada ainda.</p>
      ) : (
        <ul className="divide-y divide-borda">
          {visiveis.map((imp) => {
            const estado = ESTADO[imp.status];
            const desfazivel = imp.status === 'confirmada' || imp.status === 'interrompida';
            const confirmando = aberta === imp.id;
            return (
              <li key={imp.id} className="px-4 py-3">
                {/* Uma grade por linha, com as mesmas medidas em todas: linhas e
                    datas formam coluna sem virar tabela no celular. */}
                <div className="grid grid-cols-[auto_1fr] lg:grid-cols-[auto_1fr_6.5rem_15.5rem_6rem] items-center gap-x-3 gap-y-2">
                  <Placa tom={imp.status === 'desfeita' ? 'neutro' : 'marca'} tamanho="md">
                    <IconeArquivo className="w-5 h-5" />
                  </Placa>
                  <p className="min-w-0 text-corpo font-medium text-texto break-all">
                    {imp.arquivo_nome ?? 'Arquivo sem nome'}{' '}
                    {estado && <Badge tom={estado.tom}>{estado.rotulo}</Badge>}
                  </p>
                  <p className="max-lg:col-start-2 flex items-center gap-2 text-legenda text-texto-suave">
                    <IconeCamadas className="w-4 h-4 shrink-0" />
                    {plural(imp.linhas_validas, 'linha', 'linhas')}
                  </p>
                  <p className="max-lg:col-start-2 flex items-center gap-2 text-legenda text-texto-suave">
                    <IconePromessa className="w-4 h-4 shrink-0" />
                    <span className="numero">
                      <span className="sr-only">Importada em </span>
                      {quando(imp.confirmada_em ?? imp.criado_em)}
                      {imp.desfeita_em && <span className="block">desfeita em {quando(imp.desfeita_em)}</span>}
                    </span>
                  </p>
                  {desfazivel && !confirmando && (
                    <Botao variante="secundario" tamanho="sm" className="max-lg:col-start-2 justify-self-start lg:justify-self-end" onClick={() => pedirDesfazer(imp.id)}>
                      Desfazer
                    </Botao>
                  )}
                </div>

                {confirmando && (
                  <ConfirmarDesfazer
                    previa={previa}
                    carregando={carregandoPrevia}
                    desfazendo={desfazendo}
                    erro={erro}
                    onConfirmar={() => desfazer(imp)}
                    onCancelar={fechar}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Painel>
  );
}

function ConfirmarDesfazer({
  previa,
  carregando,
  desfazendo,
  erro,
  onConfirmar,
  onCancelar,
}: {
  previa: PreviaDoDesfazer | null;
  carregando: boolean;
  desfazendo: boolean;
  erro: string;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  function cancelarComEsc(e: KeyboardEvent) {
    if (e.key === 'Escape' && !desfazendo) onCancelar();
  }
  const plano = previa?.plano;
  const nadaASair = plano !== undefined && plano.remover.quantidade === 0;

  return (
    <div
      role="group"
      aria-label="Confirmar: desfazer importação"
      onKeyDown={cancelarComEsc}
      className="mt-3 rounded-md border border-risco-200 bg-risco-50 px-3.5 py-3 space-y-2"
    >
      {carregando ? (
        <p className="text-corpo text-texto-suave" role="status">
          Calculando o que sai e o que fica…
        </p>
      ) : plano ? (
        <>
          {nadaASair ? (
            <p className="text-corpo font-semibold text-texto">
              Nenhum título desta importação está como ela deixou: todos já foram pagos ou têm cobrança
              registrada. Desfazer só marca a importação como desfeita.
            </p>
          ) : (
            <p className="text-corpo font-semibold text-risco-700">
              Remove da fila <Quantia s={plano.remover} singular="título" pluralForma="títulos" />. Não há como refazer: para trazê-los de
              volta, importe o arquivo de novo.
            </p>
          )}
          {(plano.pagos.quantidade > 0 || plano.emCobranca.quantidade > 0) && (
            <ul className="text-corpo text-texto list-disc pl-5 space-y-0.5">
              {plano.pagos.quantidade > 0 && (
                <li>
                  {fica(plano.pagos.quantidade)}{' '}
                  <Quantia s={plano.pagos} singular="título já pago" pluralForma="títulos já pagos" />.
                </li>
              )}
              {plano.emCobranca.quantidade > 0 && (
                <li>
                  {fica(plano.emCobranca.quantidade)}{' '}
                  <Quantia
                    s={plano.emCobranca}
                    singular="título com cobrança registrada"
                    pluralForma="títulos com cobrança registrada"
                  />
                  : o histórico é a prova de que a cobrança aconteceu.
                </li>
              )}
            </ul>
          )}
          <p className="text-legenda text-texto-suave">
            Clientes que ficarem sem nenhum título saem junto. Nome de cliente que a importação trocou não volta ao
            anterior.
          </p>
        </>
      ) : null}

      {erro && <p className="text-corpo text-risco-700">{erro}</p>}

      <div className="flex flex-wrap gap-2 pt-1">
        {plano && previa?.podeDesfazer && (
          <Botao variante="perigo" autoFocus carregando={desfazendo} onClick={onConfirmar}>
            {desfazendo ? 'Desfazendo…' : 'Sim, desfazer'}
          </Botao>
        )}
        <Botao variante="sutil" disabled={desfazendo} onClick={onCancelar}>
          Cancelar
        </Botao>
      </div>
    </div>
  );
}
