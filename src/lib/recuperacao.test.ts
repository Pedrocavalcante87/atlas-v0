import { describe, it, expect } from 'vitest';
import {
  somarRecuperado,
  recuperadoPorDia,
  inicioJanelaRecuperacao,
  JANELA_RECUPERACAO_DIAS,
  type TituloRecuperavel,
} from './recuperacao';

/** Data/hora fixa como "agora" — a janela é relativa, então os testes precisam
 *  de um ponto de referência estável para não dependerem do dia em que rodam. */
const AGORA = new Date('2026-08-10T15:00:00-03:00');

function diasAtras(dias: number): string {
  const d = new Date(AGORA);
  d.setDate(d.getDate() - dias);
  return d.toISOString();
}

describe('inicioJanelaRecuperacao', () => {
  it('começa no início do dia, N dias atrás', () => {
    const inicio = inicioJanelaRecuperacao(30, AGORA);
    expect(inicio.toISOString()).toBe('2026-07-11T03:00:00.000Z'); // 00:00 em Brasília
  });

  it('usa 30 dias por padrão', () => {
    expect(inicioJanelaRecuperacao(undefined, AGORA).getTime()).toBe(
      inicioJanelaRecuperacao(JANELA_RECUPERACAO_DIAS, AGORA).getTime(),
    );
  });
});

describe('somarRecuperado', () => {
  it('soma títulos pagos dentro da janela', () => {
    const titulos: TituloRecuperavel[] = [
      { valor: 1500, resolvido_em: diasAtras(1) },
      { valor: 500.5, resolvido_em: diasAtras(10) },
    ];
    expect(somarRecuperado(titulos, 30, AGORA)).toBe(2000.5);
  });

  it('ignora títulos pagos fora da janela', () => {
    const titulos: TituloRecuperavel[] = [
      { valor: 1000, resolvido_em: diasAtras(5) },
      { valor: 9999, resolvido_em: diasAtras(45) },
    ];
    expect(somarRecuperado(titulos, 30, AGORA)).toBe(1000);
  });

  it('ignora títulos sem resolvido_em (pagos antes desta funcionalidade existir)', () => {
    const titulos: TituloRecuperavel[] = [
      { valor: 1000, resolvido_em: diasAtras(2) },
      { valor: 7777, resolvido_em: null },
    ];
    expect(somarRecuperado(titulos, 30, AGORA)).toBe(1000);
  });

  it('ignora timestamp inválido em vez de virar NaN', () => {
    const titulos: TituloRecuperavel[] = [
      { valor: 100, resolvido_em: 'não é uma data' },
      { valor: 250, resolvido_em: diasAtras(1) },
    ];
    expect(somarRecuperado(titulos, 30, AGORA)).toBe(250);
  });

  it('devolve zero quando não há nada recuperado', () => {
    expect(somarRecuperado([], 30, AGORA)).toBe(0);
  });

  it('respeita uma janela customizada', () => {
    const titulos: TituloRecuperavel[] = [
      { valor: 300, resolvido_em: diasAtras(2) },
      { valor: 400, resolvido_em: diasAtras(20) },
    ];
    expect(somarRecuperado(titulos, 7, AGORA)).toBe(300);
    expect(somarRecuperado(titulos, 30, AGORA)).toBe(700);
  });

  it('aceita valor vindo do banco como string (numeric do Postgres)', () => {
    const titulos = [
      { valor: '1500.50' as unknown as number, resolvido_em: diasAtras(1) },
    ];
    expect(somarRecuperado(titulos, 30, AGORA)).toBe(1500.5);
  });

  it('compara instantes, não strings — formato do Postgres (+00:00) vs JS (Z)', () => {
    const dentro = new Date(AGORA);
    dentro.setDate(dentro.getDate() - 1);
    const comOffsetPostgres = dentro.toISOString().replace('Z', '+00:00');
    expect(somarRecuperado([{ valor: 42, resolvido_em: comOffsetPostgres }], 30, AGORA)).toBe(42);
  });
});

describe('recuperadoPorDia', () => {
  it('traz todos os dias da janela, do mais antigo a hoje, com zero onde não houve pagamento', () => {
    const serie = recuperadoPorDia([], 30, AGORA);
    expect(serie).toHaveLength(31);
    expect(serie[0]).toEqual({ dia: '2026-07-11', valor: 0 });
    expect(serie[30]).toEqual({ dia: '2026-08-10', valor: 0 });
  });

  it('a soma dos dias é igual ao total do indicador', () => {
    const titulos: TituloRecuperavel[] = [
      { valor: 0.1, resolvido_em: diasAtras(1) },
      { valor: 0.2, resolvido_em: diasAtras(1) },
      { valor: 1500.5, resolvido_em: diasAtras(30) },
      { valor: 999, resolvido_em: diasAtras(31) },
      { valor: 777, resolvido_em: null },
      { valor: 40, resolvido_em: diasAtras(-1) },
    ];
    const serie = recuperadoPorDia(titulos, 30, AGORA);
    const soma = serie.reduce((s, d) => s + d.valor, 0);
    expect(soma).toBeCloseTo(somarRecuperado(titulos, 30, AGORA), 2);
    expect(serie[29].valor).toBe(0.3);
    expect(serie).toHaveLength(31);
  });

  it('o dia é o da empresa: pago às 22h de Brasília não cai no dia seguinte', () => {
    const serie = recuperadoPorDia([{ valor: 10, resolvido_em: '2026-08-06T01:00:00+00:00' }], 30, AGORA);
    expect(serie.find((d) => d.valor > 0)?.dia).toBe('2026-08-05');
  });
});
