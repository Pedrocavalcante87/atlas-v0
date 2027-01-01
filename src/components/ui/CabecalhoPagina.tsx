import type { ReactNode } from 'react';
import Link from 'next/link';
import { IconeVoltar } from './Icone';
import Placa from './Placa';

// ---------------------------------------------------------------------------
// Topo de página: o único `h1` da tela, descrição e ações.
//
// Existe porque cada tela resolvia o próprio título — 18px semibold na home,
// 22px bold (o degrau `cifra`, que é de DINHEIRO) nas outras — e três delas
// nem tinham `h1`, o que deixava o leitor de tela sem o nome da página.
//
// `voltar` é para telas que não estão na navegação (o histórico do cliente,
// aberto a partir da fila). Tela que está na navegação não precisa: o
// link repetiria a navegação que já está à vista.
// ---------------------------------------------------------------------------

interface Props {
  titulo: ReactNode;
  descricao?: ReactNode;
  voltar?: { href: string; rotulo: string };
  acoes?: ReactNode;
  /** Com ícone, o topo vira um cartão: para a tela de UMA tarefa (importar). */
  icone?: ReactNode;
  /** Desenho à direita da faixa. Só com `icone`, e só a partir de telas médias. */
  ilustracao?: ReactNode;
}

export default function CabecalhoPagina({ titulo, descricao, voltar, acoes, icone, ilustracao }: Props) {
  if (icone) {
    return (
      <header className="mb-5 flex items-center gap-4 sm:gap-5 rounded-lg border border-borda bg-superficie shadow-painel px-4 sm:px-6 py-4 sm:py-5 overflow-hidden">
        <Placa tom="marca" tamanho="lg">
          {icone}
        </Placa>
        <div className="min-w-0 flex-1">
          <h1 className="text-pagina font-medium text-texto">{titulo}</h1>
          {descricao && <div className="text-corpo text-texto-suave mt-0.5">{descricao}</div>}
        </div>
        {ilustracao && (
          <div aria-hidden className="hidden md:block shrink-0 -my-5 self-end">
            {ilustracao}
          </div>
        )}
      </header>
    );
  }

  return (
    <header className="mb-5">
      {voltar && (
        <Link
          href={voltar.href}
          className="inline-flex items-center gap-1.5 mb-3 text-corpo text-texto-suave hover:text-texto transition-colors"
        >
          <IconeVoltar className="w-3.5 h-3.5" />
          {voltar.rotulo}
        </Link>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-pagina font-medium text-texto break-words">{titulo}</h1>
          {descricao && <div className="text-corpo text-texto-suave mt-0.5">{descricao}</div>}
        </div>
        {acoes && <div className="flex flex-wrap items-center gap-2 shrink-0">{acoes}</div>}
      </div>
    </header>
  );
}
