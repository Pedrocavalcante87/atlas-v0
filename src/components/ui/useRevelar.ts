'use client';

import { useLayoutEffect, type RefObject } from 'react';

/**
 * Segura a animação de entrada de um gráfico que nasceu fora da tela até ele
 * aparecer (`data-espera`, em globals.css). Sem JavaScript, ou sem suporte, a
 * animação roda na carga e o gráfico está pronto quando se chega nele.
 */
export function useRevelar(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.espera = '';
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        delete el.dataset.espera;
        io.disconnect();
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      delete el.dataset.espera;
    };
  }, [ref]);
}
