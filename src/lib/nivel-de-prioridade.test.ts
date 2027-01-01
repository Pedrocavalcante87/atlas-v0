import { describe, expect, it } from 'vitest';
import { niveisDePrioridade } from './nivel-de-prioridade';

const grupo = (id: string, scoreTotal: number, diasAtrasoMax = 10) => ({
  cliente: { id, nome: id, telefone: '5511999990000', criado_em: '' },
  scoreTotal,
  diasAtrasoMax,
});

const niveis = (...g: ReturnType<typeof grupo>[]) => [...niveisDePrioridade(g).values()];

describe('niveisDePrioridade', () => {
  it('o terço de maior pontuação dos vencidos é crítico e o resto é alto', () => {
    expect(niveis(...[900, 800, 700, 600, 500, 400].map((s, i) => grupo(`c${i}`, s)))).toEqual([
      'critica', 'critica', 'alta', 'alta', 'alta', 'alta',
    ]);
  });

  it('um valor muito acima dos outros não rebaixa o resto', () => {
    expect(niveis(grupo('a', 39_000_000), grupo('b', 900), grupo('c', 800))).toEqual(['critica', 'alta', 'alta']);
  });

  it('empate fica no mesmo nível', () => {
    expect(niveis(grupo('a', 500), grupo('b', 500), grupo('c', 500))).toEqual(['critica', 'critica', 'critica']);
  });

  it('vence hoje é médio, a vencer é baixo, e nenhum entra na divisão', () => {
    expect(niveis(grupo('a', 500), grupo('hoje', 0, 0), grupo('depois', 0, -2))).toEqual(['critica', 'media', 'baixa']);
    expect(niveis(grupo('hoje', 0, 0))).toEqual(['media']);
    expect(niveis(grupo('depois', 0, -1))).toEqual(['baixa']);
  });

  it('vencido nunca divide o nível com quem não venceu', () => {
    const vencidos = Array.from({ length: 30 }, (_, i) => grupo(`v${i}`, 30 - i, 1));
    const r = niveis(...vencidos, grupo('hoje', 0, 0), grupo('depois', 0, -3));
    expect(new Set(r.slice(0, 30))).toEqual(new Set(['critica', 'alta']));
    expect(r.slice(30)).toEqual(['media', 'baixa']);
  });

  it('o nível nunca sobe descendo a lista', () => {
    const peso = { critica: 3, alta: 2, media: 1, baixa: 0 };
    for (let n = 1; n <= 25; n++) {
      const pesos = niveis(...Array.from({ length: n }, (_, i) => grupo(`c${i}`, 1000 - i))).map((x) => peso[x]);
      expect(pesos).toEqual([...pesos].sort((a, b) => b - a));
      expect(pesos[0]).toBe(3);
    }
  });

  it('fila vazia não quebra', () => {
    expect(niveis()).toEqual([]);
  });
});
