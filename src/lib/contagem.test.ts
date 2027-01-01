import { describe, it, expect } from 'vitest';
import { percentual, quadro, suavizar } from './contagem';

describe('quadro', () => {
  it('termina exatamente no valor recebido', () => {
    for (const v of [1274192, 0.1 + 0.2, 99.99, 1e9 + 0.01, 0, -3.5]) {
      expect(quadro(0, v, 1, 2)).toBe(v);
      expect(quadro(0, v, 1.7, 2)).toBe(v);
    }
  });

  it('nunca passa do valor nem volta, e não mostra fração de centavo', () => {
    let anterior = 0;
    for (let t = 0; t <= 1; t += 0.01) {
      const v = quadro(0, 1274192.37, t, 2);
      expect(v).toBeGreaterThanOrEqual(anterior);
      expect(v).toBeLessThanOrEqual(1274192.37);
      expect(Math.abs(v * 100 - Math.round(v * 100))).toBeLessThan(1e-6);
      anterior = v;
    }
  });

  it('desce quando o valor cai, e conta inteiros sem casa decimal', () => {
    expect(quadro(100, 40, 0, 2)).toBe(100);
    expect(quadro(100, 40, 0.5, 2)).toBeLessThan(100);
    expect(quadro(100, 40, 0.5, 2)).toBeGreaterThan(40);
    expect(Number.isInteger(quadro(0, 7, 0.33, 0))).toBe(true);
  });

  it('partida inválida mostra direto o valor', () => {
    expect(quadro(NaN, 50, 0.2, 2)).toBe(50);
  });
});

it('suavizar vai de 0 a 1 e respeita os limites', () => {
  expect([suavizar(-1), suavizar(0), suavizar(1), suavizar(2)]).toEqual([0, 0, 1, 1]);
  expect(suavizar(0.5)).toBeGreaterThan(0.5); // desacelera: passa da metade cedo
});

describe('percentual', () => {
  it.each([
    [0, 11, 0],
    [2, 11, 18],
    [199, 200, 99],
    [11, 11, 100],
    [0, 0, 0],
    [3, 2, 100],
  ])('%i de %i → %i%%', (parte, todo, p) => expect(percentual(parte, todo)).toBe(p));
});
