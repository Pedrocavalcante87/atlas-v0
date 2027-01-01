import { useState } from 'react';
import type { TelefoneEscolhido } from '@/lib/leitura-planilha';
import { formatarTelefone, plural } from '@/lib/format';
import Aviso from './ui/Aviso';
import { Botao } from './ui/Botao';

const VISIVEIS = 5;

/**
 * Células com mais de um telefone, e o que o Atlas usou de cada uma. Aparece
 * antes de confirmar: a cobrança vai para esse número, e quem sabe se ele é o
 * certo é quem conhece o cliente. Usado na importação e em /testar.
 */
export default function TelefonesEscolhidos({ itens }: { itens: TelefoneEscolhido[] }) {
  // De cem em cem: uma planilha grande pode ter milhares de células assim.
  const [quantos, setQuantos] = useState(VISIVEIS);
  if (itens.length === 0) return null;
  const restantes = itens.length - quantos;

  return (
    <Aviso
      tom="atencao"
      titulo={`${plural(itens.length, 'cliente tem', 'clientes têm')} mais de um telefone na mesma célula`}
    >
      <p>
        O Atlas usa o primeiro celular com DDD. Se não houver, usa o primeiro fixo, que pode não ter WhatsApp. Para
        usar outro número, deixe só ele na planilha antes de confirmar.
      </p>
      <ul className="mt-2 space-y-1.5">
        {itens.slice(0, quantos).map((t) => (
          <li key={t.linhas[0]} className="break-words">
            {t.nome}: usado <span className="numero font-medium">{formatarTelefone(t.usado)}</span>
            {t.usado.length === 12 && ' (fixo)'}
            <span className="block text-legenda text-texto-suave">
              Na planilha: {t.celula} ({t.linhas.length === 1 ? 'linha' : 'linhas'} {t.linhas.slice(0, 3).join(', ')}
              {t.linhas.length > 3 && ` e mais ${t.linhas.length - 3}`})
            </span>
          </li>
        ))}
      </ul>
      {restantes > 0 && (
        <Botao variante="sutil" tamanho="sm" className="mt-2" onClick={() => setQuantos((q) => q + 100)}>
          Mostrar mais ({restantes})
        </Botao>
      )}
    </Aviso>
  );
}
