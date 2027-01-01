import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { faixaDeIdade, resumirCarteira } from './carteira';
import { resumirDia } from './resumo-do-dia';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-08-10T15:00:00Z'));
});
afterEach(() => vi.useRealTimers());

const t = (cliente_id: string, valor: number, data_vencimento: string) => ({
  cliente_id,
  valor,
  data_vencimento,
  clientes: { nome: cliente_id.toUpperCase() },
});

describe('faixaDeIdade', () => {
  it.each([
    [-5, 'no-prazo'],
    [0, 'no-prazo'],
    [1, 'ate-7'],
    [7, 'ate-7'],
    [8, 'ate-30'],
    [30, 'ate-30'],
    [31, 'ate-60'],
    [60, 'ate-60'],
    [61, 'mais-de-60'],
  ])('%i dias → %s', (dias, faixa) => expect(faixaDeIdade(dias)).toBe(faixa));
});

describe('resumirCarteira', () => {
  const titulos = [
    t('a', 0.1, '2026-08-10'),
    t('a', 0.2, '2026-08-09'),
    t('b', 500, '2026-07-20'),
    t('c', 500, '2026-01-01'),
    t('d', 90, '2026-12-01'),
  ];

  it('as faixas somam o mesmo "em aberto" do indicador', () => {
    const { porIdade } = resumirCarteira(titulos);
    expect(porIdade.map((p) => p.quantidade)).toEqual([2, 1, 1, 0, 1]);
    const soma = porIdade.reduce((s, p) => s + p.valor, 0);
    expect(soma).toBeCloseTo(resumirDia([], titulos).emAberto.valor, 2);
  });

  it('soma por cliente, do maior para o menor, com empate pelo nome', () => {
    const { maioresDevedores, clientes } = resumirCarteira(titulos, 3);
    expect(maioresDevedores.map((d) => [d.id, d.valor])).toEqual([
      ['b', 500],
      ['c', 500],
      ['d', 90],
    ]);
    expect(clientes).toBe(4);
    expect(resumirCarteira(titulos).maioresDevedores[3]).toMatchObject({ quantidade: 2, valor: 0.3 });
  });

  it('sem título em aberto: cinco faixas zeradas e ninguém devendo', () => {
    const vazia = resumirCarteira([]);
    expect(vazia.porIdade).toHaveLength(5);
    expect(vazia.porIdade.every((p) => p.valor === 0)).toBe(true);
    expect(vazia.maioresDevedores).toEqual([]);
  });
});
