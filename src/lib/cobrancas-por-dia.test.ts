import { it, expect } from 'vitest';
import { cobrancasPorDia } from './cobrancas-por-dia';

const e = (data_envio: string, telefone_destino: string | null) => ({ data_envio, telefone_destino });

it('conta clientes por dia da empresa, um por número, e ignora linha sem envio', () => {
  const dias = cobrancasPorDia(
    [
      e('2027-01-20T12:00:00', '551'),
      e('2027-01-20T12:00:01', '551'), // segundo título da mesma mensagem
      e('2027-01-20T18:00:00', '552'),
      e('2027-01-20T18:00:00', null), // "pago" marcado sem mensagem
      e('2027-01-20T01:00:00', '553'), // 22h do dia 19 em Brasília
      e('2026-12-01T12:00:00', '554'), // fora da janela
    ],
    '2027-01-20',
    3,
  );
  expect(dias).toEqual([
    { dia: '2027-01-18', clientes: 0 },
    { dia: '2027-01-19', clientes: 1 },
    { dia: '2027-01-20', clientes: 2 },
  ]);
});
