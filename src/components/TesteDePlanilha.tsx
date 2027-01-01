'use client';

import { useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import Aviso from '@/components/ui/Aviso';
import Badge, { tomDoPrazo } from '@/components/ui/Badge';
import { Botao } from '@/components/ui/Botao';
import { IconeArquivo, IconeImportar } from '@/components/ui/Icone';
import KpiCard from '@/components/ui/KpiCard';
import Painel from '@/components/ui/Painel';
import FormMapeamento from '@/components/FormMapeamento';
import TelefonesEscolhidos from '@/components/TelefonesEscolhidos';
import PerguntasDaPrevia from '@/components/PerguntasDaPrevia';
import { rotuloDoSeparador, type ArquivoAberto } from '@/lib/arquivo-csv';
import { abrirPlanilha, ensaiar, resumoDoEnsaio, type Parecer, type ResultadoDoEnsaio } from '@/lib/ensaio';
import { formatarData, formatarMoeda, formatarTelefone, plural, rotuloVencimento } from '@/lib/format';
import { LIMITE_DE_LINHAS } from '@/lib/limites-da-importacao';
import { amostrasPorColuna, type Mapeamento } from '@/lib/mapeamento';
import type { Respostas } from '@/lib/leitura-planilha';

// ---------------------------------------------------------------------------
// Teste com a planilha real de quem não tem acesso ao Atlas.
//
// Tudo acontece neste componente, no navegador: não há fetch, Server Action nem
// armazenamento local, e recarregar a página apaga tudo. Isso é a promessa que
// a tela faz à pessoa; antes de acrescentar qualquer envio aqui, mude a promessa.
// ---------------------------------------------------------------------------

type Etapa =
  | { tipo: 'inicio' }
  | { tipo: 'recusado'; motivo: string }
  | { tipo: 'aberto'; arquivo: ArquivoAberto; nome: string };

const VISIVEIS = 8;

export default function TesteDePlanilha() {
  const [etapa, setEtapa] = useState<Etapa>({ tipo: 'inicio' });
  const [mapeamento, setMapeamento] = useState<Mapeamento | null>(null);
  const [respostas, setRespostas] = useState<Respostas | undefined>();
  const [trocandoColunas, setTrocandoColunas] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const arquivo = etapa.tipo === 'aberto' ? etapa.arquivo : null;
  const ensaio = useMemo(
    () => (arquivo ? ensaiar(arquivo, { informado: mapeamento, respostas }) : null),
    [arquivo, mapeamento, respostas],
  );

  function reiniciar() {
    setEtapa({ tipo: 'inicio' });
    setMapeamento(null);
    setRespostas(undefined);
    setTrocandoColunas(false);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function abrir(file: File) {
    reiniciar();
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      setEtapa({ tipo: 'recusado', motivo: 'O navegador não conseguiu ler este arquivo. Escolha-o de novo.' });
      return;
    }
    const aberta = abrirPlanilha(bytes);
    setEtapa(
      aberta.ok
        ? { tipo: 'aberto', arquivo: aberta.arquivo, nome: file.name }
        : { tipo: 'recusado', motivo: aberta.motivo },
    );
  }

  function soltar(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setArrastando(false);
    const f = e.dataTransfer.files?.[0];
    if (f) abrir(f);
  }

  if (!arquivo || !ensaio || etapa.tipo !== 'aberto') {
    return (
      <div className="space-y-4">
        <Aviso titulo="A sua planilha não sai deste aparelho">
          A leitura acontece aqui no navegador. Nenhum nome, telefone ou valor é enviado ou guardado, nenhuma mensagem é
          mandada, e fechar a página apaga tudo.
        </Aviso>
        <label
          onDragEnter={(e) => {
            e.preventDefault();
            setArrastando(true);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={() => setArrastando(false)}
          onDrop={soltar}
          className={`block cursor-pointer rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors
                      focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-marca-500 ${
                        arrastando
                          ? 'border-marca-500 bg-marca-50'
                          : 'border-borda-forte bg-superficie hover:border-tinta-400 hover:bg-superficie-sutil'
                      }`}
        >
          <input
            ref={inputRef}
            type="file"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) abrir(f);
            }}
          />
          <IconeImportar className="w-6 h-6 mx-auto text-texto-suave" />
          <p className="mt-2 text-base font-normal text-texto">
            {arrastando ? 'Solte o arquivo aqui' : 'Escolha a sua planilha de contas a receber'}
          </p>
          <p className="mt-0.5 text-legenda text-texto-suave">
            Em CSV, com nome, telefone, valor e vencimento. No Excel: Arquivo › Salvar como › CSV.
            Até {LIMITE_DE_LINHAS}.
          </p>
        </label>
        {etapa.tipo === 'recusado' && (
          <>
            <Aviso tom="risco" titulo="O Atlas não conseguiu ler este arquivo">
              {etapa.motivo}
            </Aviso>
            <PainelDoResumo desfecho={{ tipo: 'recusado', motivo: etapa.motivo }} />
          </>
        )}
      </div>
    );
  }

  const headers = arquivo.semCabecalho ? null : arquivo.headers;

  if (ensaio.tipo === 'colunas' || trocandoColunas) {
    const sugestao = ensaio.tipo === 'pronto' ? ensaio.resultado.mapeamento : ensaio.tipo === 'colunas' ? ensaio.sugestao : ensaio.mapeamento;
    return (
      <div className="space-y-4">
        <FormMapeamento
          pedido={{
            precisaMapeamento: true,
            totalLinhas: arquivo.linhas.length,
            separadorDetectado: rotuloDoSeparador(arquivo.separador),
            colunasDoArquivo: arquivo.headers,
            amostras: amostrasPorColuna(arquivo.linhas.map((l) => l.celulas), arquivo.headers),
            sugestao,
            faltando: ensaio.tipo === 'colunas' ? ensaio.faltando : [],
            disputas: ensaio.tipo === 'colunas' ? ensaio.disputas : {},
            semCabecalho: arquivo.semCabecalho,
          }}
          nomeDoArquivo={etapa.nome}
          erro={null}
          guardaEscolha={false}
          analisando={false}
          onAnalisar={(m) => {
            setMapeamento(m);
            // As respostas eram sobre as colunas antigas.
            setRespostas(undefined);
            setTrocandoColunas(false);
          }}
          onCancelar={reiniciar}
        />
        {ensaio.tipo === 'colunas' && <PainelDoResumo desfecho={{ tipo: 'parou', em: 'colunas', headers }} />}
      </div>
    );
  }

  if (ensaio.tipo === 'perguntas') {
    return (
      <div className="space-y-4">
        <PerguntasDaPrevia
          situacoes={ensaio.situacoes}
          dataAmbigua={ensaio.dataAmbigua}
          analisando={false}
          erro={null}
          onResponder={setRespostas}
          onCancelar={reiniciar}
        />
        <PainelDoResumo desfecho={{ tipo: 'parou', em: 'perguntas', headers }} />
      </div>
    );
  }

  return (
    <Resultado
      nome={etapa.nome}
      resultado={ensaio.resultado}
      onTrocarColunas={() => setTrocandoColunas(true)}
      onOutra={reiniciar}
    />
  );
}

