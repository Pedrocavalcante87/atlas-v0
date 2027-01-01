import type { ReactNode } from 'react';

// ---------------------------------------------------------------------------
// Bloco de conteúdo com cabeçalho — a superfície padrão das telas.
//
// Mesma anatomia em toda tela (fundo branco, borda de 1px, sombra leve, título em peso
// 600), para que prévia de importação, histórico do
// cliente e zona de perigo pareçam partes do mesmo produto. Antes cada tela
// inventava a sua: uma faixa azul-escura aqui, um título em caixa alta ali.
//
// O título é `h2`: o `h1` da página vem de `CabecalhoPagina`.
// ---------------------------------------------------------------------------

interface Props {
  titulo?: ReactNode;
  /** Texto de apoio ao lado do título — contagem, instrução curta. */
  complemento?: ReactNode;
  /** Placa de ícone antes do título. Com ela, o complemento desce para a linha de baixo. */
  icone?: ReactNode;
  /** Ação alinhada à direita do cabeçalho. */
  acoes?: ReactNode;
  /** Painel de gráfico: complemento na linha de baixo, e o conteúdo ocupa a altura que sobrar. */
  grafico?: boolean;
  children: ReactNode;
  className?: string;
  /** Base do id do título, para `aria-labelledby`. Obrigatório com mais de um painel na página. */
  id?: string;
}

export default function Painel({ titulo, complemento, icone, acoes, grafico = false, children, className = '', id }: Props) {
  const idTitulo = id ? `${id}-titulo` : undefined;
  return (
    <section
      aria-labelledby={titulo && idTitulo ? idTitulo : undefined}
      className={`bg-superficie border border-borda rounded-lg shadow-painel overflow-hidden ${grafico ? 'flex flex-col' : ''} ${className}`}
    >
      {titulo && (
        <header className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-4 pt-4 pb-2.5">
          {icone}
          <div className={icone ? 'ml-1 min-w-0 flex-1 basis-0' : 'contents'}>
            <h2 id={idTitulo} className="text-destaque font-semibold text-texto">
              {titulo}
            </h2>
            {complemento && <p className={grafico ? 'basis-full text-legenda text-texto-suave' : 'text-corpo text-texto-suave'}>{complemento}</p>}
          </div>
          {acoes && <div className="ml-auto flex items-center gap-2">{acoes}</div>}
        </header>
      )}
      {grafico ? <div className="flex-1 flex flex-col px-4 pt-2 pb-4">{children}</div> : children}
    </section>
  );
}
