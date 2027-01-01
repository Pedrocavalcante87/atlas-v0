import { describe, expect, it } from 'vitest';
import { niveisDePrioridade } from './nivel-de-prioridade';

const grupo = (id: string, scoreTotal: number, diasAtrasoMax = 10) => ({
  cliente: { id, nome: id, telefone: '5511999990000', criado_em: '' },
  scoreTotal,
  diasAtrasoMax,
});

const niveis = (...g: ReturnType<typeof grupo>[]) => [...niveisDePrioridade(g).values()];

describe('niveisDePrioridade', () => {
  it('divide os vencidos em três partes, na ordem da pontuação', () => {
    expect(niveis(...[900, 800, 700, 600, 500, 400].map((s, i) => grupo(`c${i}`, s)))).toEqual([
      'critica', 'critica', 'alta', 'alta', 'media', 'media',
    ]);
  });

  it('um valor muito acima dos outros não rebaixa o resto', () => {
    expect(niveis(grupo('a', 39_000_000), grupo('b', 900), grupo('c', 800))).toEqual(['critica', 'alta', 'media']);
  });

  it('empate fica no mesmo nível', () => {
    expect(niveis(grupo('a', 500), grupo('b', 500), grupo('c', 500))).toEqual(['critica', 'critica', 'critica']);
  });

  it('quem ainda não venceu é médio e não entra na divisão', () => {
    expect(niveis(grupo('a', 500), grupo('hoje', 0, 0), grupo('depois', 0, -2))).toEqual(['critica', 'media', 'media']);
    expect(niveis(grupo('hoje', 0, 0))).toEqual(['media']);
  });

  it('o nível nunca sobe descendo a lista', () => {
    const peso = { critica: 2, alta: 1, media: 0 };
    for (let n = 1; n <= 25; n++) {
      const pesos = niveis(...Array.from({ length: n }, (_, i) => grupo(`c${i}`, 1000 - i))).map((x) => peso[x]);
      expect(pesos).toEqual([...pesos].sort((a, b) => b - a));
      expect(pesos[0]).toBe(2);
    }
  });

  it('fila vazia não quebra', () => {
    expect(niveis()).toEqual([]);
  });
});
