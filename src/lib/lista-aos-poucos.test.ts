import { expect, it } from 'vitest';
import { quantosDesenhar } from './lista-aos-poucos';

it('fila curta aparece inteira', () => {
  expect(quantosDesenhar(50, 0, 12)).toBe(12);
  expect(quantosDesenhar(50, -1, 0)).toBe(0);
});

it('fila longa mostra só o pedido', () => {
  expect(quantosDesenhar(50, 0, 1008)).toBe(50);
  expect(quantosDesenhar(100, 49, 1008)).toBe(100);
});

it('o próximo a cobrar nunca fica escondido', () => {
  expect(quantosDesenhar(50, 50, 1008)).toBe(100);
  expect(quantosDesenhar(50, 1007, 1008)).toBe(1008);
});

it('todos já cobrados: não há próximo a alcançar', () => {
  expect(quantosDesenhar(50, -1, 1008)).toBe(50);
});
