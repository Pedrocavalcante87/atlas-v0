import { describe, it, expect } from 'vitest';
import { fotografarEnvio, linkWhatsApp, telefoneDoLink, faltaMigrationDaTrilha } from './fotografia';
import { REGRA_VERSAO } from './prioridade';

const base = {
  titulo: { valor: 1500, data_vencimento: '2026-12-01' },
  cliente: { nome: 'Ana Souza', telefone: '5511999998888' },
};

describe('fotografarEnvio', () => {
  it('guarda destino, valores, cálculo e versão da regra', () => {
    const f = fotografarEnvio({ ...base, linkAberto: linkWhatsApp('5511999998888', 'Oi Ana'), diasAtraso: 14 });
    expect(f).toEqual({
      telefone_destino: '5511999998888',
      nome_destino: 'Ana Souza',
      link_aberto: 'https://wa.me/5511999998888?text=Oi%20Ana',
      valor: 1500,
      data_vencimento: '2026-12-01',
      categoria: 'atraso_longo',
      dias_atraso: 14,
      regra_versao: REGRA_VERSAO,
    });
  });

  it('usa a mesma categoria da fila, inclusive para reentrada com vencimento distante', () => {
    expect(fotografarEnvio({ ...base, linkAberto: null, diasAtraso: 3 }).categoria).toBe('atraso_leve');
    expect(fotografarEnvio({ ...base, linkAberto: null, diasAtraso: -2 }).categoria).toBe('preventivo');
    expect(fotografarEnvio({ ...base, linkAberto: null, diasAtraso: -20 }).categoria).toBe('preventivo');
  });

  it('link vazio vira nulo; link gigante é cortado', () => {
    expect(fotografarEnvio({ ...base, linkAberto: '  ', diasAtraso: 1 }).link_aberto).toBeNull();
    expect(fotografarEnvio({ ...base, linkAberto: 'x'.repeat(5000), diasAtraso: 1 }).link_aberto).toHaveLength(4000);
  });
});

describe('telefoneDoLink', () => {
  it('lê o número de um link wa.me e recusa o resto', () => {
    expect(telefoneDoLink('https://wa.me/5511999998888?text=oi')).toBe('5511999998888');
    expect(telefoneDoLink('https://wa.me/5511999998888')).toBe('5511999998888');
    expect(telefoneDoLink('https://exemplo.com/5511999998888')).toBeNull();
    expect(telefoneDoLink('https://wa.me/55119999x')).toBeNull();
  });
});

describe('faltaMigrationDaTrilha', () => {
  it('reconhece coluna inexistente pelo código, não pela mensagem', () => {
    expect(faltaMigrationDaTrilha('PGRST204')).toBe(true);
    expect(faltaMigrationDaTrilha('42703')).toBe(true);
    expect(faltaMigrationDaTrilha('23505')).toBe(false);
    expect(faltaMigrationDaTrilha('')).toBe(false);
  });
});
