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
  const fins = tracoDaLinha([0, 50, 100], 100).split(/[MC]/).slice(1).map((t) => t.trim().split(' ').slice(-2).map(Number));
  expect(fins).toEqual([[0, 100], [50, 50], [100, 0]]);
  expect(posicaoX(0, 1)).toBe(50);
});

it('a curva nunca desenha um saldo fora do intervalo entre dois dias', () => {
  const valores = [40, 40, 90, 10, 12, 100, 100, 0, 3];
  const alturas = tracoDaLinha(valores, 100).split(/[MC]/).slice(1).map((t) => t.trim().split(' ').map(Number));
  for (let i = 1; i < valores.length; i++) {
    const [, c1, , c2] = alturas[i].map((v) => 100 - v);
    const [menor, maior] = [Math.min(valores[i - 1], valores[i]), Math.max(valores[i - 1], valores[i])];
    for (const c of [c1, c2]) {
      expect(c).toBeGreaterThanOrEqual(menor - 0.01);
      expect(c).toBeLessThanOrEqual(maior + 0.01);
    }
  }
});

it('acha o ponto mais perto do cursor, sem sair da série', () => {
  expect([-1, 0, 0.24, 0.26, 1, 9].map((f) => pontoMaisPerto(f, 3))).toEqual([0, 0, 0, 1, 2, 2]);
});

it('moeda curta do eixo', () => {
  expect([0, 500, 1500, 20000, 1200000].map(moedaCurta)).toEqual([
    'R$ 0', 'R$ 500', 'R$ 1,5 mil', 'R$ 20 mil', 'R$ 1,2 mi',
  ]);
});
