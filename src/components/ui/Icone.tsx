// ---------------------------------------------------------------------------
// Ícones de ação do sistema.
//
// Todos partem do mesmo grid de 16, mesma espessura (1.6) e mesmas terminações
// arredondadas — é o que faz um conjunto parecer um conjunto e não uma coleção
// de símbolos avulsos. Herdam `currentColor`, então quem os usa decide a cor
// pelo estado, não por variante do ícone.
//
// Nenhum ícone aqui aparece sozinho: em ação destrutiva ou financeira, ícone
// sem rótulo acessível é adivinhação. Quem usa passa `aria-label` no botão.
// ---------------------------------------------------------------------------

interface PropsIcone {
  className?: string;
}

const BASE = {
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

/** WhatsApp — a ação principal do produto. Glifo oficial simplificado ao grid. */
export function IconeWhatsApp({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M2.6 13.4l.8-2.7a5.6 5.6 0 1 1 2.1 2l-2.9.7z" />
      <path d="M6.1 6.2c.2.7.6 1.4 1.1 1.9.5.5 1.2.9 1.9 1.1l.7-.8 1.4.6-.2 1.1c-1 .2-2.3-.3-3.4-1.4C6.5 7.6 6 6.3 6.2 5.3l1.1-.2.6 1.4-.8.7z" />
    </svg>
  );
}

/** Barras — a tela de dados e números da carteira. */
export function IconeDados({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M3 13V8.5M8 13V3M13 13V6" />
    </svg>
  );
}

/** Lupa — campo de busca. */
export function IconeBusca({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <circle cx="7" cy="7" r="4.3" />
      <path d="m10.2 10.2 3.2 3.2" />
    </svg>
  );
}

/** Relógio — o que ainda vai vencer. */
export function IconeRelogio({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <circle cx="8" cy="8" r="5.8" />
      <path d="M8 4.8V8l2.2 1.4" />
    </svg>
  );
}

/** Clientes cadastrados. */
export function IconePessoas({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <circle cx="6" cy="5.2" r="2.4" />
      <path d="M1.8 13.2c0-2.4 1.9-4 4.2-4s4.2 1.6 4.2 4" />
      <path d="M10.6 3.1a2.4 2.4 0 0 1 0 4.2M12 9.7c1.3.6 2.2 1.8 2.2 3.5" />
    </svg>
  );
}

/** Telefone — abre o discador com `tel:`. */
export function IconeTelefone({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M5.2 2.8H3.4c-.6 0-1 .5-1 1.1a10 10 0 0 0 9.5 9.5c.6 0 1.1-.4 1.1-1v-1.8l-2.6-.9-1.1 1.4a8.2 8.2 0 0 1-3.5-3.5l1.4-1.1z" />
    </svg>
  );
}

/** Marcar como pago. Círculo fechado + verificação: conclusão, não "ok". */
export function IconePago({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <circle cx="8" cy="8" r="5.8" />
      <path d="M5.6 8.2l1.7 1.7 3.1-3.6" />
    </svg>
  );
}

/** Calendário — registrar promessa de pagamento. */
export function IconePromessa({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <rect x="2.4" y="3.4" width="11.2" height="10.2" rx="1.4" />
      <path d="M2.4 6.4h11.2M5.6 2.2v2M10.4 2.2v2" />
    </svg>
  );
}

/** Sem resposta — silenciar temporariamente. */
export function IconeSemResposta({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <circle cx="8" cy="8" r="5.8" />
      <path d="M5.4 8h5.2" />
    </svg>
  );
}

/** Divisa de expansão. Gira 90° quando a linha abre (transição no consumidor). */
export function IconeDivisa({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M6.2 3.8L10.4 8l-4.2 4.2" />
    </svg>
  );
}

/** Seta de importação, usada na barra superior. */
export function IconeImportar({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M8 3.5v7M4.5 7L8 3.5 11.5 7M3 12.5h10" />
    </svg>
  );
}

/** Alerta — erro ou aviso que pede atenção (triângulo com exclamação). */
export function IconeAlerta({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M7.1 2.9a1 1 0 0 1 1.8 0l5.2 9.4a1 1 0 0 1-.9 1.5H2.8a1 1 0 0 1-.9-1.5z" />
      <path d="M8 6.3v3.1M8 11.5h.01" />
    </svg>
  );
}

/** Informação — aviso neutro, sem urgência. */
export function IconeInfo({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <circle cx="8" cy="8" r="5.8" />
      <path d="M8 7.4v3.6M8 5.2h.01" />
    </svg>
  );
}

/** Arquivo — planilha selecionada para importar. */
export function IconeArquivo({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M4 2.2h5.1L12 5.1v8.7H4z" />
      <path d="M9.1 2.2v2.9H12M6 8.4h4M6 10.8h4" />
    </svg>
  );
}

/** Voltar — link de retorno no cabeçalho de página. */
export function IconeVoltar({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M12.5 8h-9M7.2 4.3 3.5 8l3.7 3.7" />
    </svg>
  );
}

/** Sair — encerrar a sessão neste navegador. */
export function IconeSair({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M6.4 2.8H3.6a.8.8 0 0 0-.8.8v8.8a.8.8 0 0 0 .8.8h2.8" />
      <path d="M10.2 5.2 13 8l-2.8 2.8M13 8H6.4" />
    </svg>
  );
}

/** Fechar / cancelar. */
export function IconeFechar({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="m4.4 4.4 7.2 7.2M11.6 4.4l-7.2 7.2" />
    </svg>
  );
}

/** Retorno — título que voltou à fila (promessa vencida ou fim do silêncio). */
export function IconeRetorno({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M3.4 8a4.6 4.6 0 1 0 1.4-3.3" />
      <path d="M3.2 2.6v2.6h2.6" />
    </svg>
  );
}

/** Carregando — quem usa aplica `animate-spin` (respeitando motion-safe). */
export function IconeCarregando({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M8 2.2a5.8 5.8 0 1 1-5.8 5.8" />
    </svg>
  );
}

/** E-mail — envelope, dentro do campo de login. */
export function IconeEmail({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <rect x="2.2" y="3.6" width="11.6" height="8.8" rx="1.4" />
      <path d="m2.6 4.6 5.4 4 5.4-4" />
    </svg>
  );
}

/** Cadeado — campo de senha. */
export function IconeCadeado({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <rect x="3.2" y="7" width="9.6" height="6.8" rx="1.4" />
      <path d="M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7" />
    </svg>
  );
}

/** Olho — mostrar a senha digitada. */
export function IconeOlho({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M1.8 8s2.3-4.4 6.2-4.4S14.2 8 14.2 8s-2.3 4.4-6.2 4.4S1.8 8 1.8 8z" />
      <circle cx="8" cy="8" r="1.9" />
    </svg>
  );
}

/** Olho cortado — esconder a senha de novo. */
export function IconeOlhoFechado({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M6.3 3.8A6.4 6.4 0 0 1 8 3.6c3.9 0 6.2 4.4 6.2 4.4a10.6 10.6 0 0 1-1.6 2.1M4.3 4.9A10.7 10.7 0 0 0 1.8 8s2.3 4.4 6.2 4.4a6 6 0 0 0 3.1-.9" />
      <path d="M6.7 6.7a1.9 1.9 0 0 0 2.6 2.6M2.4 2.4l11.2 11.2" />
    </svg>
  );
}

/** Seta para a frente — ação que leva adiante (entrar). */
export function IconeSeta({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M3.5 8h9M8.8 4.3 12.5 8l-3.7 3.7" />
    </svg>
  );
}

/** Verificação simples, sem círculo — item confirmado numa lista. */
export function IconeVerificar({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="m3.4 8.4 3 3 6.2-6.8" />
    </svg>
  );
}

/** Raio — prioridade crítica. */
export function IconeRaio({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M8.9 2 3.9 9h3.7l-.6 5 5-7H8.3z" />
    </svg>
  );
}

/** Chama — prioridade alta. */
export function IconeChama({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M8.3 2c.4 2.3 3.7 3.6 3.7 7.2a4 4 0 0 1-8 0c0-1.6.8-2.6 1.6-3.4.2 1 .7 1.6 1.4 1.8C6.8 5.6 7.1 3.4 8.3 2z" />
    </svg>
  );
}

/** Bandeira — prioridade média. */
export function IconeBandeira({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M4 14V2.8M4 3.2h7.8L10 6l1.8 2.8H4" />
    </svg>
  );
}

/** Nuvem com seta — área de soltar o arquivo. */
export function IconeNuvem({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M4.9 12.3H4.5a3.1 3.1 0 0 1-.3-6.2 4 4 0 0 1 7.7-.3 3.3 3.3 0 0 1-.3 6.5h-.5M8 13.8V8.2M6 10l2-2 2 2" />
    </svg>
  );
}

/** Tabela — as colunas da planilha. */
export function IconeTabela({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M2.5 3h11v10h-11zM2.5 6.3h11M2.5 9.7h11M6.5 6.3V13" />
    </svg>
  );
}

/** Lâmpada — dica. */
export function IconeLampada({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M6.2 11.2a4.3 4.3 0 1 1 3.6 0v.8H6.2zM6.7 14h2.6" />
    </svg>
  );
}

/** Lixeira — ação que apaga. */
export function IconeLixeira({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="M3 4.5h10M6.3 4.5V2.8h3.4v1.7M4.2 4.5l.6 8.7h6.4l.6-8.7M6.8 7.2v3.4M9.2 7.2v3.4" />
    </svg>
  );
}

/** Camadas — o conjunto todo. */
export function IconeCamadas({ className = 'w-4 h-4' }: PropsIcone) {
  return (
    <svg {...BASE} className={className}>
      <path d="m8 2.5 5.7 2.9L8 8.3 2.3 5.4zM2.3 8 8 10.9 13.7 8M2.3 10.7 8 13.6l5.7-2.9" />
    </svg>
  );
}