function Resultado({
  nome,
  resultado: r,
  onTrocarColunas,
  onOutra,
}: {
  nome: string;
  resultado: ResultadoDoEnsaio;
  onTrocarColunas: () => void;
  onOutra: () => void;
}) {
  const valorIgnorado = r.ignoradas.reduce((s, l) => s + (l.valor ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 min-w-0 text-corpo text-texto">
          <IconeArquivo className="w-4 h-4 shrink-0 text-marca-700" />
          <span className="break-all">{nome}</span>
          <span className="text-texto-suave shrink-0">· {plural(r.totalLinhas, 'linha', 'linhas')}</span>
        </p>
        <Botao tamanho="sm" onClick={onOutra}>
          Testar outra planilha
        </Botao>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard rotulo="Total lido" valor={r.totalValor} moeda nota="confere com a sua planilha?" />
        <KpiCard rotulo="Títulos lidos" valor={r.lidos.length} nota={`de ${plural(r.totalLinhas, 'linha', 'linhas')}`} />
        <KpiCard
          rotulo="Não lidas"
          valor={r.ignoradas.length}
          tom={r.ignoradas.length > 0 ? 'risco' : 'neutro'}
          nota={valorIgnorado > 0 ? `${formatarMoeda(valorIgnorado)} de fora` : 'linhas com problema'}
        />
      </div>

      {r.acentosPerdidos && (
        <Aviso tom="atencao" titulo="Há letras ilegíveis neste arquivo">
          Os acentos aparecem como � e já vieram assim. Exporte o arquivo de novo do sistema de origem.
        </Aviso>
      )}

      <TelefonesEscolhidos itens={r.telefonesEscolhidos} />

      {r.fusoes.length > 0 && (
        <Aviso
          tom="atencao"
          titulo={`${plural(r.fusoes.length, 'telefone junta', 'telefones juntam')} nomes diferentes num cliente só`}
        >
          <p>O telefone identifica o cliente: cada número abaixo receberia uma cobrança só.</p>
          <Lista
            itens={r.fusoes}
            className="mt-2 space-y-1"
            chave={(f) => f.telefone}
            linha={(f) => (
              <>
                <span className="numero">{formatarTelefone(f.telefone)}</span>: {f.nomes.join(', ')}
              </>
            )}
          />
        </Aviso>
      )}

      {r.lidos.length > 0 && (
        <Painel
          id="lidos"
          titulo="Confira o que foi lido"
          complemento="compare com a sua planilha"
          acoes={
            <Botao variante="sutil" tamanho="sm" onClick={onTrocarColunas}>
              Alterar colunas
            </Botao>
          }
        >
          <dl className="px-5 py-3 border-b border-borda text-legenda text-texto grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-texto-suave">Valor</dt>
            <dd>
              coluna “{r.mapeamento.valor}”, {r.leitura.valor}
            </dd>
            <dt className="text-texto-suave">Vencimento</dt>
            <dd>
              coluna “{r.mapeamento.data_vencimento}”, {r.leitura.data}
            </dd>
            {r.mapeamento.numero_nota && (
              <>
                <dt className="text-texto-suave">Nota</dt>
                <dd>coluna “{r.mapeamento.numero_nota}”</dd>
              </>
            )}
          </dl>
          <Lista
            itens={r.lidos}
            chave={(l) => l.linha}
            linha={(l) => (
              <div className="flex items-baseline justify-between gap-4 text-corpo text-texto">
                <div className="min-w-0">
                  <p className="break-words">{l.nome}</p>
                  <p className="text-legenda text-texto-suave">
                    Linha <span className="numero">{l.linha}</span> ·{' '}
                    <span className="numero whitespace-nowrap">{formatarTelefone(l.telefone)}</span>
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="numero">{formatarMoeda(l.valor)}</p>
                  <p className="text-legenda text-texto-suave">
                    vence <span className="numero">{formatarData(l.dataVencimento)}</span>
                  </p>
                </div>
              </div>
            )}
          />
        </Painel>
      )}

      {(r.ignoradas.length > 0 || r.fora.length > 0 || r.duplicatas > 0) && (
        <Painel id="de-fora" titulo="O que ficou de fora" complemento="deveria mesmo ficar?">
          {r.duplicatas > 0 && (
            <p className="px-5 py-2.5 border-b border-borda text-corpo text-texto">
              {plural(r.duplicatas, 'linha repetida', 'linhas repetidas')}, com o mesmo telefone, valor e vencimento de
              outra.
            </p>
          )}
          {r.fora.map((f) => (
            <p key={f.motivo} className="px-5 py-2.5 border-b border-borda text-corpo text-texto break-words">
              {f.motivo}: {plural(f.quantidade, 'título', 'títulos')}
              {f.valor > 0 && <span className="numero text-texto-suave"> · {formatarMoeda(f.valor)}</span>}
            </p>
          ))}
          <Lista
            itens={r.ignoradas}
            chave={(l) => l.linha}
            linha={(l) => (
              <>
                <p className="text-corpo text-texto break-words">
                  <span className="numero text-texto-suave">Linha {l.linha}</span> — {l.nome}
                  {l.valor !== null && <span className="numero text-texto-suave"> · {formatarMoeda(l.valor)}</span>}
                </p>
                <p className="text-legenda text-risco-700 mt-0.5 break-words">{l.motivo}</p>
              </>
            )}
          />
        </Painel>
      )}

      {r.lidos.length > 0 && (
        <Painel
          id="fila"
          titulo="Quem o Atlas diria para cobrar hoje"
          complemento={r.fila.length > 0 ? `${plural(r.fila.length, 'cliente', 'clientes')}, do mais urgente ao menos` : undefined}
        >
          {r.fila.length === 0 && (
            <p className="px-5 py-3 text-corpo text-texto">
              Ninguém hoje: nenhum título lido está vencido ou vence nos próximos 3 dias.
            </p>
          )}
          <Lista
            itens={r.fila}
            chave={(g) => g.cliente.id}
            linha={(g) => (
              <details>
                <summary className="cursor-pointer text-corpo text-texto">
                  <span className="font-normal break-words">{g.cliente.nome}</span>{' '}
                  <span className="numero whitespace-nowrap">{formatarMoeda(g.valorTotal)}</span>{' '}
                  <Badge tom={tomDoPrazo(g.diasAtrasoMax)}>{rotuloVencimento(g.diasAtrasoMax, 'curto')}</Badge>
                  <span className="block mt-1 text-legenda text-texto-suave underline">Ver a mensagem</span>
                </summary>
                <p className="mt-2 border-l-2 border-borda-forte pl-3 text-corpo text-texto leading-relaxed whitespace-pre-line">
                  {g.mensagemConsolidada}
                </p>
              </details>
            )}
          />
          {r.maisAdiante > 0 && (
            <p className="px-5 py-2.5 border-t border-borda text-legenda text-texto-suave">
              {plural(r.maisAdiante, 'título vence', 'títulos vencem')} mais adiante e só{' '}
              {r.maisAdiante === 1 ? 'entraria' : 'entrariam'} na lista quando faltarem 3 dias.
            </p>
          )}
        </Painel>
      )}

      <PainelDoResumo desfecho={{ tipo: 'pronto', resultado: r }} />
    </div>
  );
}

function Lista<T>({
  itens,
  chave,
  linha,
  className = 'divide-y divide-borda',
}: {
  itens: T[];
  chave: (item: T) => string | number;
  linha: (item: T) => ReactNode;
  className?: string;
}) {
  // De cem em cem: uma planilha de 20 mil linhas travaria o celular de uma vez.
  const [quantos, setQuantos] = useState(VISIVEIS);
  const dentroDePainel = className.includes('divide-y');
  return (
    <>
      <ul className={className}>
        {itens.slice(0, quantos).map((item) => (
          <li key={chave(item)} className={dentroDePainel ? 'px-5 py-2.5' : undefined}>
            {linha(item)}
          </li>
        ))}
      </ul>
      {itens.length > quantos && (
        <div className={dentroDePainel ? 'px-5 py-2.5 border-t border-borda' : 'mt-2'}>
          <Botao variante="sutil" tamanho="sm" onClick={() => setQuantos((q) => q + 100)}>
            Mostrar mais ({itens.length - quantos})
          </Botao>
        </div>
      )}
    </>
  );
}

function PainelDoResumo({ desfecho }: { desfecho: Parameters<typeof resumoDoEnsaio>[0] }) {
  const [parecer, setParecer] = useState<Parecer>({ acertou: null, comentario: '' });
  const [copia, setCopia] = useState<'copiado' | 'falhou' | null>(null);
  const textoRef = useRef<HTMLTextAreaElement>(null);
  const texto = resumoDoEnsaio(desfecho, parecer);

  function mudar(p: Partial<Parecer>) {
    setParecer((atual) => ({ ...atual, ...p }));
    setCopia(null);
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopia('copiado');
    } catch {
      // Sem permissão de área de transferência: deixa o texto selecionado.
      textoRef.current?.select();
      setCopia('falhou');
    }
  }

  return (
    <Painel id="resumo" titulo="Conte como foi" complemento="para quem enviou este teste a você">
      <div className="px-5 py-3 space-y-3">
        {desfecho.tipo === 'pronto' && (
          <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2 text-corpo text-texto">
            <legend className="font-normal mb-1.5">O Atlas leu a sua planilha certo?</legend>
            {(['sim', 'nao'] as const).map((v) => (
              <label key={v} className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="acertou"
                  checked={parecer.acertou === v}
                  onChange={() => mudar({ acertou: v })}
                  className="accent-marca-700"
                />
                {v === 'sim' ? 'Sim' : 'Não'}
              </label>
            ))}
          </fieldset>
        )}
        <label className="block text-corpo font-normal text-texto">
          O que veio errado ou confuso? <span className="font-normal text-texto-suave">Não escreva nomes de clientes.</span>
          <textarea
            rows={2}
            value={parecer.comentario}
            onChange={(e) => mudar({ comentario: e.target.value })}
            className="mt-1.5 block w-full rounded-md border border-borda-forte bg-superficie px-2.5 py-1.5 text-corpo font-normal text-texto"
          />
        </label>
        <label className="block text-corpo font-normal text-texto">
          Resumo para mandar{' '}
          <span className="font-normal text-texto-suave">
            Sem nomes, telefones nem valores de clientes. Confira antes de enviar.
          </span>
          <textarea
            ref={textoRef}
            readOnly
            rows={Math.min(texto.split('\n').length + 1, 18)}
            value={texto}
            className="mt-1.5 block w-full rounded-md border border-borda bg-superficie-sutil px-2.5 py-1.5 text-corpo font-normal text-texto"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Botao variante="primario" onClick={copiar}>
            Copiar resumo
          </Botao>
          <p role="status" className="text-corpo text-texto-suave">
            {copia === 'copiado' && 'Copiado. Agora cole na conversa com quem mandou o teste.'}
            {copia === 'falhou' && 'O navegador não deixou copiar. O texto está selecionado: copie-o por ali.'}
          </p>
        </div>
      </div>
    </Painel>
  );
}
