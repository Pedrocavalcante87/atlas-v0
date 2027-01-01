import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import NavbarWrapper from "@/components/NavbarWrapper";
import Avisos from "@/components/Avisos";

// Inter com `variable` e sem pesos fixos: a variável cobre 100–900, então a
// hierarquia é feita por peso sem baixar um arquivo por corte.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

// Título por tela ("Importar planilha · Atlas"). Com o WhatsApp Web aberto
// ao lado, todas as abas do Atlas se chamavam "Atlas — Painel de Cobrança".
// No Next 16 o `template` só vale para segmentos FILHOS: a home, que é deste
// mesmo segmento, declara o título completo (ver app/page.tsx).
export const metadata: Metadata = {
  title: { default: "Atlas", template: "%s · Atlas" },
  description: "Lista priorizada de cobrança para pequenos negócios",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col lg:flex-row bg-fundo text-texto">
        {/* Primeiro item do Tab: pula a navegação. Invisível até ganhar foco. */}
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-60
                     focus:px-3 focus:py-2 focus:rounded-md focus:bg-superficie focus:text-texto
                     focus:text-corpo focus:font-normal focus:shadow-flutuante"
        >
          Pular para o conteúdo
        </a>
        {/* Avisos no layout: sobrevivem à revalidação que tira da fila a
            linha que acabou de ser registrada (ver components/Avisos.tsx). */}
        <Avisos>
          <NavbarWrapper />
          <div id="conteudo" tabIndex={-1} className="flex-1 min-w-0 outline-none">
            {children}
          </div>
        </Avisos>
      </body>
    </html>
  );
}
