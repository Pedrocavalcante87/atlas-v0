'use client';

import { useLayoutEffect, useRef } from 'react';
import { DURACAO_CONTAGEM_MS, quadro } from '@/lib/contagem';
import { formatarMoeda } from '@/lib/format';

// ---------------------------------------------------------------------------
// Número que conta até o valor ao aparecer, e do valor antigo ao novo quando o
// dado muda. Recebe o valor real e anima só a apresentação.
//
// São duas camadas. Embaixo está o texto verdadeiro, escrito pelo servidor: é
// ele que o leitor de tela lê, que se copia e que dá a largura do cartão. Por
// cima passa o contador, `aria-hidden`, escrito direto no DOM (nenhum render
// por quadro) e retirado no fim. O número final não é o último quadro da
// animação: é o texto que sempre esteve lá.
//
// Casos em que não conta, e mostra o valor na hora: movimento reduzido, número
// fora da tela, JavaScript que chegou tarde (o valor já estava à vista, e
// voltá-lo a zero assustaria). Aba que vai para o fundo encerra a contagem:
// sem quadros, ela voltaria parada num valor que não existe.
// ---------------------------------------------------------------------------

interface PropsBase {
  valor: number;
  className?: string;
}

const inteiro = (v: number) => v.toLocaleString('pt-BR');

function Contador({
  valor,
  formatar,
  casas,
  className = '',
}: PropsBase & { formatar: (v: number) => string; casas: 0 | 2 }) {
  const caixa = useRef<HTMLSpanElement>(null);
  const camada = useRef<HTMLSpanElement>(null);
  const mostrado = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = caixa.current!;
    const visor = camada.current!;
    const de = mostrado.current ?? 0;

    const encerrar = () => {
      delete el.dataset.contando;
      el.dataset.contou = '';
      visor.textContent = '';
      mostrado.current = valor;
    };

    const r = el.getBoundingClientRect();
    const jaVisivel = mostrado.current === null && getComputedStyle(el.firstElementChild!).opacity !== '0';
    if (
      de === valor ||
      jaVisivel ||
      document.hidden ||
      r.bottom < 0 ||
      r.top > window.innerHeight ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      encerrar();
      return;
    }

    let pedido = 0;
    let inicio: number | null = null;
    const passo = (agora: number) => {
      inicio ??= agora;
      const t = (agora - inicio) / DURACAO_CONTAGEM_MS;
      if (t >= 1) return encerrar();
      mostrado.current = quadro(de, valor, t, casas);
      visor.textContent = formatar(mostrado.current);
      pedido = requestAnimationFrame(passo);
    };
    const aoEsconder = () => {
      if (document.hidden) parar();
    };
    // O relógio anda mesmo sem quadros: garante o fim.
    const limite = window.setTimeout(parar, DURACAO_CONTAGEM_MS + 400);
    function soltar() {
      cancelAnimationFrame(pedido);
      window.clearTimeout(limite);
      document.removeEventListener('visibilitychange', aoEsconder);
    }
    function parar() {
      soltar();
      encerrar();
    }

    visor.textContent = formatar(de);
    el.dataset.contando = '';
    document.addEventListener('visibilitychange', aoEsconder);
    pedido = requestAnimationFrame(passo);

    return () => {
      soltar();
      // `mostrado` fica onde parou: se o valor mudou no meio, a próxima
      // contagem continua dali.
      delete el.dataset.contando;
    };
  }, [valor, formatar, casas]);

  return (
    <span ref={caixa} className={`contador numero ${className}`}>
      <span className="contador-valor">{formatar(valor)}</span>
      <span ref={camada} aria-hidden className="contador-quadro" />
    </span>
  );
}

/** Contagem: clientes, títulos. Para dinheiro use `AnimatedCurrency`. */
export function AnimatedNumber(props: PropsBase) {
  return <Contador {...props} formatar={inteiro} casas={0} />;
}

/** Dinheiro em reais, sempre com centavos. */
export function AnimatedCurrency(props: PropsBase) {
  return <Contador {...props} formatar={formatarMoeda} casas={2} />;
}

/** Percentual já inteiro (ver lib/contagem.ts::percentual). */
export function AnimatedPercent(props: PropsBase) {
  return <Contador {...props} formatar={emPorcento} casas={0} />;
}
const emPorcento = (v: number) => `${v}%`;
