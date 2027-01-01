'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Marca from './Marca';
import { IconeDados, IconeImportar, IconePromessa, IconeSair } from './ui/Icone';

// ---------------------------------------------------------------------------
// Navegação: barra lateral escura a partir de 1024px, barra escura no topo
// abaixo disso. É o mesmo elemento nos dois casos, só muda a direção — duas
// navegações no HTML divergem com o tempo.
//
// Só entram telas que existem. Um item de menu que não abre nada tira
// confiança justamente na demonstração.
//
// No celular cabem ~340px úteis: só a tela atual mostra o nome, as demais
// ficam com o ícone e o nome para o leitor de tela (`sr-only`).
// ---------------------------------------------------------------------------

const LINKS = [
  { href: '/', rotulo: 'Lista do dia', Icone: IconePromessa },
  { href: '/upload', rotulo: 'Importar planilha', Icone: IconeImportar },
  { href: '/dados', rotulo: 'Dados', Icone: IconeDados },
];

const ITEM =
  'inline-flex items-center justify-center lg:justify-start gap-2.5 h-11 min-w-11 px-3 rounded-md ' +
  'text-corpo whitespace-nowrap transition-colors';
const INATIVO = 'font-medium text-casca-texto hover:text-white hover:bg-faixa';

export default function Navbar() {
  const pathname = usePathname();

  return (
    <header
      data-escuro
      className="bg-casca text-white sticky top-0 z-50 shrink-0 flex items-center gap-1 px-3 h-15
                 lg:flex-col lg:items-stretch lg:w-56 lg:h-dvh lg:px-3.5 lg:pt-6 lg:pb-5"
    >
      <Link
        href="/"
        className="inline-flex items-center px-1 lg:px-3 lg:mb-5 mr-auto lg:mr-0 text-white shrink-0"
        aria-label="Atlas — início"
      >
        {/* Cada versão num invólucro próprio: somar `hidden` ao `inline-flex`
            da Marca deixaria a exibição à mercê da ordem do CSS gerado. */}
        <span className="sm:hidden">
          <Marca apenasSimbolo escura />
        </span>
        <span className="hidden sm:inline">
          <Marca escura />
        </span>
      </Link>

      <nav aria-label="Principal" className="flex lg:flex-col gap-1">
        {LINKS.map(({ href, rotulo, Icone }) => {
          const ativo = href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={ativo ? 'page' : undefined}
              className={`${ITEM} ${ativo ? 'font-semibold text-white bg-casca-ativa' : INATIVO}`}
            >
              <Icone className="w-4.5 h-4.5 shrink-0" />
              <span className={ativo ? 'max-[22.4rem]:sr-only' : 'sr-only sm:not-sr-only'}>{rotulo}</span>
            </Link>
          );
        })}
      </nav>

      {/* Sair é POST (ver api/logout/route.ts): um link de saída seria
          disparado pelo prefetch do Next. Funciona sem JavaScript. */}
      <form action="/api/logout" method="post" className="lg:mt-auto">
        <button type="submit" className={`${ITEM} ${INATIVO} lg:w-full cursor-pointer`}>
          <IconeSair className="w-4.5 h-4.5 shrink-0" />
          <span className="sr-only sm:not-sr-only">Sair</span>
        </button>
      </form>
    </header>
  );
}
