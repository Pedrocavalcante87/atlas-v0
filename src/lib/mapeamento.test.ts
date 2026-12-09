import { describe, it, expect } from 'vitest';
import {
  assinaturaDoCabecalho,
  validarMapeamento,
  mapeamentoCompleto,
  amostrasPorColuna,
  fusoesPorTelefone,
} from './mapeamento';

const HEADERS = ['RAZAO', 'FONE', 'VL_DOC', 'DT_VENC', 'OBS'];
const OK = { nome: 'RAZAO', telefone: 'FONE', valor: 'VL_DOC', data_vencimento: 'DT_VENC' };

describe('assinaturaDoCabecalho', () => {
  it('não depende da ordem nem de caixa/acentos das colunas', () => {
    expect(assinaturaDoCabecalho(['Nome', 'Telefone', 'Valor'])).toBe(
      assinaturaDoCabecalho(['VALOR', 'telefone', 'NOME']),
    );
  });
  it('muda quando o arquivo ganha ou perde uma coluna', () => {
    expect(assinaturaDoCabecalho(HEADERS)).not.toBe(assinaturaDoCabecalho(HEADERS.slice(0, 4)));
  });
});

describe('validarMapeamento', () => {
  it('aceita um mapeamento completo com colunas existentes', () => {
    expect(validarMapeamento(OK, HEADERS)).toEqual({ ok: true, mapeamento: OK });
  });
  it('recusa entrada que não é objeto', () => {
    expect(validarMapeamento(null, HEADERS).ok).toBe(false);
    expect(validarMapeamento('RAZAO', HEADERS).ok).toBe(false);
  });
  it('recusa campo faltando', () => {
    const r = validarMapeamento({ ...OK, valor: '' }, HEADERS);
    expect(r).toEqual({ ok: false, motivo: expect.stringContaining('valor') });
  });
  it('recusa coluna que não existe no arquivo', () => {
    const r = validarMapeamento({ ...OK, telefone: 'CELULAR' }, HEADERS);
    expect(r).toEqual({ ok: false, motivo: expect.stringContaining('CELULAR') });
  });
  it('recusa a mesma coluna para dois campos — telefone não pode virar dinheiro', () => {
    const r = validarMapeamento({ ...OK, valor: 'FONE' }, HEADERS);
    expect(r.ok).toBe(false);
  });
  it('ignora chaves a mais e devolve só os quatro campos', () => {
    const r = validarMapeamento({ ...OK, extra: 'OBS' }, HEADERS);
    expect(r).toEqual({ ok: true, mapeamento: OK });
  });
});

describe('mapeamentoCompleto', () => {
  it('devolve o mapeamento quando os quatro campos existem', () => {
    expect(mapeamentoCompleto(OK)).toEqual(OK);
  });
  it('devolve null com qualquer campo nulo', () => {
    expect(mapeamentoCompleto({ ...OK, data_vencimento: null })).toBeNull();
  });
});

describe('amostrasPorColuna', () => {
  it('pega até n valores distintos e não vazios por coluna', () => {
    const rows = [
      { A: '1', B: '' },
      { A: '1', B: 'x' },
      { A: '2', B: 'y' },
      { A: '3', B: 'z' },
      { A: '4', B: 'w' },
    ];
    expect(amostrasPorColuna(rows, ['A', 'B'])).toEqual({ A: ['1', '2', '3'], B: ['x', 'y', 'z'] });
  });
  it('corta valores longos e não repete o mesmo valor cortado', () => {
    const longo = 'a'.repeat(50);
    const r = amostrasPorColuna([{ A: longo }, { A: longo + 'b' }], ['A']);
    expect(r.A).toEqual([`${'a'.repeat(40)}…`]);
  });
  it('coluna vazia vira lista vazia', () => {
    expect(amostrasPorColuna([{ A: ' ' }], ['A'])).toEqual({ A: [] });
  });
});

describe('fusoesPorTelefone', () => {
  it('aponta o mesmo telefone com nomes diferentes no arquivo', () => {
    const r = fusoesPorTelefone([
      { telefone: '5511999990000', nome: 'Ana Silva' },
      { telefone: '5511999990000', nome: 'João Silva' },
      { telefone: '5511888880000', nome: 'Carla' },
    ]);
    expect(r).toEqual([{ telefone: '5511999990000', nomes: ['Ana Silva', 'João Silva'] }]);
  });
  it('não aponta o mesmo nome escrito com outra caixa ou espaços', () => {
    const r = fusoesPorTelefone([
      { telefone: '5511999990000', nome: 'ANA SILVA' },
      { telefone: '5511999990000', nome: ' Ana  Silva' },
    ]);
    expect(r).toEqual([]);
  });
  it('aponta nome do arquivo diferente do já cadastrado', () => {
    const r = fusoesPorTelefone(
      [{ telefone: '5511999990000', nome: 'João' }],
      new Map([['5511999990000', 'Ana']]),
    );
    expect(r).toEqual([{ telefone: '5511999990000', nomes: ['João'], cadastrado: 'Ana' }]);
  });
  it('não aponta quando o cadastro tem o mesmo nome', () => {
    const r = fusoesPorTelefone(
      [{ telefone: '5511999990000', nome: 'ana' }],
      new Map([['5511999990000', 'Ana']]),
    );
    expect(r).toEqual([]);
  });
});
