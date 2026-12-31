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
    <Pagina>
      <div className="mb-6 text-marca-700">
        <Marca />
      </div>
      <CabecalhoPagina
        titulo="Teste com a sua planilha"
        descricao="Veja se o Atlas lê certo a sua planilha de contas a receber e quem ele diria para cobrar hoje."
      />
      <TesteDePlanilha />
    </Pagina>
  );
}
