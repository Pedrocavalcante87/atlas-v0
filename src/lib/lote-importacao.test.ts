import { describe, it, expect } from 'vitest';
import {
  idDoLote,
  linhasAutorizadas,
  limiteDaPrevia,
  motivoLoteIndisponivel,
  paraLinhaRecebida,
  faltaMigrationDoLote,
  PRAZO_DA_PREVIA_HORAS,
  STATUS_CONFIRMAVEIS,
} from './lote-importacao';
import { validarLinhaRecebida } from './csv-import';

describe('idDoLote', () => {
  it('aceita um uuid', () => {
    expect(idDoLote({ importacaoId: '3f2b6c1e-8a4d-4e2f-9b1a-0c5d7e9f1a2b' })).toBe(
      '3f2b6c1e-8a4d-4e2f-9b1a-0c5d7e9f1a2b',
    );
  });

  it('recusa o corpo antigo, com as linhas, e qualquer coisa que não seja uuid', () => {
    expect(idDoLote({ linhas: [{ linha: 2 }] })).toBeNull();
    expect(idDoLote({ importacaoId: '1' })).toBeNull();
    expect(idDoLote({ importacaoId: "x' or 1=1" })).toBeNull();
    expect(idDoLote(null)).toBeNull();
    expect(idDoLote('3f2b6c1e-8a4d-4e2f-9b1a-0c5d7e9f1a2b')).toBeNull();
  });
});

describe('linhasAutorizadas', () => {
  it('ausente é nenhuma, e a lista vira conjunto', () => {
    expect(linhasAutorizadas({ importacaoId: 'x' })).toEqual(new Set());
    expect(linhasAutorizadas({ linhasAutorizadas: [2, 7, 2] })).toEqual(new Set([2, 7]));
  });

  it('formato errado é recusado, nunca lido como "nenhuma"', () => {
    for (const ruim of [null, 'todas', [2.5], ['2'], [0], { 2: true }]) {
      expect(linhasAutorizadas({ linhasAutorizadas: ruim })).toBeNull();
    }
  });
});

describe('limiteDaPrevia', () => {
  it('é o prazo antes de agora', () => {
    const agora = new Date('2026-12-08T12:00:00Z');
    expect(limiteDaPrevia(agora)).toBe('2026-12-07T12:00:00.000Z');
    expect(PRAZO_DA_PREVIA_HORAS).toBe(24);
  });
});

describe('motivoLoteIndisponivel', () => {
  it('lote que não existe mais é 404 e manda analisar de novo', () => {
    const m = motivoLoteIndisponivel(null);
    expect(m.http).toBe(404);
    expect(m.mensagem).toContain('Analise o arquivo de novo');
  });

  it('confirmar duas vezes diz que a primeira já valeu', () => {
    const m = motivoLoteIndisponivel('confirmada');
    expect(m.http).toBe(409);
    expect(m.mensagem).toContain('já foi confirmada');
  });

  it('confirmação em andamento é 409', () => {
    expect(motivoLoteIndisponivel('confirmando').http).toBe(409);
  });

  it('só prévia e interrompida podem ser confirmadas', () => {
    expect(STATUS_CONFIRMAVEIS).toEqual(['previa', 'interrompida']);
  });
});

describe('paraLinhaRecebida', () => {
  it('a linha encenada passa pela mesma validação da prévia', () => {
    const r = validarLinhaRecebida(
      paraLinhaRecebida({
        id: 'x',
        linha: 7,
        nome: 'Ana',
        telefone: '5511999990001',
        valor: '1500.5',
        data_vencimento: '2026-12-10',
      }),
    );
    expect(r).toEqual({
      ok: true,
      linha: { linha: 7, nome: 'Ana', telefone: '5511999990001', valor: 1500.5, dataVencimento: '2026-12-10' },
    });
  });

  it('valor que não é número continua sendo recusado, não vira zero', () => {
    const r = validarLinhaRecebida(
      paraLinhaRecebida({
        id: 'x',
        linha: 7,
        nome: 'Ana',
        telefone: '5511999990001',
        valor: 'abc',
        data_vencimento: '2026-12-10',
      }),
    );
    expect(r.ok).toBe(false);
  });
});

describe('faltaMigrationDoLote', () => {
  it('reconhece tabela e coluna ausentes', () => {
    expect(faltaMigrationDoLote('PGRST205')).toBe(true);
    expect(faltaMigrationDoLote('42P01')).toBe(true);
    expect(faltaMigrationDoLote('42703')).toBe(true);
  });

  it('não confunde com falha de rede nem com conflito', () => {
    expect(faltaMigrationDoLote('')).toBe(false);
    expect(faltaMigrationDoLote('23505')).toBe(false);
  });
});
