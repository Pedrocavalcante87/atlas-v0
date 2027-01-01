import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { faixaDeVencimento, resumirCarteira } from './carteira';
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

describe('faixaDeVencimento', () => {
  it.each([
    [-31, 'vence-mais-de-30'],
    [-30, 'vence-30'],
    [-8, 'vence-30'],
    [-7, 'vence-7'],
    [-1, 'vence-7'],
    [0, 'hoje'],
    [1, 'vencido-7'],
    [7, 'vencido-7'],
    [8, 'vencido-30'],
    [30, 'vencido-30'],
    [31, 'vencido-60'],
    [60, 'vencido-60'],
    [61, 'vencido-mais-de-60'],
  ])('%i dias → %s', (dias, faixa) => expect(faixaDeVencimento(dias)).toBe(faixa));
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
    const { porVencimento } = resumirCarteira(titulos);
    expect(porVencimento.map((p) => p.quantidade)).toEqual([1, 0, 1, 1, 1, 0, 0, 1]);
    const soma = porVencimento.reduce((s, p) => s + p.valor, 0);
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

  it('sem título em aberto: oito faixas zeradas e ninguém devendo', () => {
    const vazia = resumirCarteira([]);
    expect(vazia.porVencimento).toHaveLength(8);
    expect(vazia.porVencimento.every((p) => p.valor === 0)).toBe(true);
    expect(vazia.maioresDevedores).toEqual([]);
  });
});
