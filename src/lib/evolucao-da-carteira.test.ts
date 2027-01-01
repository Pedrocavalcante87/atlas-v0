import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { evolucaoDaCarteira, inicioProvavel, type TituloDaEvolucao } from './evolucao-da-carteira';
import { priorizarTitulos } from './prioridade';
import { resumirDia } from './resumo-do-dia';
import type { Cliente, Titulo } from '@/types';

const HOJE = '2027-01-20';
const nada = { ultimoPagoApagado: null, ultimaImportacaoDesfeita: null };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${HOJE}T15:00:00Z`));
});
afterEach(() => vi.useRealTimers());

const t = (valor: number, criado: string, vence: string, pagoEm: string | null = null): TituloDaEvolucao => ({
  valor,
  criado_em: `${criado}T15:00:00.123`, // como o PostgREST devolve: sem fuso
  data_vencimento: vence,
  resolvido_em: pagoEm && `${pagoEm}T15:00:00+00:00`,
  status: pagoEm ? 'pago' : 'aberto',
});

describe('inicioProvavel', () => {
  const titulos = [t(1, '2027-01-05', HOJE), t(1, '2027-01-10', HOJE)];

  it('sem apagamento, é o dia do título mais antigo', () => {
    expect(inicioProvavel(titulos, nada, HOJE)).toBe('2027-01-05');
    expect(inicioProvavel([], nada, HOJE)).toBeNull();
  });

  it('título pago e apagado, ou importação desfeita, empurra o início', () => {
    expect(inicioProvavel(titulos, { ...nada, ultimoPagoApagado: '2027-01-12T10:00:00+00:00' }, HOJE)).toBe('2027-01-12');
    expect(inicioProvavel(titulos, { ...nada, ultimaImportacaoDesfeita: '2027-01-15T10:00:00+00:00' }, HOJE)).toBe('2027-01-15');
    // Apagamento anterior ao título mais antigo não muda nada.
    expect(inicioProvavel(titulos, { ...nada, ultimoPagoApagado: '2026-12-20T10:00:00+00:00' }, HOJE)).toBe('2027-01-05');
  });

  it('nunca antes da trilha imutável, nem mais de 90 dias', () => {
    expect(inicioProvavel([t(1, '2026-08-01', HOJE)], nada, HOJE)).toBe('2026-12-16');
    expect(inicioProvavel([t(1, '2026-08-01', HOJE)], nada, '2027-12-31')).toBe('2027-10-03');
  });

  it('o dia é o da empresa: 01h UTC ainda é a véspera em Brasília', () => {
    expect(inicioProvavel([{ ...titulos[0], criado_em: '2027-01-06T01:00:00' }], nada, HOJE)).toBe('2027-01-05');
  });
});

describe('evolucaoDaCarteira', () => {
  it('entra ao ser criado, vence no dia seguinte ao vencimento e sai ao ser pago', () => {
    const dias = evolucaoDaCarteira(
      [t(100, '2027-01-15', '2027-01-16', '2027-01-19'), t(0.1, '2027-01-17', '2027-02-10'), t(0.2, '2027-01-17', '2027-01-01')],
      nada,
      HOJE,
    );
    expect(dias).toEqual([
      { dia: '2027-01-15', emAberto: 100, vencido: 0 },
      { dia: '2027-01-16', emAberto: 100, vencido: 0 },
      { dia: '2027-01-17', emAberto: 100.3, vencido: 100.2 },
      { dia: '2027-01-18', emAberto: 100.3, vencido: 100.2 },
      { dia: '2027-01-19', emAberto: 0.3, vencido: 0.2 },
      { dia: '2027-01-20', emAberto: 0.3, vencido: 0.2 },
    ]);
  });

  it('o último dia é o mesmo "em aberto" e "vencido" dos indicadores', () => {
    const titulos = Array.from({ length: 40 }, (_, i) => ({
      ...t(10.1 * (i + 1), '2026-10-01', `2027-01-${String((i % 28) + 1).padStart(2, '0')}`, i % 5 === 0 ? '2027-01-10' : null),
      id: String(i),
      cliente_id: `c${i % 7}`,
      data_promessa: null,
      silenciado_ate: null,
      clientes: { id: `c${i % 7}`, nome: 'X', telefone: '5511999999999' } as Cliente,
    }));
    const naoPagos = titulos.filter((x) => x.status !== 'pago');
    const resumo = resumirDia(priorizarTitulos(naoPagos as unknown as (Titulo & { clientes: Cliente })[]), naoPagos);
    expect(evolucaoDaCarteira(titulos, nada, HOJE).at(-1)).toEqual({
      dia: HOJE,
      emAberto: resumo.emAberto.valor,
      vencido: resumo.vencidos.valor,
    });
  });

  it('histórico curto demais não vira gráfico', () => {
    expect(evolucaoDaCarteira([t(1, '2027-01-19', HOJE)], nada, HOJE)).toEqual([]);
    expect(evolucaoDaCarteira([t(1, '2027-01-18', HOJE)], nada, HOJE)).toHaveLength(3);
    expect(evolucaoDaCarteira([], nada, HOJE)).toEqual([]);
  });

  it('pago sem data de pagamento não conta', () => {
    const dias = evolucaoDaCarteira(
      [{ ...t(50, '2026-09-01', '2026-09-10'), status: 'pago' }, t(7, '2027-01-10', '2027-03-01')],
      nada,
      HOJE,
    );
    expect(dias.at(-1)).toMatchObject({ emAberto: 7 });
  });
});
