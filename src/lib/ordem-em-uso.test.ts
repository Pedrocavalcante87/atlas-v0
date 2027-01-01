import { describe, expect, it } from 'vitest';
import { manterOrdem } from './ordem-em-uso';

describe('manterOrdem', () => {
  it('quem caiu na ordem nova fica onde estava', () => {
    expect(manterOrdem(['b', 'c', 'd', 'a'], ['a', 'b', 'c', 'd'])).toEqual(['a', 'b', 'c', 'd']);
  });

  it('quem saiu da fila sai da tela', () => {
    expect(manterOrdem(['c', 'a'], ['a', 'b', 'c'])).toEqual(['a', 'c']);
  });

  it('quem chegou entra depois de quem vem antes dele na ordem nova', () => {
    expect(manterOrdem(['x', 'b', 'y', 'z', 'a'], ['a', 'b'])).toEqual(['x', 'a', 'b', 'y', 'z']);
  });

  it('nunca perde nem repete cliente, e repetir não muda nada', () => {
    const nova = ['e', 'n1', 'a', 'd', 'n2', 'b'];
    const uma = manterOrdem(nova, ['a', 'b', 'c', 'd', 'e']);
    expect([...uma].sort()).toEqual([...nova].sort());
    expect(manterOrdem(nova, uma)).toEqual(uma);
  });
});
