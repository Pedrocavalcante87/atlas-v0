import { describe, expect, it } from 'vitest';
import { passaNoFiltro, type FiltroDaFila } from './filtro-da-fila';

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
