import type { Metadata } from 'next';
import Pagina from '@/components/ui/Pagina';
import CabecalhoPagina from '@/components/ui/CabecalhoPagina';
import Marca from '@/components/Marca';
import TesteDePlanilha from '@/components/TesteDePlanilha';

// O link do teste circula por mensagem; não é para aparecer em buscador.
export const metadata: Metadata = {
  title: 'Testar com a sua planilha',
  robots: { index: false, follow: false },
};

export default function TestarPage() {
  return (
    <>
      {/* A mesma barra escura do painel, sem navegação: quem testa não tem
          acesso às outras telas. */}
      <header className="bg-casca text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-7 h-15 flex items-center">
          <Marca escura />
        </div>
      </header>
      <Pagina className="max-w-4xl!">
        <CabecalhoPagina
          titulo="Teste com a sua planilha"
          descricao="Veja se o Atlas lê certo a sua planilha de contas a receber e quem ele diria para cobrar hoje."
        />
        <TesteDePlanilha />
      </Pagina>
    </>
  );
}
