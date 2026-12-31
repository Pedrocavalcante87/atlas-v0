'use client';

import { useState, useRef, type DragEvent } from 'react';
import Link from 'next/link';
import { formatarMoeda as moeda, formatarData, formatarTelefone, plural } from '@/lib/format';
import { chamarApi, mensagemDeFalha, type FalhaDeResposta } from '@/lib/resposta-http';
import Pagina from '@/components/ui/Pagina';
import CabecalhoPagina from '@/components/ui/CabecalhoPagina';
import Painel from '@/components/ui/Painel';
import PerguntasDaPrevia from '@/components/PerguntasDaPrevia';
import type { PerguntaDeSituacao, Respostas } from '@/lib/leitura-planilha';
import Aviso from '@/components/ui/Aviso';
import KpiCard from '@/components/ui/KpiCard';
import Badge from '@/components/ui/Badge';
import { Botao, estiloBotao } from '@/components/ui/Botao';
import { IconeArquivo, IconeImportar } from '@/components/ui/Icone';
import {
  CAMPOS,
  ROTULO_DO_CAMPO,
  type Campo,
  type Mapeamento,
  type OrigemDoMapeamento,
  type FusaoPorTelefone,
} from '@/lib/mapeamento';

// ---------------------------------------------------------------------------
// Importação de planilha — dois passos, e o fluxo NÃO mudou nesta tela:
// escolher arquivo → prévia (nada gravado) → confirmar → relatório. Ela foi
// repaginada, não redesenhada: a tela de mapeamento de colunas é o centro da
// Fase 1 do PLANEJAMENTO.md e não pode nascer aqui por acidente.
//
// O que mudou foi o que a prévia MOSTRA: além das contagens, uma amostra das
// linhas como o sistema as leu. É a única chance de o usuário perceber que um
// valor ou uma data foi interpretado errado antes de gravar.
//
// Desde a etapa 3 (PLANEJAMENTO.md §14) há um passo a mais, só quando preciso:
// se o sistema não reconhece as colunas, a análise devolve `precisaMapeamento`
// e a tela pede para a pessoa escolher qual coluna é qual. O arquivo é
// reenviado com a escolha; nada é gravado até a confirmação, como antes.
// ---------------------------------------------------------------------------

interface BreakdownGroup {
  count: number;
  valor: number;
}

interface LinhaIgnorada {
  linha: number;
  nome: string;
  motivo: string;
  /** O valor da célula, quando deu para ler: dinheiro que ficou de fora. */
  valor: number | null;
}

interface LinhaValida {
  linha: number;
  nome: string;
  telefone: string;
  valor: number;
  dataVencimento: string;
}

interface PreviewResult {
  message: string;
  totalLinhas: number;
  count: number;
  duplicatas: number;
  /** Iguais a um título já pago: só entram se a pessoa marcar que são cobrança nova. */
  jaPagas: LinhaValida[];
  errors: string[];
  linhasIgnoradas: LinhaIgnorada[];
  /** Pagos, cancelados etc., pelo que a planilha dizia. */
  fora: { motivo: string; quantidade: number; valor: number }[];
  acentosPerdidos: boolean;
  maioresValores: LinhaValida[];
  colunasDetectadas: Record<string, string>;
  separadorDetectado: string;
  /** Como a coluna de valor e a de vencimento foram lidas — decidido pela coluna inteira. */
  leituraDetectada: { valor: string; data: string };
  breakdown: {
    vencidos: BreakdownGroup;
    preventivos: BreakdownGroup;
    futuros: BreakdownGroup;
  };
  totalValor: number;
  /** O lote gravado pela prévia; a confirmação manda só este id. Nulo quando não há o que importar. */
  importacaoId: string | null;
  /** As primeiras linhas lidas, para a pessoa conferir a leitura. As demais ficam no lote. */
  amostra: LinhaValida[];
  /** Quem decidiu as colunas: a pessoa agora, a escolha lembrada, ou os nomes reconhecidos. */
  origemMapeamento: OrigemDoMapeamento;
  mapeamento: Mapeamento;
  colunasDoArquivo: string[];
  amostras: Record<string, string[]>;
  /** Telefones que juntam nomes diferentes num cliente só (PLANEJAMENTO.md §12.4). */
  fusoes: FusaoPorTelefone[];
}

/** A análise não soube qual coluna é qual e pede a escolha. Nada foi gravado. */
interface PedidoDeMapeamento {
  precisaMapeamento: true;
  totalLinhas: number;
  separadorDetectado: string;
  colunasDoArquivo: string[];
  amostras: Record<string, string[]>;
  sugestao: Partial<Record<Campo, string | null>>;
  faltando: Campo[];
  /** Campos com mais de uma coluna possível, e quais. */
  disputas: Partial<Record<Campo, string[]>>;
  semCabecalho: boolean;
}

/** O arquivo admite mais de uma leitura e só a pessoa sabe qual vale. Nada foi gravado. */
interface PedidoDeResposta {
  precisaResposta: true;
  mapeamento: Mapeamento | null;
  situacoes: PerguntaDeSituacao[];
  dataAmbigua: string | null;
}

type RespostaDaAnalise = PreviewResult | PedidoDeMapeamento | PedidoDeResposta;

function pedeResposta(r: RespostaDaAnalise): r is PedidoDeResposta {
  return (r as PedidoDeResposta).precisaResposta === true;
}

function pedeMapeamento(r: RespostaDaAnalise): r is PedidoDeMapeamento {
  return (r as PedidoDeMapeamento).precisaMapeamento === true;
}

interface ConfirmResult {
  /** completo = tudo gravado; parcial = algo foi recusado; indisponivel = o banco não respondeu. */
  resultado: 'completo' | 'parcial' | 'indisponivel';
  count: number;
  duplicatas: number;
  jaPagas: number;
  naoGravadas: number;
  errors: string[];
  message: string;
}

