import { describe, it, expect } from 'vitest';
import { marcasDoEixo, marcasInteiras, moedaCurta, pontoMaisPerto, posicaoX, tracoDaLinha } from './grafico';

describe('marcasDoEixo', () => {
  it.each([
    [0, [0, 1]],
    [3, [0, 1, 2, 3]],
    [7600, [0, 5000, 10000]],
    [45000, [0, 20000, 40000, 60000]],
    [0.3, [0, 0.1, 0.2, 0.3]],
  ])('maior %d → %j', (maior, marcas) => expect(marcasDoEixo(maior)).toEqual(marcas));

  it('o topo nunca fica abaixo do maior valor', () => {
    for (let v = 0.01; v < 1e8; v *= 1.37) {
      const m = marcasDoEixo(v);
      expect(m[m.length - 1]).toBeGreaterThanOrEqual(v * (1 - 1e-9));
      expect(m.length).toBeLessThanOrEqual(5);
    }
  });
});

it('contagem só tem marca inteira, sem repetir', () => {
  for (let n = 0; n < 200; n++) {
    const m = marcasInteiras(n);
    expect(m.every(Number.isInteger)).toBe(true);
    expect(new Set(m).size).toBe(m.length);
    expect(m[m.length - 1]).toBeGreaterThanOrEqual(n);
  }
});

it('traço vai da esquerda à direita com o zero embaixo', () => {
  expect(tracoDaLinha([0, 50, 100], 100)).toBe('M0.000 100.000 L50.000 50.000 L100.000 0.000');
  expect(posicaoX(0, 1)).toBe(50);
});

it('acha o ponto mais perto do cursor, sem sair da série', () => {
  expect([-1, 0, 0.24, 0.26, 1, 9].map((f) => pontoMaisPerto(f, 3))).toEqual([0, 0, 0, 1, 2, 2]);
});

it('moeda curta do eixo', () => {
  expect([0, 500, 1500, 20000, 1200000].map(moedaCurta)).toEqual([
    'R$ 0', 'R$ 500', 'R$ 1,5 mil', 'R$ 20 mil', 'R$ 1,2 mi',
  ]);
});
