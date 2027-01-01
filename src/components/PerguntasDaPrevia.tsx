'use client';

import { useState } from 'react';
import Aviso from '@/components/ui/Aviso';
import Painel from '@/components/ui/Painel';
import { Botao } from '@/components/ui/Botao';
import { plural } from '@/lib/format';
import type { PerguntaDeSituacao, Respostas } from '@/lib/leitura-planilha';

// ---------------------------------------------------------------------------
// Perguntas que só quem conhece a planilha responde: o que significa uma
// situação que o sistema não reconhece, e se 03/04 é 3 de abril ou 4 de março.
// Nada vem pré-selecionado: uma resposta sugerida aqui seria o palpite que a
// leitura se recusou a dar, só que assinado pela pessoa.
// ---------------------------------------------------------------------------

function Opcao({ nome, marcada, onEscolher, children }: {
  nome: string;
  marcada: boolean;
  onEscolher: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-center gap-2 text-corpo text-texto cursor-pointer">
      <input type="radio" name={nome} checked={marcada} onChange={onEscolher} className="accent-marca-700" />
      <span>{children}</span>
    </label>
  );
}

export default function PerguntasDaPrevia({
  situacoes,
  dataAmbigua,
  analisando,
  erro,
  onResponder,
  onCancelar,
}: {
  situacoes: PerguntaDeSituacao[];
  dataAmbigua: string | null;
  analisando: boolean;
  erro: React.ReactNode;
  onResponder: (r: Respostas) => void;
  onCancelar: () => void;
}) {
  const [respostas, setRespostas] = useState<Respostas['situacoes']>({});
  const [ordemData, setOrdemData] = useState<Respostas['ordemData']>();
  const completa = situacoes.every((s) => respostas[s.chave]) && (!dataAmbigua || !!ordemData);
  const [a, b, ano] = (dataAmbigua ?? '').split(/[/.-]/);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (completa) onResponder({ situacoes: respostas, ordemData, concluidas: true });
      }}
    >
      <Aviso tom="atencao" titulo="Falta confirmar como ler esta planilha">
        O arquivo admite mais de uma leitura, e a errada cobraria a pessoa errada ou na data errada. Nada foi gravado.
      </Aviso>

      {situacoes.length > 0 && (
        <Painel id="situacoes" titulo="Estes títulos ainda são devidos?">
          <div className="divide-y divide-borda">
            {situacoes.map((s) => (
              <fieldset key={s.chave} className="px-5 py-3 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
                <legend className="sr-only">{s.texto}</legend>
                <p className="text-corpo font-normal text-texto break-words">
                  “{s.texto}”{' '}
                  <span className="font-normal text-texto-suave">{plural(s.quantidade, 'título', 'títulos')}</span>
                </p>
                <div className="flex flex-col gap-1.5 sm:flex-row sm:gap-4">
                  <Opcao
                    nome={`situacao-${s.chave}`}
                    marcada={respostas[s.chave] === 'aberto'}
                    onEscolher={() => setRespostas((r) => ({ ...r, [s.chave]: 'aberto' }))}
                  >
                    Deve o valor da planilha
                  </Opcao>
                  <Opcao
                    nome={`situacao-${s.chave}`}
                    marcada={respostas[s.chave] === 'fora'}
                    onEscolher={() => setRespostas((r) => ({ ...r, [s.chave]: 'fora' }))}
                  >
                    Deixar fora
                  </Opcao>
                </div>
              </fieldset>
            ))}
          </div>
        </Painel>
      )}

      {dataAmbigua && (
        <Painel id="ordem-da-data" titulo={`Que dia é ${dataAmbigua}?`}>
          <fieldset className="px-5 py-3 flex flex-col gap-1.5">
            <legend className="sr-only">Ordem de dia e mês na coluna de vencimento</legend>
            <Opcao nome="ordem" marcada={ordemData === 'dmy'} onEscolher={() => setOrdemData('dmy')}>
              Dia {Number(a)} do mês {Number(b)} de {ano} (dia primeiro)
            </Opcao>
            <Opcao nome="ordem" marcada={ordemData === 'mdy'} onEscolher={() => setOrdemData('mdy')}>
              Dia {Number(b)} do mês {Number(a)} de {ano} (mês primeiro)
            </Opcao>
          </fieldset>
        </Painel>
      )}

      {erro}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Botao type="button" variante="secundario" tamanho="lg" disabled={analisando} onClick={onCancelar}>
          Cancelar e trocar arquivo
        </Botao>
        <Botao type="submit" variante="primario" tamanho="lg" disabled={!completa} carregando={analisando}>
          {analisando ? 'Analisando…' : 'Ver prévia'}
        </Botao>
      </div>
    </form>
  );
}
