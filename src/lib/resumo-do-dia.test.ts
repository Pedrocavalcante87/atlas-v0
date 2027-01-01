import { describe, it, expect } from 'vitest';
import { resumirDia } from './resumo-do-dia';

const t = (diasAtraso: number, valor: number, cliente_id = 'c1') => ({ diasAtraso, valor, cliente_id });

describe('resumirDia', () => {
  it('separa vencidos, vencem hoje e a vencer pelo sinal de diasAtraso', () => {
    const fila = [t(10, 100), t(1, 50), t(0, 30), t(-2, 20), t(-3, 5)];
    const r = resumirDia(fila, fila);
    expect(r.vencidos).toEqual({ quantidade: 2, valor: 150 });
    expect(r.vencemHoje).toEqual({ quantidade: 1, valor: 30 });
    expect(r.aVencer).toEqual({ quantidade: 2, valor: 25 });
  });

  it('divide os vencidos em atraso longo (mais de 7 dias) e leve, sem perder nenhum', () => {
    const fila = [t(8, 100), t(7, 50), t(1, 0.1), t(0, 30), t(-1, 9)];
    const r = resumirDia(fila, fila);
    expect(r.atrasoLongo).toEqual({ quantidade: 1, valor: 100 });
    expect(r.atrasoLeve).toEqual({ quantidade: 2, valor: 50.1 });
    expect(r.atrasoLongo.valor + r.atrasoLeve.valor).toBeCloseTo(r.vencidos.valor, 2);
  });

  it('a fila soma os três grupos e conta clientes distintos', () => {
    const fila = [t(5, 100, 'a'), t(2, 50, 'a'), t(0, 10, 'b'), t(-1, 1, 'c')];
    const r = resumirDia(fila, fila);
    expect(r.naFila).toEqual({ quantidade: 4, valor: 161, clientes: 3 });
  });

  it('em aberto conta o que não está na fila hoje (promessa, vencimento distante)', () => {
    const fila = [t(3, 100)];
    const naoPagos = [{ valor: 100 }, { valor: 900 }, { valor: 1500.5 }];
    const r = resumirDia(fila, naoPagos);
    expect(r.naFila.valor).toBe(100);
    expect(r.emAberto).toEqual({ quantidade: 3, valor: 2500.5 });
  });

  it('soma em centavos: 0,10 + 0,20 dá 0,30, não 0,30000000000000004', () => {
    const fila = [t(1, 0.1), t(1, 0.2)];
    const r = resumirDia(fila, fila);
    expect(r.vencidos.valor).toBe(0.3);
    expect(r.emAberto.valor).toBe(0.3);
  });

  it('aceita o numeric que o PostgREST devolve como texto', () => {
    const r = resumirDia([t(1, '1234.56' as unknown as number)], [{ valor: '1234.56' as unknown as number }]);
    expect(r.vencidos.valor).toBe(1234.56);
    expect(r.emAberto.valor).toBe(1234.56);
  });

  it('sem nada na fila e nada em aberto, tudo é zero — um zero lido, não suposto', () => {
    const r = resumirDia([], []);
    expect(r.naFila).toEqual({ quantidade: 0, valor: 0, clientes: 0 });
    expect(r.emAberto).toEqual({ quantidade: 0, valor: 0 });
  });
});
