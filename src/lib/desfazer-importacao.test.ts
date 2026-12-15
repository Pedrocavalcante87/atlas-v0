import { describe, it, expect } from 'vitest';
import {
  planoDoDesfazer,
  podeDesfazer,
  motivoNaoDesfaz,
  lerRelatorioDoDesfazer,
  faltaMigrationDoDesfazer,
} from './desfazer-importacao';
import { motivoLoteIndisponivel } from './lote-importacao';

describe('planoDoDesfazer', () => {
  const titulos = [
    { id: 'a', status: 'aberto', valor: 100 },
    { id: 'b', status: 'pago', valor: 200 },
    { id: 'c', status: 'aberto', valor: '300.50' },
    { id: 'd', status: 'promessa', valor: 400 },
    { id: 'e', status: 'sem_resposta', valor: 50 },
    { id: 'f', status: 'aberto', valor: 10 },
  ];

  it('remove só aberto sem histórico; pago e em cobrança ficam', () => {
    expect(planoDoDesfazer(titulos, new Set(['f']))).toEqual({
      remover: { quantidade: 2, valor: 400.5 },
      pagos: { quantidade: 1, valor: 200 },
      emCobranca: { quantidade: 3, valor: 460 },
    });
  });

  it('título aberto com mensagem enviada é preservado', () => {
    const p = planoDoDesfazer([{ id: 'a', status: 'aberto', valor: 100 }], new Set(['a']));
    expect(p.remover.quantidade).toBe(0);
    expect(p.emCobranca).toEqual({ quantidade: 1, valor: 100 });
  });

  it('lote vazio não remove nada', () => {
    expect(planoDoDesfazer([], new Set()).remover).toEqual({ quantidade: 0, valor: 0 });
  });
});

describe('podeDesfazer e motivoNaoDesfaz', () => {
  it('só confirmada e interrompida podem ser desfeitas', () => {
    expect(podeDesfazer('confirmada')).toBe(true);
    expect(podeDesfazer('interrompida')).toBe(true);
    expect(podeDesfazer('previa')).toBe(false);
    expect(podeDesfazer('confirmando')).toBe(false);
    expect(podeDesfazer('desfeita')).toBe(false);
  });
  it('desfazer duas vezes diz que nada foi removido de novo', () => {
    expect(motivoNaoDesfaz('desfeita')).toEqual({ http: 409, mensagem: expect.stringContaining('Nada foi removido') });
  });
  it('lote inexistente é 404', () => {
    expect(motivoNaoDesfaz(null).http).toBe(404);
  });
  it('confirmar um lote desfeito explica o motivo', () => {
    expect(motivoLoteIndisponivel('desfeita').mensagem).toContain('desfeita');
  });
});

describe('lerRelatorioDoDesfazer', () => {
  const ok = {
    resultado: 'desfeita',
    removidos: 3,
    valor_removido: 800,
    preservados_pagos: 1,
    valor_preservado_pago: 200,
    preservados_em_cobranca: 1,
    valor_preservado_em_cobranca: '600.00',
    clientes_removidos: 0,
  };

  it('lê o relatório da função (o formato medido no Postgres)', () => {
    expect(lerRelatorioDoDesfazer(ok)).toEqual({
      tipo: 'desfeita',
      relatorio: {
        removidos: { quantidade: 3, valor: 800 },
        pagos: { quantidade: 1, valor: 200 },
        emCobranca: { quantidade: 1, valor: 600 },
        clientesRemovidos: 0,
      },
    });
  });
  it('campo de valor ausente não vira zero', () => {
    const semValor: Record<string, unknown> = { ...ok };
    delete semValor.valor_removido;
    expect(lerRelatorioDoDesfazer(semValor)).toEqual({ tipo: 'invalido' });
  });
  it('valor que não é número não vira NaN na tela', () => {
    expect(lerRelatorioDoDesfazer({ ...ok, valor_removido: 'abc' })).toEqual({ tipo: 'invalido' });
  });
  it('recusas da função viram o status para a mensagem', () => {
    expect(lerRelatorioDoDesfazer({ resultado: 'status_invalido', status: 'desfeita' })).toEqual({
      tipo: 'recusada',
      status: 'desfeita',
    });
    expect(lerRelatorioDoDesfazer({ resultado: 'nao_encontrada' })).toEqual({ tipo: 'recusada', status: null });
  });
  it('qualquer outra coisa é inválida', () => {
    expect(lerRelatorioDoDesfazer(null)).toEqual({ tipo: 'invalido' });
    expect(lerRelatorioDoDesfazer({ resultado: 'outro' })).toEqual({ tipo: 'invalido' });
  });
});

describe('faltaMigrationDoDesfazer', () => {
  it('reconhece função ausente e o CHECK antigo', () => {
    expect(faltaMigrationDoDesfazer('PGRST202')).toBe(true);
    expect(faltaMigrationDoDesfazer('42883')).toBe(true);
    expect(faltaMigrationDoDesfazer('23514')).toBe(true);
    expect(faltaMigrationDoDesfazer('23505')).toBe(false);
    expect(faltaMigrationDoDesfazer('')).toBe(false);
  });
});