interface FilePreview {
  linhas: number;
  separador: string;
}

/** Quantas linhas lidas a prévia mostra antes de pedir confirmação. */
const LINHAS_NA_AMOSTRA = 8;
/** Quantas linhas ignoradas aparecem antes de "mostrar todas". */
const IGNORADAS_VISIVEIS = 10;

/** O 503 da confirmação traz o relatório do que chegou a ser gravado. */
function ehRelatorio(dados: unknown): dados is ConfirmResult {
  return (
    dados !== null &&
    typeof dados === 'object' &&
    typeof (dados as { resultado?: unknown }).resultado === 'string'
  );
}

// A confirmação GRAVA, então cada falha precisa dizer o que pode ter
// acontecido com o banco — "tente de novo" sem isso convida a importar duas
// vezes sem saber se a primeira entrou (é seguro, mas o usuário não sabe).
function textoFalhaConfirmacao(falha: FalhaDeResposta): string {
  switch (falha.tipo) {
    case 'sessao_expirada':
      // O proxy barrou a requisição antes da rota: nada foi gravado.
      return 'Sua sessão expirou antes da confirmação. Nada foi gravado: entre de novo e importe o arquivo outra vez.';
    case 'sem_conexao':
      return (
        'Não foi possível falar com o servidor, e não há como saber se a importação chegou a começar. ' +
        'Confira a lista do dia; importar o mesmo arquivo de novo é seguro, porque o que já entrou é reconhecido como duplicata.'
      );
    case 'invalida':
      return (
        `${mensagemDeFalha(falha, '')} Confira a lista do dia antes de tentar de novo; ` +
        'importar o mesmo arquivo outra vez não duplica títulos.'
      );
    case 'erro':
      return mensagemDeFalha(falha, 'Erro ao confirmar importação.');
  }
}

/**
 * Contagem instantânea, antes de enviar. Ingênua de propósito (só a primeira
 * linha decide o separador) — quem decide de verdade é o PapaParse no
 * servidor; isto só dá retorno imediato ao escolher o arquivo.
 */
function analisarCSVLocal(text: string): FilePreview {
  const primeiraLinha = text.split('\n')[0] ?? '';
  const separador = primeiraLinha.includes(';')
    ? 'ponto e vírgula (;)'
    : primeiraLinha.includes('\t')
    ? 'tabulação'
    : primeiraLinha.includes('|')
    ? 'barra vertical (|)'
    : 'vírgula (,)';
  const linhas = Math.max(0, text.trim().split('\n').filter((l) => l.trim()).length - 1);
  return { linhas, separador };
}

/**
 * Planilha do Excel não é CSV — e a mensagem precisa dizer como resolver.
 * Só o Excel é barrado aqui: `.txt` passa, porque há sistema que exporta
 * texto separado com essa extensão e o servidor sempre o aceitou. Quem
 * decide se o conteúdo presta continua sendo a análise no servidor.
 */
function problemaNoTipo(arquivo: File): string | null {
  const nome = arquivo.name.toLowerCase();
  if (nome.endsWith('.xlsx') || nome.endsWith('.xls') || nome.endsWith('.ods')) {
    return 'Este arquivo é uma planilha, não um CSV. Abra-o no Excel e use Arquivo › Salvar como › CSV, depois importe o arquivo salvo.';
  }
  return null;
}

const COLUNAS_ESPERADAS = [
  { col: 'nome', desc: 'Nome do cliente' },
  { col: 'telefone', desc: 'Com ou sem máscara, com ou sem DDI' },
  { col: 'valor', desc: '1500,00 · R$ 1.500,00 · 1500.00' },
  { col: 'data_vencimento', desc: 'DD/MM/AAAA ou AAAA-MM-DD' },
];

