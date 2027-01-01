import type { ButtonHTMLAttributes, AnchorHTMLAttributes, ReactNode } from 'react';
import { IconeCarregando } from './Icone';

// ---------------------------------------------------------------------------
// Botão do sistema. Existe para que "qual verde?", "qual altura?" e "como fica
// desabilitado?" tenham UMA resposta — antes cada tela respondia sozinha e as
// respostas já divergiam (px-4 py-2.5 aqui, px-3 py-1.5 ali, dois azuis).
//
// Variante é PAPEL, não cor: `primario` é a ação que a tela existe para
// receber, e só deve haver uma por bloco. Trocar a identidade um dia é mudar
// este arquivo, não caçar `bg-emerald-600` em seis lugares.
// ---------------------------------------------------------------------------

export type VarianteBotao = 'primario' | 'suave' | 'secundario' | 'sutil' | 'perigo';
export type TamanhoBotao = 'sm' | 'md' | 'lg' | 'xl';

const VARIANTES: Record<VarianteBotao, string> = {
  // A borda interna clara (inset) dá ao botão sólido um relevo de 1px sem
  // sombra nenhuma — é o truque que mantém o botão com presença física num
  // sistema que baniu elevação.
  primario:
    'bg-marca-700 text-white border border-marca-800 ' +
    'shadow-[inset_0_1px_0_0_rgb(255_255_255/0.12)] ' +
    'hover:bg-marca-800 active:bg-marca-900 active:shadow-none',
  // A mesma ação do primário, repetida em lista: tingida em repouso, cheia sob
  // o cursor (o do botão ou o da linha, que marca `group/linha`).
  suave:
    'bg-marca-50 text-marca-800 border border-marca-100 ' +
    'hover:bg-marca-700 hover:text-white hover:border-marca-800 ' +
    'md:group-hover/linha:bg-marca-700 md:group-hover/linha:text-white md:group-hover/linha:border-marca-800 ' +
    'focus-visible:bg-marca-700 focus-visible:text-white active:bg-marca-900',
  secundario:
    'bg-superficie text-texto border border-borda-forte ' +
    'hover:bg-superficie-sutil hover:border-tinta-400 active:bg-superficie-afundada',
  sutil:
    'bg-transparent text-texto-suave border border-transparent ' +
    'hover:bg-superficie-afundada hover:text-texto active:bg-borda',
  // Contorno, não preenchido: uma ação destrutiva não deve competir em peso
  // visual com a ação principal da tela — ela precisa ser encontrável, não
  // convidativa. O fundo rosado (2027-01-01) a separa do botão secundário ao
  // lado. Vira sólida só no hover, quando a intenção já está clara.
  perigo:
    'bg-risco-50 text-risco-700 border border-risco-200 ' +
    'hover:bg-risco-600 hover:text-white hover:border-risco-600 active:bg-risco-700',
};

// Altura e respiro horizontal crescem juntos; o texto não cresce junto de
// propósito. Botão grande com letra grande vira banner — o que muda entre os
// tamanhos é a área de clique e o peso na composição, não o volume do texto.
const TAMANHOS: Record<TamanhoBotao, string> = {
  sm: 'h-9 px-4 text-legenda gap-1.5',
  md: 'h-10 px-5 text-corpo gap-2',
  lg: 'h-11 px-5 text-base gap-2',
  // Só a ação única de uma tela sem mais nada — hoje, "Entrar". Aqui o texto
  // cresce junto porque o botão é a composição, não um item dela.
  xl: 'h-12 px-5 text-destaque gap-2',
};

const BASE =
  'inline-flex items-center justify-center rounded-full font-medium leading-none ' +
  // Tracking levemente fechado: em peso 600 e caixa baixa, o rótulo curto de
  // um botão abre demais e perde a leitura como bloco único.
  'tracking-[-0.006em] whitespace-nowrap ' +
  'transition-[background-color,border-color,color,transform] duration-150 ease-out select-none cursor-pointer ' +
  // Afunda 2% enquanto apertado: a resposta ao toque vem antes da do servidor.
  'motion-safe:active:scale-[0.98] ' +
  'disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed ' +
  // Carregando também desabilita, mas não pode parecer inativo: o botão
  // esmaecido lia como "não dá para clicar", não como "estou trabalhando".
  // O seletor composto é mais específico que `disabled:` e vence sem
  // depender da ordem das classes no CSS gerado.
  'data-[carregando]:disabled:opacity-100';

function classes(variante: VarianteBotao, tamanho: TamanhoBotao, largura?: boolean, extra?: string) {
  return [BASE, VARIANTES[variante], TAMANHOS[tamanho], largura ? 'w-full' : '', extra ?? '']
    .filter(Boolean)
    .join(' ');
}

/**
 * As classes do botão, para aplicar num elemento que não é `<button>` nem
 * `<a>` cru — na prática, o `Link` do Next, que precisa ser ele mesmo para
 * navegar sem recarregar a página. Mesma resposta para "qual verde?", sem
 * copiar a lista de classes na tela (o estado vazio da home fazia isso).
 */
export function estiloBotao(
  variante: VarianteBotao = 'secundario',
  tamanho: TamanhoBotao = 'md',
  largura?: boolean,
) {
  return classes(variante, tamanho, largura);
}

interface ComunsBotao {
  variante?: VarianteBotao;
  tamanho?: TamanhoBotao;
  largura?: boolean;
  children: ReactNode;
}

type PropsBotao = ComunsBotao & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> & {
  className?: string;
  /** Mostra o indicador de progresso e desabilita. O texto continua sendo de
   *  quem chama ("Analisando…"), porque só ele sabe o que está acontecendo. */
  carregando?: boolean;
};

export function Botao({
  variante = 'secundario',
  tamanho = 'md',
  largura,
  className,
  carregando = false,
  disabled,
  children,
  ...props
}: PropsBotao) {
  return (
    <button
      className={classes(variante, tamanho, largura, className)}
      disabled={disabled || carregando}
      aria-busy={carregando || undefined}
      data-carregando={carregando || undefined}
      {...props}
    >
      {carregando && <IconeCarregando className="w-3.5 h-3.5 motion-safe:animate-spin" />}
      {children}
    </button>
  );
}

type PropsBotaoLink = ComunsBotao & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className'> & {
  className?: string;
};

/** Mesma aparência, elemento `<a>` — para navegação e links externos (wa.me). */
export function BotaoLink({
  variante = 'secundario',
  tamanho = 'md',
  largura,
  className,
  children,
  ...props
}: PropsBotaoLink) {
  return (
    <a className={classes(variante, tamanho, largura, className)} {...props}>
      {children}
    </a>
  );
}
