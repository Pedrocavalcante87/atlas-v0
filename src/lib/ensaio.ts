// ---------------------------------------------------------------------------
// Ensaio — o que o Atlas faria com esta planilha, sem banco e sem servidor.
//
// É o motor da página /testar: roda DENTRO DO NAVEGADOR de quem testa, então
// nome, telefone e valor não saem do computador da pessoa. Só funciona porque
// a leitura e a prioridade são domínio puro; por isso nada aqui reimplementa
// regra — são as mesmas funções da prévia (`api/upload-csv`) e da lista do dia.
// Um ensaio com regra própria provaria que o ensaio funciona, não o Atlas.
//
// A diferença em relação à importação de verdade: não há clientes já
// cadastrados nem mapeamento lembrado. É sempre a primeira importação.
// ---------------------------------------------------------------------------

import type { Cliente, ClienteAgrupado, Titulo } from '@/types';
import { abrirCsv, decodificar, type ArquivoAberto } from './arquivo-csv';
import { clientesParaUpsert, descreverLeitura, planejarImportacao, type LinhaImportacao } from './csv-import';
import { interpretar, type Interpretacao, type LinhaIgnorada, type Respostas, type TelefoneEscolhido } from './leitura-planilha';
import { excessoDeLinhas } from './limites-da-importacao';
import { fusoesPorTelefone, type FusaoPorTelefone, type Mapeamento } from './mapeamento';
import { agruparPorCliente, priorizarTitulos } from './prioridade';

export interface ResultadoDoEnsaio {
  totalLinhas: number;
  mapeamento: Mapeamento;
  leitura: { valor: string; data: string };
  acentosPerdidos: boolean;
  lidos: LinhaImportacao[];
  totalValor: number;
  duplicatas: number;
  ignoradas: LinhaIgnorada[];
  fora: { motivo: string; quantidade: number; valor: number }[];
  telefonesEscolhidos: TelefoneEscolhido[];
  fusoes: FusaoPorTelefone[];
  /** A lista do dia, como apareceria hoje. */
  fila: ClienteAgrupado[];
  /** Lidos que só entram na lista quando faltarem 3 dias. */
  maisAdiante: number;
}

export function abrirPlanilha(bytes: Uint8Array): { ok: true; arquivo: ArquivoAberto } | { ok: false; motivo: string } {
  const texto = decodificar(bytes);
  if (!texto.ok) return texto;
  const abertura = abrirCsv(texto.texto);
  const excesso = abertura.ok ? excessoDeLinhas(abertura.arquivo.linhas.length) : null;
  return excesso ? { ok: false, motivo: excesso } : abertura;
}

export function ensaiar(
  arquivo: ArquivoAberto,
  escolha: { informado?: Mapeamento | null; respostas?: Respostas } = {},
): Exclude<Interpretacao, { tipo: 'lida' }> | { tipo: 'pronto'; resultado: ResultadoDoEnsaio } {
  const lida = interpretar(arquivo, escolha);
  if (lida.tipo !== 'lida') return lida;

  // O telefone faz o papel do id: é a chave do cliente no Atlas.
  const clientes = new Map<string, Cliente>(
    clientesParaUpsert(lida.linhas).map((c) => [c.telefone, { id: c.telefone, ...c, criado_em: '' }]),
  );
  const plano = planejarImportacao(lida.linhas, new Map([...clientes.keys()].map((t) => [t, t])), []);
  const aceitas = new Set(plano.aInserir.map((t) => t.linha));
  const lidos = lida.linhas.filter((l) => aceitas.has(l.linha));

  const titulos: (Titulo & { clientes: Cliente })[] = lidos.map((l) => ({
    id: String(l.linha),
    cliente_id: l.telefone,
    valor: l.valor,
    data_vencimento: l.dataVencimento,
    status: 'aberto',
    data_promessa: null,
    silenciado_ate: null,
    resolvido_em: null,
    criado_em: '',
    numero_nota: l.numeroNota ?? null,
    clientes: clientes.get(l.telefone)!,
  }));
  const naFila = priorizarTitulos(titulos);

  return {
    tipo: 'pronto',
    resultado: {
      totalLinhas: arquivo.linhas.length,
      mapeamento: lida.mapeamento,
      leitura: descreverLeitura(lida.perfilValor, lida.perfilData),
      acentosPerdidos: arquivo.acentosPerdidos,
      lidos,
      totalValor: lidos.reduce((s, l) => s + l.valor, 0),
      duplicatas: plano.duplicatas,
      ignoradas: lida.ignoradas,
      fora: lida.fora,
      telefonesEscolhidos: lida.telefonesEscolhidos,
      fusoes: fusoesPorTelefone(lidos),
      fila: agruparPorCliente(naFila),
      maisAdiante: lidos.length - naFila.length,
    },
  };
}

