import { describe, expect, it } from 'vitest';
import { acharColunasDeSituacao, ehColunaDeSaldo, situacaoDaLinha } from './situacao';

function situacao(celulas: Record<string, string>, coluna = 'Valor', lido = 100) {
  const s = situacaoDaLinha(celulas, acharColunasDeSituacao(Object.keys(celulas)), { coluna, lido, convencao: 'br' });
  return s.tipo;
}

describe('situacaoDaLinha', () => {
  it.each(['Pago', 'PAGA', 'Quitado', 'Liquidado', 'Baixado', 'Recebido', 'Cancelado', 'Estornado', 'Devolução', 'pago pix', 'PG'])(
    'situação "%s" fica fora',
    (t) => expect(situacao({ Situação: t })).toBe('fora'),
  );
  it.each(['Em aberto', 'Aberto', 'A vencer', 'Vencido', 'Atrasado', 'Não pago', 'Não recebido', 'Pendente', ''])(
    'situação "%s" é cobrança',
    (t) => expect(situacao({ Status: t })).toBe('aberto'),
  );
  it.each(['Ativo', 'pago metade', 'falta 200', 'renegociado'])('situação "%s" vira pergunta', (t) =>
    expect(situacao({ Status: t })).toBe('pergunta'),
  );

  it('sim/não só vale em coluna de sim/não', () => {
    expect(situacao({ 'Pagou?': 'sim' })).toBe('fora');
    expect(situacao({ 'Pagou?': 'ok' })).toBe('fora');
    expect(situacao({ 'Pagou?': 'não' })).toBe('aberto');
    expect(situacao({ 'Pagou?': '05/11/2026' })).toBe('fora');
    expect(situacao({ Status: 'ok' })).toBe('pergunta');
  });

  it('pagamento parcial: o saldo é cobrança, o valor cheio é pergunta', () => {
    expect(situacao({ Situação: 'Pago parcial' }, 'Saldo')).toBe('aberto');
    expect(situacao({ Situação: 'Pago parcial' }, 'Valor')).toBe('pergunta');
    expect(situacao({ 'Valor Pago': '30,00' }, 'Valor')).toBe('pergunta');
    expect(situacao({ 'Valor Pago': '30,00' }, 'Saldo')).toBe('aberto');
    expect(situacao({ 'Valor Pago': '100,00' }, 'Valor')).toBe('fora');
    expect(situacao({ 'Valor Pago': '0,00' }, 'Valor')).toBe('aberto');
  });

  it('coluna "Pago" com dinheiro é valor pago, não sim/não', () => {
    expect(situacao({ Pago: '0,00' })).toBe('aberto');
    expect(situacao({ Pago: '40,00' })).toBe('pergunta');
  });

  it('data de pagamento decide só quando nada mais fala, e nunca contra um saldo', () => {
    expect(situacao({ 'Data Pagamento': '05/11/2026' })).toBe('fora');
    expect(situacao({ 'Data Pagamento': '00/00/0000' })).toBe('aberto');
    expect(situacao({ 'Data Pagamento': '05/11/2026' }, 'Saldo', 40)).toBe('aberto');
    expect(situacao({ Situação: 'Vencido', 'Data Pagamento': '05/11/2026' }, 'Saldo', 40)).toBe('aberto');
  });

  it('pago em uma coluna vence aberto em outra', () => {
    expect(situacao({ Status: 'Em aberto', 'Pagou?': 'sim' })).toBe('fora');
  });
});

it('ehColunaDeSaldo', () => {
  expect(['Saldo', 'Vl. Aberto', 'A Receber', 'Saldo Devedor'].every(ehColunaDeSaldo)).toBe(true);
  expect(['Valor', 'Vl. Original', 'Total'].some(ehColunaDeSaldo)).toBe(false);
});
