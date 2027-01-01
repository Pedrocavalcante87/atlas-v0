import { describe, expect, it } from 'vitest';
import { passaNoFiltro, prazoNoRecorte, type FiltroDaFila } from './filtro-da-fila';

const TODOS: FiltroDaFila[] = ['todos', 'vencidos', 'atraso-longo', 'atraso-leve', 'hoje', 'a-vencer'];
const passa = (...dias: number[]) => TODOS.filter((f) => passaNoFiltro(f, dias.map((diasAtraso) => ({ diasAtraso }))));

describe('passaNoFiltro', () => {
  it.each([
    [8, ['todos', 'vencidos', 'atraso-longo']],
    [7, ['todos', 'vencidos', 'atraso-leve']],
    [1, ['todos', 'vencidos', 'atraso-leve']],
    [0, ['todos', 'hoje']],
    [-3, ['todos', 'a-vencer']],
    [-40, ['todos', 'a-vencer']], // voltou à fila por promessa vencida
  ])('um título com %d dias', (dias, filtros) => expect(passa(dias)).toEqual(filtros));

  it('cliente com títulos em prazos diferentes aparece em cada um deles', () => {
    expect(passa(38, 0)).toEqual(['todos', 'vencidos', 'atraso-longo', 'hoje']);
  });
});

describe('prazoNoRecorte', () => {
  const titulos = [59, 4, 0, -1, -3].map((diasAtraso) => ({ diasAtraso }));
  it.each([
    ['todos', 59],
    ['vencidos', 59],
    ['atraso-leve', 4],
    ['hoje', 0],
    ['a-vencer', -1],
  ] as const)('em %s, só os títulos do recorte contam', (f, dias) => expect(prazoNoRecorte(f, titulos)).toBe(dias));

  it('sem título no recorte não há prazo', () => expect(prazoNoRecorte('hoje', [{ diasAtraso: 3 }])).toBeNull());
});
