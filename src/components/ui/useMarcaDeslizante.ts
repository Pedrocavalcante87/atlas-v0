'use client';

import { useLayoutEffect, type RefObject } from 'react';

/**
 * Põe `marca` (um elemento `absolute left-0 top-0`) atrás do item ativo de
 * `caixa` e a desliza quando ele muda. Usada no filtro e no menu.
 *
 * `chave` muda quando o item ativo muda. Sem item ativo, a marca some.
 */
export function useMarcaDeslizante(
  caixa: RefObject<HTMLElement | null>,
  marca: RefObject<HTMLElement | null>,
  seletor: string,
  chave: string,
) {
  useLayoutEffect(() => {
    const el = caixa.current!;
    const m = marca.current!;
    const medir = () => {
      const b = el.querySelector<HTMLElement>(seletor);
      m.style.setProperty('opacity', b ? '1' : '0');
      if (!b) return;
      m.style.setProperty('width', `${b.offsetWidth}px`);
      m.style.setProperty('height', `${b.offsetHeight}px`);
      m.style.setProperty('transform', `translate(${b.offsetLeft}px, ${b.offsetTop}px)`);
    };
    medir();
    // Liga a transição só depois da primeira posição: senão a marca nasceria
    // voando do canto. Também vale para a quebra de linha ao girar o celular.
    const id = requestAnimationFrame(() => m.setAttribute('data-pronta', ''));
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(id);
      ro.disconnect();
    };
  }, [caixa, marca, seletor, chave]);
}