export default function UploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [confirmResult, setConfirmResult] = useState<ConfirmResult | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState('');
  const [sessaoExpirada, setSessaoExpirada] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [pedido, setPedido] = useState<PedidoDeMapeamento | null>(null);
  const [perguntas, setPerguntas] = useState<PedidoDeResposta | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFileSelect(selectedFile: File) {
    setResult(null);
    setPedido(null);
    setPerguntas(null);
    setConfirmResult(null);
    setError('');
    setSessaoExpirada(false);

    const problema = problemaNoTipo(selectedFile);
    if (problema) {
      setFile(null);
      setPreview(null);
      setError(problema);
      return;
    }

    setFile(selectedFile);
    // A leitura local é só uma prévia informativa; se o navegador não
    // conseguir ler o arquivo, a análise no servidor ainda decide.
    try {
      setPreview(analisarCSVLocal(await selectedFile.text()));
    } catch {
      setPreview(null);
    }
  }

  function soltar(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setArrastando(false);
    const arquivo = e.dataTransfer.files?.[0];
    if (arquivo) handleFileSelect(arquivo);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await analisar();
  }

  /** Envia o arquivo para análise; com `mapeamento`, as colunas são as escolhidas na tela. */
  async function analisar(mapeamento?: Mapeamento | null, respostas?: Respostas) {
    if (!file) return;
    setLoading(true);
    setError('');
    setSessaoExpirada(false);
    setConfirmResult(null);

    const formData = new FormData();
    formData.append('file', file);
    if (mapeamento) formData.append('mapeamento', JSON.stringify(mapeamento));
    if (respostas) formData.append('respostas', JSON.stringify(respostas));

    // Antes: `await res.json()` sem tratamento. Sem sessão, a resposta é um
    // 404 em texto puro (ver lib/resposta-http.ts), o parse lançava e o botão
    // ficava em "Analisando..." para sempre. A análise só grava o lote da
    // prévia — nada na fila —, então qualquer falha aqui é segura de repetir.
    const leitura = await chamarApi<RespostaDaAnalise>('/api/upload-csv', { method: 'POST', body: formData });

    if (leitura.tipo === 'ok') {
      const dados = leitura.dados;
      const proximo = pedeMapeamento(dados) ? 'colunas' : pedeResposta(dados) ? 'perguntas' : 'previa';
      setPedido(proximo === 'colunas' ? (dados as PedidoDeMapeamento) : null);
      setPerguntas(proximo === 'perguntas' ? (dados as PedidoDeResposta) : null);
      setResult(proximo === 'previa' ? (dados as PreviewResult) : null);
    } else {
      setError(mensagemDeFalha(leitura, 'Não foi possível analisar o arquivo.'));
      setSessaoExpirada(leitura.tipo === 'sessao_expirada');
    }
    setLoading(false);
  }

  async function handleConfirmar(linhasAutorizadas: number[]) {
    if (!result) return;
    setConfirmando(true);
    setError('');
    setSessaoExpirada(false);

    const leitura = await chamarApi<ConfirmResult>('/api/upload-csv/confirmar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ importacaoId: result.importacaoId, linhasAutorizadas }),
    });

    // 503 com `resultado` é indisponibilidade da dependência, não CSV inválido:
    // o relatório existe e pode até ter linhas gravadas antes da queda, então
    // vai para a tela de resultado (em vermelho), não para o erro de formulário.
    if (leitura.tipo === 'ok') {
      setConfirmResult(leitura.dados);
    } else if (leitura.tipo === 'erro' && ehRelatorio(leitura.dados)) {
      setConfirmResult(leitura.dados);
    } else {
      // Este erro aparece NA PRÉVIA. Antes ele ia para um aviso que só existia
      // no formulário inicial: o usuário clicava em confirmar e nada acontecia.
      setError(textoFalhaConfirmacao(leitura));
      setSessaoExpirada(leitura.tipo === 'sessao_expirada');
    }
    setConfirmando(false);
  }

  /** "Alterar colunas" na prévia: volta à escolha, partindo do que foi usado. */
  function alterarColunas() {
    if (!result) return;
    setPedido({
      precisaMapeamento: true,
      totalLinhas: result.totalLinhas,
      separadorDetectado: result.separadorDetectado,
      colunasDoArquivo: result.colunasDoArquivo,
      amostras: result.amostras,
      sugestao: result.mapeamento,
      faltando: [],
      disputas: {},
      semCabecalho: false,
    });
    setResult(null);
    setError('');
  }

  function reiniciar() {
    setResult(null);
    setPedido(null);
    setPerguntas(null);
    setConfirmResult(null);
    setError('');
    setSessaoExpirada(false);
    setFile(null);
    setPreview(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <Pagina>
      <CabecalhoPagina
        titulo="Importar planilha"
        descricao="Suba um CSV de contas a receber. Nada entra na fila antes da sua confirmação."
      />

      {confirmResult ? (
        <RelatorioFinal result={confirmResult} onNovo={reiniciar} />
      ) : perguntas ? (
        <PerguntasDaPrevia
          situacoes={perguntas.situacoes}
          dataAmbigua={perguntas.dataAmbigua}
          analisando={loading}
          erro={error && <AvisoDeFalha erro={error} sessaoExpirada={sessaoExpirada} />}
          onResponder={(r) => analisar(perguntas.mapeamento, r)}
          onCancelar={reiniciar}
        />
      ) : pedido ? (
        <FormMapeamento
          pedido={pedido}
          nomeDoArquivo={file?.name ?? ''}
          erro={error}
          sessaoExpirada={sessaoExpirada}
          analisando={loading}
          onAnalisar={analisar}
          onCancelar={reiniciar}
        />
      ) : result ? (
        <Previa
          result={result}
          erro={error}
          sessaoExpirada={sessaoExpirada}
          confirmando={confirmando}
          onConfirmar={handleConfirmar}
          onCancelar={reiniciar}
          onAlterarColunas={alterarColunas}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-5 md:items-start">
          <form onSubmit={handleSubmit} className="md:col-span-3 space-y-3">
            {/* O `label` inteiro é a área de clique e de soltar. O input fica
                `sr-only`, não `hidden`: escondido com display:none ele saía da
                ordem do Tab, e quem usa teclado não conseguia escolher arquivo. */}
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
                accept=".csv,.txt,text/csv,text/plain"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileSelect(f);
                }}
              />
              {file ? (
                <>
                  <IconeArquivo className="w-6 h-6 mx-auto text-marca-700" />
                  <p className="mt-2 text-base font-medium text-texto break-all">{file.name}</p>
                  <p className="mt-0.5 text-legenda text-texto-suave">
                    <span className="numero">{(file.size / 1024).toFixed(1)}</span> KB
                    {preview && (
                      <>
                        {' · '}
                        {plural(preview.linhas, 'linha', 'linhas')} · separador {preview.separador}
                      </>
                    )}
                  </p>
                  <p className="mt-3 text-legenda text-texto-suave underline">Trocar arquivo</p>
                </>
              ) : (
                <>
                  <IconeImportar className="w-6 h-6 mx-auto text-texto-suave" />
                  <p className="mt-2 text-base font-medium text-texto">
                    {arrastando ? 'Solte o arquivo aqui' : 'Arraste o arquivo ou clique para escolher'}
                  </p>
                  <p className="mt-0.5 text-legenda text-texto-suave">
                    Arquivo .csv — exporte do seu sistema ou salve a planilha como CSV
                  </p>
                </>
              )}
            </label>

            {error && <AvisoDeFalha erro={error} sessaoExpirada={sessaoExpirada} />}

            <Botao type="submit" variante="primario" tamanho="lg" largura disabled={!file} carregando={loading}>
              {loading ? 'Analisando…' : 'Analisar planilha'}
            </Botao>
            <p className="text-legenda text-texto-suave text-center">
              A análise só lê o arquivo. Nada entra na fila até você confirmar na próxima etapa.
            </p>
          </form>

          <aside className="md:col-span-2">
            <Painel id="colunas" titulo="Colunas esperadas">
              <dl className="px-4 py-3 space-y-2.5">
                {COLUNAS_ESPERADAS.map(({ col, desc }) => (
                  <div key={col} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <dt>
                      <code className="text-legenda font-mono bg-superficie-afundada text-texto px-1.5 py-0.5 rounded-sm">
                        {col}
                      </code>
                    </dt>
                    <dd className="text-legenda text-texto-suave">{desc}</dd>
                  </div>
                ))}
              </dl>
              <p className="px-4 pb-3.5 text-legenda text-texto-suave leading-relaxed">
                O nome da coluna não precisa ser exato: o sistema reconhece mais de 70 variações, como{' '}
                <code className="font-mono">CLIENTE</code>, <code className="font-mono">CELULAR</code>,{' '}
                <code className="font-mono">VL_TOTAL</code> e <code className="font-mono">VENCTO</code>. Se não
                reconhecer, ele pergunta qual coluna é qual e lembra a sua escolha na próxima vez. Colunas a mais
                são ignoradas.
              </p>
            </Painel>
          </aside>
        </div>
      )}
    </Pagina>
  );
}

