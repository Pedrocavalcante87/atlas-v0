// ---------------------------------------------------------------------------
// Marca do Atlas — direção "Dobra", escolhida em 2026-12-15.
//
// Duas lâminas que se apoiam uma na outra: a esquerda cheia, a direita em meio
// tom, como papel dobrado. A travessa sai da lâmina cheia e encosta na clara.
// Decisões deliberadas:
//
//  - **Forma cheia, não traço.** A versão anterior era um "A" de traço de
//    2,75px; cheio, o símbolo segura presença em 16px e em fundo escuro.
//  - **Dois tons de uma cor só.** A lâmina clara é a mesma `currentColor` com
//    opacidade, então o símbolo continua servindo em fundo claro, escuro e
//    dentro de botão sem uma variante para cada.
//  - **Cortes retos.** Coerente com o resto do sistema: é um produto que
//    mostra dinheiro devido.
//
// Mudou o desenho? Mude também `app/icon.svg`, que repete estes caminhos.
// ---------------------------------------------------------------------------

interface PropsSimbolo {
  className?: string;
}

export function SimboloAtlas({ className = 'w-5 h-5' }: PropsSimbolo) {
  return (
    <svg viewBox="0 0 32 32" fill="currentColor" className={className} aria-hidden="true">
      <path d="M3 28 L13.5 3.5 L19.5 3.5 L9.2 28 Z" />
      <path d="M13.5 3.5 L19.5 3.5 L29 28 L22.8 28 Z" opacity={0.5} />
      <path d="M11.6 17.5 H21.1 L22.4 21 H10.2 Z" />
    </svg>
  );
}

interface PropsMarca {
  /** Esconde o nome, deixando só o símbolo (espaços estreitos). */
  apenasSimbolo?: boolean;
  /** Sobre fundo escuro: símbolo em verde claro, para a lâmina em meio tom não sumir. */
  escura?: boolean;
  className?: string;
}

export default function Marca({ apenasSimbolo = false, escura = false, className = '' }: PropsMarca) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <SimboloAtlas className={escura ? 'w-6.5 h-6.5 shrink-0 text-marca-300' : 'w-5 h-5 shrink-0'} />
      {!apenasSimbolo && (
        // Peso 600 e tracking fechado: o wordmark precisa ler como marca, não
        // como um título qualquer da interface. O símbolo em 20px e o texto em
        // 15px dão ao conjunto altura suficiente para ancorar a barra — em
        // 18px/15px a marca competia de igual para igual com os links de
        // navegação e nada liderava.
        <span className={`font-semibold ${escura ? 'text-titulo' : 'text-destaque'} tracking-[-0.025em] leading-none`}>
          Atlas
        </span>
      )}
    </span>
  );
}