/**
 * O motivo sem a célula. Todo motivo que cita a planilha põe o conteúdo entre
 * aspas depois do diagnóstico; cortar no primeiro sinal deixa só o diagnóstico.
 */
export function motivoSemDados(motivo: string): string {
  return motivo.split(/\s*[—"“(]/)[0].trim() || 'Outro motivo';
}

export interface Parecer {
  acertou: 'sim' | 'nao' | null;
  comentario: string;
}

/**
 * O texto que a pessoa copia e manda para quem conduz o teste. Só contagens,
 * nomes de coluna e diagnósticos: nenhum nome, telefone, valor ou data. O
 * comentário é o que a pessoa digitou, e ela vê o texto inteiro antes de copiar.
 */
export function resumoDoEnsaio(
  desfecho:
    | { tipo: 'pronto'; resultado: ResultadoDoEnsaio }
    | { tipo: 'recusado'; motivo: string }
    | { tipo: 'parou'; em: 'colunas' | 'perguntas'; headers: string[] | null },
  parecer: Parecer,
): string {
  const l = ['Teste do Atlas'];
  if (desfecho.tipo === 'recusado') {
    l.push('O arquivo não abriu.', `Motivo: ${motivoSemDados(desfecho.motivo)}`);
  } else if (desfecho.tipo === 'parou') {
    l.push(
      desfecho.em === 'colunas'
        ? 'O Atlas não reconheceu as colunas sozinho.'
        : 'O Atlas perguntou como ler a planilha.',
    );
    if (desfecho.headers) l.push(`Colunas do arquivo: ${desfecho.headers.join(', ')}`);
  } else {
    const r = desfecho.resultado;
    l.push(
      `Linhas no arquivo: ${r.totalLinhas}`,
      `Lidas: ${r.lidos.length}`,
      `Repetidas: ${r.duplicatas}`,
      `Fora por já estarem pagas ou canceladas: ${r.fora.reduce((s, f) => s + f.quantidade, 0)}`,
      `Não lidas: ${r.ignoradas.length}`,
    );
    const porMotivo = new Map<string, number>();
    for (const i of r.ignoradas) {
      const m = motivoSemDados(i.motivo);
      porMotivo.set(m, (porMotivo.get(m) ?? 0) + 1);
    }
    for (const [m, n] of [...porMotivo].sort((a, b) => b[1] - a[1])) l.push(`  ${n}x ${m}`);
    l.push(
      `Clientes na lista de hoje: ${r.fila.length}`,
      `Clientes com mais de um telefone na célula: ${r.telefonesEscolhidos.length}`,
      `Telefones com nomes diferentes: ${r.fusoes.length}`,
      `Colunas usadas: ${Object.values(r.mapeamento).filter(Boolean).join(', ')}`,
    );
  }
  if (parecer.acertou) l.push(`Leu certo? ${parecer.acertou === 'sim' ? 'Sim' : 'Não'}`);
  if (parecer.comentario.trim()) l.push(`Comentário: ${parecer.comentario.trim()}`);
  return l.join('\n');
}