function AvisoDeFalha({ erro, sessaoExpirada }: { erro: string; sessaoExpirada: boolean }) {
  return (
    <Aviso
      tom="risco"
      acao={
        sessaoExpirada ? (
          <Link href="/login" className={estiloBotao('secundario', 'sm')}>
            Entrar de novo
          </Link>
        ) : undefined
      }
    >
      <span className="whitespace-pre-wrap">{erro}</span>
    </Aviso>
  );
}

// ---------------------------------------------------------------------------
// Prévia — mostra o que SERIA importado, mas ainda não gravou nada.
// ---------------------------------------------------------------------------
function Previa({
  result,
  erro,
  sessaoExpirada,
  confirmando,
  onConfirmar,
  onCancelar,
  onAlterarColunas,
}: {
  result: PreviewResult;
  erro: string;
  sessaoExpirada: boolean;
  confirmando: boolean;
  onConfirmar: (linhasAutorizadas: number[]) => void;
  onCancelar: () => void;
  onAlterarColunas: () => void;
}) {
  const [todasIgnoradas, setTodasIgnoradas] = useState(false);
  const [autorizadas, setAutorizadas] = useState<ReadonlySet<number>>(new Set());
  const totalAGravar = result.count + autorizadas.size;
  const valorAutorizado = result.jaPagas.reduce((soma, l) => (autorizadas.has(l.linha) ? soma + l.valor : soma), 0);
  const totalIgnoradas = result.linhasIgnoradas.length;
  const valorIgnorado = result.linhasIgnoradas.reduce((s, l) => s + (l.valor ?? 0), 0);
  const temProblemas = totalIgnoradas > 0 || result.duplicatas > 0;
  const amostra = result.amostra.slice(0, LINHAS_NA_AMOSTRA);
  const ignoradasVisiveis = todasIgnoradas
    ? result.linhasIgnoradas
    : result.linhasIgnoradas.slice(0, IGNORADAS_VISIVEIS);

  return (
    <div className="space-y-4">
      <Aviso tom="atencao" titulo="Prévia: nada entrou na fila ainda">
        Confira os números e a amostra abaixo. Só o botão &ldquo;Confirmar importação&rdquo; grava no banco.
      </Aviso>

      <div className="grid grid-cols-3 gap-3">
        <KpiCard rotulo="Prontos" valor={result.count} nota="títulos para importar" />
        <KpiCard
          rotulo="Duplicatas"
          valor={result.duplicatas}
          tom={result.duplicatas > 0 ? 'atencao' : 'neutro'}
          nota="já estão no sistema"
        />
        <KpiCard
          rotulo="Ignoradas"
          valor={totalIgnoradas}
          tom={totalIgnoradas > 0 ? 'risco' : 'neutro'}
          nota={valorIgnorado > 0 ? `${moeda(valorIgnorado)} sem cobrar` : 'linhas com problema'}
        />
      </div>

      {result.acentosPerdidos && (
        <Aviso tom="atencao" titulo="Há letras ilegíveis neste arquivo">
          Os acentos aparecem como � e já vieram assim. Os nomes iriam errados na mensagem: exporte o arquivo de novo do
          sistema de origem antes de confirmar.
        </Aviso>
      )}

      {result.fora.length > 0 && (
        <Painel id="ja-resolvidos" titulo="Não serão cobrados" complemento="pela situação que está na planilha">
          <ul className="divide-y divide-borda">
            {result.fora.map((f) => (
              <li key={f.motivo} className="px-4 py-2.5 flex items-baseline justify-between gap-4 text-corpo text-texto">
                <span className="min-w-0 break-words">
                  {f.motivo} <span className="text-texto-suave">· {plural(f.quantidade, 'título', 'títulos')}</span>
                </span>
                {f.valor > 0 && <span className="numero shrink-0 text-texto-suave">{moeda(f.valor)}</span>}
              </li>
            ))}
          </ul>
        </Painel>
      )}

      {result.fusoes.length > 0 && <AvisoDeFusao fusoes={result.fusoes} />}

      <Painel
        id="arquivo"
        titulo="Arquivo"
        complemento={`${plural(result.totalLinhas, 'linha', 'linhas')} · separador ${result.separadorDetectado}`}
        acoes={
          <Botao variante="sutil" tamanho="sm" disabled={confirmando} onClick={onAlterarColunas}>
            Alterar colunas
          </Botao>
        }
      >
        <div className="px-4 py-3">
          <p className="text-legenda text-texto-suave mb-2">{ORIGEM_DAS_COLUNAS[result.origemMapeamento]}</p>
          <ul className="flex flex-wrap gap-1.5">
            {Object.entries(result.colunasDetectadas).map(([canonica, lida]) => (
              <li key={canonica}>
                <code className="text-legenda font-mono bg-superficie-afundada text-texto px-1.5 py-0.5 rounded-sm">
                  {lida}
                </code>
              </li>
            ))}
          </ul>
          <p className="text-legenda text-texto-suave mt-3 mb-1">Como os números e as datas foram lidos</p>
          <dl className="text-legenda text-texto grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-texto-suave">Valor</dt>
            <dd>{result.leituraDetectada.valor}</dd>
            <dt className="text-texto-suave">Vencimento</dt>
            <dd>{result.leituraDetectada.data}</dd>
          </dl>
        </div>
      </Painel>

      {result.count > 0 && (
        <>
          <Painel
            id="analise"
            titulo="O que entra na fila"
            complemento={
              <>
                total <span className="numero font-medium text-texto">{moeda(result.totalValor)}</span>
                {valorAutorizado > 0 && (
                  <>
                    {' '}
                    + <span className="numero font-medium text-texto">{moeda(valorAutorizado)}</span> marcados abaixo
                  </>
                )}
              </>
            }
          >
            <div className="divide-y divide-borda">
              <LinhaDaAnalise
                tom="risco"
                rotulo="Já vencidos — cobrar hoje"
                dica="Entram na lista do dia como vencidos"
                grupo={result.breakdown.vencidos}
                total={result.totalValor}
              />
              <LinhaDaAnalise
                tom="neutro"
                rotulo="Vencem em até 3 dias — enviar lembrete"
                dica="Entram na lista do dia como a vencer"
                grupo={result.breakdown.preventivos}
                total={result.totalValor}
              />
              <LinhaDaAnalise
                tom="fraco"
                rotulo="Vencimento mais adiante"
                dica="Entram na lista quando faltarem 3 dias"
                grupo={result.breakdown.futuros}
                total={result.totalValor}
              />
            </div>
          </Painel>

          <Painel
            id="amostra"
            titulo="Amostra"
            complemento={
              result.count > amostra.length
                ? `as primeiras ${amostra.length} de ${result.count} linhas, como o sistema as leu`
                : 'como o sistema leu cada linha'
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-borda bg-cabecalho">
                    {['Linha', 'Cliente', 'Telefone', 'Valor', 'Vencimento'].map((c) => (
                      <th
                        key={c}
                        scope="col"
                        className={`px-3 py-2 text-legenda font-medium text-texto-suave uppercase tracking-[0.04em] whitespace-nowrap ${
                          c === 'Valor' ? 'text-right' : 'text-left'
                        } ${c === 'Linha' || c === 'Telefone' ? 'hidden sm:table-cell' : ''}`}
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {amostra.map((l) => (
                    <tr key={l.linha} className="border-b border-borda last:border-0">
                      <td className="px-3 py-2 text-corpo text-texto-suave numero hidden sm:table-cell">{l.linha}</td>
                      <td className="px-3 py-2 text-corpo text-texto w-full max-w-0 sm:w-auto sm:max-w-56 truncate">{l.nome}</td>
                      <td className="px-3 py-2 text-corpo text-texto-suave numero whitespace-nowrap hidden sm:table-cell">
                        {formatarTelefone(l.telefone)}
                      </td>
                      <td className="px-3 py-2 text-corpo text-texto numero text-right whitespace-nowrap">
                        {moeda(l.valor)}
                      </td>
                      <td className="px-3 py-2 text-corpo text-texto-suave numero whitespace-nowrap">
                        {formatarData(l.dataVencimento)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Painel>
        </>
      )}

      {result.count > amostra.length && (
        <Painel id="maiores" titulo="Maiores valores" complemento="confira se algum está alto demais">
          <ul className="divide-y divide-borda">
            {result.maioresValores.map((l) => (
              <li key={l.linha} className="px-4 py-2.5 flex items-baseline justify-between gap-4 text-corpo text-texto">
                <span className="min-w-0 truncate">
                  <span className="numero text-texto-suave">Linha {l.linha}</span> — {l.nome}
                </span>
                <span className="numero shrink-0">{moeda(l.valor)}</span>
              </li>
            ))}
          </ul>
        </Painel>
      )}

      {result.jaPagas.length > 0 && (
        <PainelJaPagas
          linhas={result.jaPagas}
          autorizadas={autorizadas}
          desabilitado={confirmando}
          onMudar={setAutorizadas}
        />
      )}

      {temProblemas && (
        <Painel id="fora" titulo="Fora desta importação" complemento="corrija no arquivo original se quiser incluí-las">
          {result.duplicatas > 0 && (
            <div className="px-4 py-3 flex flex-wrap items-center gap-2 border-b border-borda last:border-0">
              <Badge tom="atencao">duplicata</Badge>
              <p className="text-corpo text-texto">
                {plural(result.duplicatas, 'título já existe', 'títulos já existem')} no sistema ou em outra linha
                do arquivo, com o mesmo cliente, valor e vencimento. Quem está em promessa ou sem resposta continua como está.
              </p>
            </div>
          )}
          {totalIgnoradas > 0 && (
            <ul className="divide-y divide-borda">
              {ignoradasVisiveis.map((item) => (
                <li key={item.linha} className="px-4 py-2.5">
                  <p className="text-corpo text-texto">
                    <span className="numero text-texto-suave">Linha {item.linha}</span>
                    {item.nome ? ` — ${item.nome}` : ''}
                    {item.valor !== null && <span className="numero text-texto-suave"> · {moeda(item.valor)}</span>}
                  </p>
                  <p className="text-legenda text-risco-700 mt-0.5">{item.motivo}</p>
                </li>
              ))}
            </ul>
          )}
          {totalIgnoradas > IGNORADAS_VISIVEIS && (
            <div className="px-4 py-2.5 border-t border-borda">
              <Botao variante="sutil" tamanho="sm" onClick={() => setTodasIgnoradas((v) => !v)}>
                {todasIgnoradas ? 'Mostrar menos' : `Mostrar todas as ${totalIgnoradas} linhas ignoradas`}
              </Botao>
            </div>
          )}
        </Painel>
      )}

      {erro && <AvisoDeFalha erro={erro} sessaoExpirada={sessaoExpirada} />}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Botao variante="secundario" tamanho="lg" disabled={confirmando} onClick={onCancelar}>
          Cancelar e trocar arquivo
        </Botao>
        {totalAGravar > 0 && (
          <Botao
            variante="primario"
            tamanho="lg"
            carregando={confirmando}
            onClick={() => onConfirmar([...autorizadas])}
          >
            {confirmando ? 'Importando…' : `Confirmar importação de ${plural(totalAGravar, 'título', 'títulos')}`}
          </Botao>
        )}
      </div>
    </div>
  );
}

// Mesmo cliente, valor e vencimento de um título já marcado como pago. Quase
// sempre é o sistema de origem sem a baixa, então o padrão é ficar de fora:
// cobrar de novo quem já pagou é o erro mais caro. Mas pode ser cobrança nova,
// e aí a pessoa marca, linha por linha, vendo o valor.
const PAGAS_VISIVEIS = 10;

function PainelJaPagas({
  linhas,
  autorizadas,
  desabilitado,
  onMudar,
}: {
  linhas: LinhaValida[];
  autorizadas: ReadonlySet<number>;
  desabilitado: boolean;
  onMudar: (novas: ReadonlySet<number>) => void;
}) {
  const [todas, setTodas] = useState(false);
  const visiveis = todas ? linhas : linhas.slice(0, PAGAS_VISIVEIS);
  const valorMarcado = linhas.reduce((soma, l) => (autorizadas.has(l.linha) ? soma + l.valor : soma), 0);

  function alternar(linha: number) {
    const novas = new Set(autorizadas);
    if (!novas.delete(linha)) novas.add(linha);
    onMudar(novas);
  }

  return (
    <Painel
      id="ja-pagas"
      titulo="Já pagos no Atlas"
      complemento={
        autorizadas.size > 0 ? (
          <>
            {plural(autorizadas.size, 'marcado', 'marcados')} ·{' '}
            <span className="numero font-medium text-texto">{moeda(valorMarcado)}</span>
          </>
        ) : (
          'ficam de fora'
        )
      }
    >
      <p className="px-4 py-3 text-corpo text-texto border-b border-borda">
        {linhas.length === 1 ? 'Este título é igual a um' : 'Estes títulos são iguais a outros'} que você já marcou
        como pago: mesmo cliente, valor e vencimento. Só marque se for uma cobrança nova.
      </p>
      <ul className="divide-y divide-borda">
        {visiveis.map((l) => (
          <li key={l.linha}>
            <label className="flex items-start gap-3 px-4 py-2.5 cursor-pointer hover:bg-linha-hover">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-marca-700"
                checked={autorizadas.has(l.linha)}
                disabled={desabilitado}
                onChange={() => alternar(l.linha)}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-corpo text-texto break-words">{l.nome}</span>
                <span className="block text-legenda text-texto-suave">
                  Linha <span className="numero">{l.linha}</span> · vence em{' '}
                  <span className="numero">{formatarData(l.dataVencimento)}</span>
                </span>
              </span>
              <span className="text-right shrink-0">
                <span className="block text-corpo text-texto numero">{moeda(l.valor)}</span>
                <span className="block text-legenda text-texto-suave">
                  {autorizadas.has(l.linha) ? 'cobrança nova' : 'fica de fora'}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {linhas.length > PAGAS_VISIVEIS && (
        <div className="px-4 py-2.5 border-t border-borda">
          <Botao variante="sutil" tamanho="sm" onClick={() => setTodas((v) => !v)}>
            {todas ? 'Mostrar menos' : `Mostrar todos os ${linhas.length}`}
          </Botao>
        </div>
      )}
    </Painel>
  );
}

const ORIGEM_DAS_COLUNAS: Record<OrigemDoMapeamento, string> = {
  automatico: 'Colunas reconhecidas pelo nome',
  lembrado: 'Colunas como você escolheu da última vez que importou este formato',
  informado: 'Colunas que você escolheu',
};

// Telefone é a chave do cliente: o mesmo número com nomes diferentes vira UM
// cliente, e a cobrança dos dois sai numa mensagem só. Pode ser a mesma pessoa
// escrita de dois jeitos ou duas pessoas da mesma casa — só quem conhece os
// clientes sabe. Âmbar, não vermelho: não impede a importação, pede atenção.
const FUSOES_VISIVEIS = 5;

function AvisoDeFusao({ fusoes }: { fusoes: FusaoPorTelefone[] }) {
  const [todas, setTodas] = useState(false);
  const visiveis = todas ? fusoes : fusoes.slice(0, FUSOES_VISIVEIS);
  return (
    <Aviso
      tom="atencao"
      titulo={`${plural(fusoes.length, 'telefone junta', 'telefones juntam')} nomes diferentes num cliente só`}
    >
      <p>
        O telefone identifica o cliente. Com a importação, cada número abaixo vira um cliente só, com o último nome
        do arquivo, e recebe uma cobrança só. Se forem pessoas diferentes, corrija o telefone no arquivo antes de
        confirmar.
      </p>
      <ul className="mt-2 space-y-1">
        {visiveis.map((f) => (
          <li key={f.telefone}>
            <span className="numero">{formatarTelefone(f.telefone)}</span>: {f.nomes.join(', ')}
            {f.cadastrado !== undefined && (
              <span className="text-texto-suave"> (hoje cadastrado como {f.cadastrado}; o nome será trocado)</span>
            )}
          </li>
        ))}
      </ul>
      {fusoes.length > FUSOES_VISIVEIS && (
        <Botao variante="sutil" tamanho="sm" className="mt-2" onClick={() => setTodas((v) => !v)}>
          {todas ? 'Mostrar menos' : `Mostrar todos os ${fusoes.length}`}
        </Botao>
      )}
    </Aviso>
  );
}

// ---------------------------------------------------------------------------
// Mapeamento — qual coluna do arquivo é cada campo. Aparece quando os nomes
// não foram reconhecidos, ou quando a pessoa pede "Alterar colunas".
// ---------------------------------------------------------------------------
function FormMapeamento({
  pedido,
  nomeDoArquivo,
  erro,
  sessaoExpirada,
  analisando,
  onAnalisar,
  onCancelar,
}: {
  pedido: PedidoDeMapeamento;
  nomeDoArquivo: string;
  erro: string;
  sessaoExpirada: boolean;
  analisando: boolean;
  onAnalisar: (m: Mapeamento) => void;
  onCancelar: () => void;
}) {
  const [escolha, setEscolha] = useState<Record<Campo, string>>(() => {
    const inicial = {} as Record<Campo, string>;
    for (const c of CAMPOS) inicial[c] = pedido.sugestao[c] ?? '';
    return inicial;
  });

  // A mesma regra de lib/mapeamento.ts::validarMapeamento, adiantada para a
  // tela não mandar uma escolha que o servidor vai recusar. Quem decide
  // continua sendo o servidor.
  const emDisputa = CAMPOS.filter((c) => pedido.disputas[c]);
  const contagem = new Map<string, number>();
  for (const c of CAMPOS) if (escolha[c]) contagem.set(escolha[c], (contagem.get(escolha[c]) ?? 0) + 1);
  const repetida = (c: Campo) => !!escolha[c] && (contagem.get(escolha[c]) ?? 0) > 1;
  const completa = CAMPOS.every((c) => escolha[c]) && !CAMPOS.some(repetida);

  return (
    <div className="space-y-4">
      {pedido.semCabecalho && (
        <Aviso tom="atencao" titulo="A planilha não tem os nomes das colunas">
          A primeira linha já é um título, e ela será importada como os outros. Diga o que cada coluna contém.
        </Aviso>
      )}
      {emDisputa.length > 0 && (
        <Aviso tom="atencao" titulo="Há mais de uma coluna possível">
          {emDisputa.map((c) => (
            <p key={c}>
              {ROTULO_DO_CAMPO[c]}: {pedido.disputas[c]?.map((h) => `“${h}”`).join(' ou ')}. Os números diferem entre
              elas, então confira os exemplos antes de escolher.
            </p>
          ))}
        </Aviso>
      )}
      {!pedido.semCabecalho && pedido.faltando.some((c) => !pedido.disputas[c]) && (
        <Aviso tom="atencao" titulo="Diga qual coluna é qual">
          O sistema não reconheceu {pedido.faltando.length === CAMPOS.length ? 'as colunas' : 'todas as colunas'}{' '}
          deste arquivo. Escolha abaixo; a escolha fica guardada e o próximo arquivo com estas mesmas colunas já
          chega reconhecido. Nada foi gravado.
        </Aviso>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (completa) onAnalisar(escolha);
        }}
      >
        <Painel
          id="mapeamento"
          titulo="Colunas do arquivo"
          complemento={`${nomeDoArquivo ? `${nomeDoArquivo} · ` : ''}${plural(pedido.totalLinhas, 'linha', 'linhas')} · separador ${pedido.separadorDetectado}`}
        >
          <div className="divide-y divide-borda">
            {CAMPOS.map((campo) => {
              const coluna = escolha[campo];
              const amostra = coluna ? pedido.amostras[coluna] ?? [] : [];
              const id = `campo-${campo}`;
              return (
                <div key={campo} className="px-4 py-3 grid gap-2 sm:grid-cols-[12rem_1fr] sm:items-start">
                  <label htmlFor={id} className="text-corpo font-medium text-texto sm:pt-1.5">
                    {ROTULO_DO_CAMPO[campo]}
                  </label>
                  <div>
                    <select
                      id={id}
                      value={coluna}
                      aria-invalid={repetida(campo) || undefined}
                      onChange={(e) => setEscolha((atual) => ({ ...atual, [campo]: e.target.value }))}
                      className={`w-full rounded-md border bg-superficie px-2.5 py-1.5 text-corpo text-texto ${
                        repetida(campo) ? 'border-risco-600' : 'border-borda-forte'
                      }`}
                    >
                      <option value="">Escolha uma coluna…</option>
                      {pedido.colunasDoArquivo.map((h) => (
                        <option key={h} value={h}>
                          {pedido.disputas[campo]?.includes(h) && pedido.amostras[h]?.length
                            ? `${h} (ex.: ${pedido.amostras[h].join(' · ')})`
                            : h}
                        </option>
                      ))}
                    </select>
                    {repetida(campo) ? (
                      <p className="mt-1 text-legenda text-risco-700">
                        Esta coluna já foi escolhida para outro campo.
                      </p>
                    ) : amostra.length > 0 ? (
                      <p className="mt-1 text-legenda text-texto-suave break-words">
                        Ex.: {amostra.join(' · ')}
                      </p>
                    ) : coluna ? (
                      <p className="mt-1 text-legenda text-texto-suave">Coluna vazia nas primeiras linhas.</p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </Painel>

        {erro && (
          <div className="mt-4">
            <AvisoDeFalha erro={erro} sessaoExpirada={sessaoExpirada} />
          </div>
        )}

        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Botao type="button" variante="secundario" tamanho="lg" disabled={analisando} onClick={onCancelar}>
            Cancelar e trocar arquivo
          </Botao>
          <Botao type="submit" variante="primario" tamanho="lg" disabled={!completa} carregando={analisando}>
            {analisando ? 'Analisando…' : 'Ver prévia com estas colunas'}
          </Botao>
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Relatório final — depois que o usuário confirmou e os dados JÁ foram gravados.
// ---------------------------------------------------------------------------
const DESFECHO: Record<ConfirmResult['resultado'], { tom: 'marca' | 'atencao' | 'risco'; rotulo: string }> = {
  completo: { tom: 'marca', rotulo: 'Importação concluída' },
  parcial: { tom: 'atencao', rotulo: 'Importação concluída em parte' },
  indisponivel: { tom: 'risco', rotulo: 'Importação interrompida — banco de dados indisponível' },
};

function RelatorioFinal({ result, onNovo }: { result: ConfirmResult; onNovo: () => void }) {
  // Um banner verde por cima de "3 importados · 7 erros" foi exatamente o que
  // escondeu uma queda de rede durante o teste real. A cor segue o desfecho,
  // e a indisponibilidade tem um texto próprio: o problema não é o arquivo.
  const desfecho = DESFECHO[result.resultado];

  return (
    <div className="space-y-4">
      <Aviso tom={desfecho.tom} titulo={desfecho.rotulo} papel={desfecho.tom === 'risco' ? 'alert' : 'status'}>
        {result.message}
      </Aviso>

      <div className="grid grid-cols-3 gap-3">
        <KpiCard rotulo="Gravados" valor={result.count} nota="títulos novos" />
        <KpiCard rotulo="Duplicatas" valor={result.duplicatas} nota="já estavam no sistema" />
        <KpiCard
          rotulo="Não gravados"
          valor={result.naoGravadas}
          tom={result.naoGravadas > 0 ? 'risco' : 'neutro'}
          nota="ficaram de fora"
        />
      </div>

      {result.jaPagas > 0 && (
        <p className="text-corpo text-texto-suave">
          {plural(result.jaPagas, 'título ficou de fora', 'títulos ficaram de fora')} por já estar como pago no
          Atlas.
        </p>
      )}

      {result.errors.length > 0 && (
        <Painel
          id="erros"
          titulo={result.resultado === 'indisponivel' ? 'O que aconteceu' : 'Erros durante a gravação'}
        >
          <ul className="divide-y divide-borda">
            {result.errors.map((err, i) => (
              <li key={i} className="px-4 py-2.5 text-corpo text-risco-700">
                {err}
              </li>
            ))}
          </ul>
        </Painel>
      )}

      {result.resultado === 'indisponivel' && (
        <p className="text-corpo text-texto-suave leading-relaxed">
          Nenhum dado do arquivo foi perdido. Assim que a conexão voltar, importe o mesmo arquivo de novo: os
          títulos que chegaram a ser gravados serão reconhecidos como duplicata e não entrarão duas vezes.
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Botao variante="secundario" tamanho="lg" onClick={onNovo}>
          {result.resultado === 'indisponivel' ? 'Tentar de novo' : 'Importar outro arquivo'}
        </Botao>
        {result.count > 0 && (
          <Link href="/" className={estiloBotao('primario', 'lg')}>
            Ver lista do dia
          </Link>
        )}
      </div>
    </div>
  );
}

function LinhaDaAnalise({
  tom,
  rotulo,
  dica,
  grupo,
  total,
}: {
  /** Mesma escala da fila: vencido em vermelho, a vencer neutro, o resto mais claro ainda. */
  tom: 'risco' | 'neutro' | 'fraco';
  rotulo: string;
  dica: string;
  grupo: BreakdownGroup;
  total: number;
}) {
  const pct = total > 0 ? Math.round((grupo.valor / total) * 100) : 0;
  const barra = tom === 'risco' ? 'bg-risco-500' : tom === 'neutro' ? 'bg-tinta-400' : 'bg-borda-forte';
  const valor = tom === 'risco' ? 'text-risco-700' : tom === 'neutro' ? 'text-texto' : 'text-texto-suave';

  return (
    <div className="px-4 py-3.5">
      <div className="flex items-start justify-between gap-4 mb-2">
        <div className="flex items-start gap-2 min-w-0">
          <span aria-hidden className={`w-2 h-2 rounded-full ${barra} shrink-0 mt-1.5`} />
          <div className="min-w-0">
            <p className="text-corpo font-medium text-texto">{rotulo}</p>
            <p className="text-legenda text-texto-suave mt-0.5">{dica}</p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className={`text-corpo font-semibold numero ${valor}`}>{moeda(grupo.valor)}</p>
          <p className="text-legenda text-texto-suave">
            {plural(grupo.count, 'título', 'títulos')} · <span className="numero">{pct}%</span>
          </p>
        </div>
      </div>
      <div
        className="h-1.5 bg-superficie-afundada rounded-full overflow-hidden"
        role="img"
        aria-label={`${pct}% do valor total`}
      >
        <div className={`h-full rounded-full ${barra}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
