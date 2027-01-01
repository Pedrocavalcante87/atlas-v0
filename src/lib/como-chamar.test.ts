import { describe, expect, it } from 'vitest';
import { comoChamar } from './como-chamar';
import { gerarMensagem, gerarMensagemConsolidada } from './templates';

describe('comoChamar', () => {
  it.each([
    ['Ana Lima', 'Ana'],
    ['  João   da Silva ', 'João'],
    ['MARCELA COSTA', 'MARCELA'],
    ['Mercedes Alves', 'Mercedes'],
    ['Salomão Ferraz', 'Salomão'],
    ['Lojane Mendes', 'Lojane'],
    ['Ana', 'Ana'],
  ])('pessoa pelo primeiro nome: %s', (nome, esperado) => {
    expect(comoChamar(nome)).toBe(esperado);
  });

  it.each([
    'Marcenaria Bom Teste',
    'Construtora Campo Amostra Norte Ltda',
    'FERREIRA & ASSOCIADOS ME',
    'Silva e Souza S/A',
    'Silva e Souza S.A.',
    'Padaria do João',
    'Auto Peças Ferreira',
    'João Silva Transportes',
    'JOAO DA SILVA 12345678000',
    'A Barateira',
    'Casa Nova',
    'Condomínio Vale Encantado',
  ])('empresa pelo nome inteiro: %s', (nome) => {
    expect(comoChamar(nome)).toBe(nome);
  });

  it('primeira palavra que não é um nome leva o nome inteiro', () => {
    for (const n of ['Sr. João Lima', 'Dra Paula Reis', 'SILVA, ANA', 'J. Pereira']) expect(comoChamar(n)).toBe(n);
  });
});

describe('a mensagem usa o nome de chamar', () => {
  const t = { valor: 100, data_vencimento: '2026-01-10', categoria: 'atraso_longo' as const };

  it('com um título e com vários', () => {
    expect(gerarMensagemConsolidada('Marcenaria Bom Teste', [t])).toMatch(/^Oi Marcenaria Bom Teste, o pagamento/);
    expect(gerarMensagemConsolidada('Marcenaria Bom Teste', [t, t])).toMatch(/^Oi Marcenaria Bom Teste, você tem 2/);
    expect(gerarMensagemConsolidada('Ana Lima', [t, t])).toMatch(/^Oi Ana, você/);
  });

  it('cifrão no nome da empresa não desmonta o texto', () => {
    const nome = "Loja $& Cia $'";
    expect(gerarMensagem(nome, 100, '2026-01-10', 'atraso_leve', 3)).toContain(`Oi ${nome}, tudo bem?`);
  });
});
