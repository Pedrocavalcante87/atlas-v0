'use client';

import { useState } from 'react';
import Aviso from '@/components/ui/Aviso';
import Painel from '@/components/ui/Painel';
import { Botao } from '@/components/ui/Botao';
import { plural } from '@/lib/format';
import {
  CAMPO_NOTA,
  CAMPOS,
  ROTULO_DA_NOTA,
  ROTULO_DO_CAMPO,
  type Campo,
  type Mapeamento,
  type SugestaoDeMapeamento,
} from '@/lib/mapeamento';

type CampoDoForm = Campo | typeof CAMPO_NOTA;
const CAMPOS_DO_FORM: CampoDoForm[] = [...CAMPOS, CAMPO_NOTA];
const ROTULOS: Record<CampoDoForm, string> = { ...ROTULO_DO_CAMPO, [CAMPO_NOTA]: `${ROTULO_DA_NOTA} (opcional)` };

/** A análise não soube qual coluna é qual e pede a escolha. Nada foi gravado. */
export interface PedidoDeMapeamento {
  precisaMapeamento: true;
  totalLinhas: number;
  separadorDetectado: string;
  colunasDoArquivo: string[];
  amostras: Record<string, string[]>;
  sugestao: SugestaoDeMapeamento;
  faltando: Campo[];
  /** Campos com mais de uma coluna possível, e quais. */
  disputas: Partial<Record<Campo, string[]>>;
  semCabecalho: boolean;
}

// ---------------------------------------------------------------------------
// Mapeamento — qual coluna do arquivo é cada campo. Aparece quando os nomes
// não foram reconhecidos, ou quando a pessoa pede "Alterar colunas".
// ---------------------------------------------------------------------------
export default function FormMapeamento({
  pedido,
  nomeDoArquivo,
  erro,
  guardaEscolha = true,
  analisando,
  onAnalisar,
  onCancelar,
}: {
  pedido: PedidoDeMapeamento;
  nomeDoArquivo: string;
  erro: React.ReactNode;
  /** A escolha fica guardada para a próxima planilha? No teste (/testar) nada é guardado. */
  guardaEscolha?: boolean;
  analisando: boolean;
  onAnalisar: (m: Mapeamento) => void;
  onCancelar: () => void;
}) {
  const [escolha, setEscolha] = useState<Record<CampoDoForm, string>>(() => {
    const inicial = {} as Record<CampoDoForm, string>;
    for (const c of CAMPOS_DO_FORM) inicial[c] = pedido.sugestao[c] ?? '';
    return inicial;
  });

  // A mesma regra de lib/mapeamento.ts::validarMapeamento, adiantada para a
  // tela não mandar uma escolha que o servidor vai recusar. Quem decide
  // continua sendo o servidor.
  const emDisputa = CAMPOS.filter((c) => pedido.disputas[c]);
  const contagem = new Map<string, number>();
  for (const c of CAMPOS_DO_FORM) if (escolha[c]) contagem.set(escolha[c], (contagem.get(escolha[c]) ?? 0) + 1);
  const repetida = (c: CampoDoForm) => !!escolha[c] && (contagem.get(escolha[c]) ?? 0) > 1;
  const completa = CAMPOS.every((c) => escolha[c]) && !CAMPOS_DO_FORM.some(repetida);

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
          deste arquivo. Escolha abaixo
          {guardaEscolha
            ? '; a escolha fica guardada e o próximo arquivo com estas mesmas colunas já chega reconhecido. Nada foi gravado.'
            : '.'}
        </Aviso>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (completa) onAnalisar({ ...escolha, [CAMPO_NOTA]: escolha[CAMPO_NOTA] || null });
        }}
      >
        <Painel
          id="mapeamento"
          titulo="Colunas do arquivo"
          complemento={`${nomeDoArquivo ? `${nomeDoArquivo} · ` : ''}${plural(pedido.totalLinhas, 'linha', 'linhas')} · separador ${pedido.separadorDetectado}`}
        >
          <div className="divide-y divide-borda">
            {CAMPOS_DO_FORM.map((campo) => {
              const disputa = campo === CAMPO_NOTA ? undefined : pedido.disputas[campo];
              const coluna = escolha[campo];
              const amostra = coluna ? pedido.amostras[coluna] ?? [] : [];
              const id = `campo-${campo}`;
              return (
                <div key={campo} className="px-4 py-3 grid gap-2 sm:grid-cols-[12rem_1fr] sm:items-start">
                  <label htmlFor={id} className="text-corpo font-medium text-texto sm:pt-1.5">
                    {ROTULOS[campo]}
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
                      <option value="">
                        {campo === CAMPO_NOTA ? 'Esta planilha não tem' : 'Escolha uma coluna…'}
                      </option>
                      {pedido.colunasDoArquivo.map((h) => (
                        <option key={h} value={h}>
                          {disputa?.includes(h) && pedido.amostras[h]?.length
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
                    ) : campo === CAMPO_NOTA ? (
                      <p className="mt-1 text-legenda text-texto-suave">
                        Sem ele, duas notas do mesmo cliente com valor e vencimento iguais contam como uma.
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </Painel>

        {erro && (
          <div className="mt-4">{erro}</div>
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
