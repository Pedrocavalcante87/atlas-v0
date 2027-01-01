import { describe, expect, it, vi } from 'vitest';
import { abrirCsv } from './arquivo-csv';
import {
  normalizarNota,
  planejarImportacao,
  removerJaExistentes,
  type LinhaImportacao,
  type TituloExistente,
} from './csv-import';
import { CONFLITO_UNICIDADE, planejarComNotas } from './importacao';
import { interpretar } from './leitura-planilha';
import { faltaMigrationDaNota } from './lote-importacao';
import { validarMapeamento } from './mapeamento';
import type { Resultado } from './supabase-io';

// O número da nota separa duas cobranças de mesmo cliente, valor e vencimento.
// Os erros possíveis são dois e custam dinheiro dos dois lados: juntar notas
// diferentes (uma deixa de ser cobrada) ou separar a mesma (cobra duas vezes).

const linha = (n: number, numeroNota?: string): LinhaImportacao => ({
  linha: n,
  nome: 'Ana',
  telefone: '5511987654321',
  valor: 100,
  dataVencimento: '2026-03-10',
  ...(numeroNota ? { numeroNota } : {}),
});
const existente = (
  id: string,
  numero_nota: string | null = null,
  status: TituloExistente['status'] = 'aberto',
): TituloExistente => ({ id, cliente_id: 'ana', valor: 100, data_vencimento: '2026-03-10', status, numero_nota });

const planejar = (linhas: LinhaImportacao[], existentes: TituloExistente[] = [], autorizadas: number[] = []) => {
  const p = planejarImportacao(linhas, new Map([['5511987654321', 'ana']]), existentes, new Set(autorizadas));
  return {
    entram: p.aInserir.map((t) => t.linha),
    duplicatas: p.duplicatas,
    pagas: p.jaPagas.map((l) => l.linha),
    completa: p.aCompletar.map((c) => `${c.id}=${c.numero_nota}`),
    avisa: p.comOutraNota.map((l) => l.linha),
  };
};

describe('normalizarNota', () => {
  it.each([
    ['21001', '21001'],
    ['  021001 ', '21001'],
    ['21.001', '21001'],
    ['000.021.001', '21001'],
    ['21001.0', '21001'],
    ['21001,0', '21001'],
    ['NF 21001', '21001'],
    ['NF-e 21001', '21001'],
    ['NFe: 21001', '21001'],
    ['Nota Fiscal nº 21001', '21001'],
    ['Nº 21001', '21001'],
    ['21001 / 2', '21001/2'],
    ['21001/02', '21001/2'],
    ['21001-A', '21001-A'],
    ['serie b', null],
    ['', null],
    ['-', null],
    ['s/n', null],
    ['0', null],
    ['2,1E+10', null],
    ['9'.repeat(61), null],
    [21001, null],
  ])('%s → %s', (raw, esperado) => {
    expect(normalizarNota(raw)).toBe(esperado);
    if (esperado) expect(normalizarNota(esperado)).toBe(esperado);
  });
  it('não junta parcelas nem séries diferentes', () => {
    expect(new Set(['21001/1', '21001/10', '21001', '21001-1', 'A21001'].map(normalizarNota)).size).toBe(5);
  });
});

describe('planejarImportacao com número da nota', () => {
  it('duas notas iguais em tudo menos no número são duas cobranças', () => {
    expect(planejar([linha(2, '1'), linha(3, '2')])).toMatchObject({ entram: [2, 3], duplicatas: 0 });
  });
  it('a mesma nota repetida no arquivo é uma só', () => {
    expect(planejar([linha(2, '1'), linha(3, '1')])).toMatchObject({ entram: [2], duplicatas: 1 });
  });
  it('reimportar as mesmas notas não grava nada, em qualquer status não pago', () => {
    const banco = [existente('a', '1', 'promessa'), existente('b', '2', 'sem_resposta')];
    expect(planejar([linha(2, '1'), linha(3, '2')], banco)).toEqual({
      entram: [], duplicatas: 2, pagas: [], completa: [], avisa: [],
    });
  });
  it('título antigo sem nota recebe o número e a segunda nota entra', () => {
    expect(planejar([linha(2, '1'), linha(3, '2')], [existente('a', null, 'promessa')])).toEqual({
      entram: [3], duplicatas: 1, pagas: [], completa: ['a=1'], avisa: [],
    });
  });
  it('a nota já gravada não gasta o título antigo sem nota', () => {
    expect(planejar([linha(2, '1')], [existente('a'), existente('b', '1')])).toMatchObject({
      entram: [], duplicatas: 1, completa: [],
    });
  });
  it('arquivo sem a coluna, depois de gravado com nota, é duplicata', () => {
    expect(planejar([linha(2), linha(3)], [existente('a', '1'), existente('b', '2')])).toMatchObject({
      entram: [], duplicatas: 2,
    });
  });
  it('linha sem nota ao lado de uma com nota não vira segunda cobrança, em qualquer ordem', () => {
    expect(planejar([linha(2), linha(3, '1')])).toMatchObject({ entram: [3], duplicatas: 1 });
    expect(planejar([linha(2, '1'), linha(3)])).toMatchObject({ entram: [2], duplicatas: 1 });
  });
  it('pago sem nota: não há como saber qual foi paga, então pergunta por todas', () => {
    const pago = [existente('a', null, 'pago')];
    expect(planejar([linha(2, '1'), linha(3, '2')], pago)).toMatchObject({ entram: [], pagas: [2, 3], completa: [] });
    expect(planejar([linha(2, '1'), linha(3, '2')], pago, [3])).toMatchObject({ entram: [3], pagas: [2] });
  });
  it('pago com nota: só a mesma nota pergunta', () => {
    const pago = [existente('a', '1', 'pago')];
    expect(planejar([linha(2, '1'), linha(3, '2')], pago)).toMatchObject({ entram: [3], pagas: [2], avisa: [] });
    expect(planejar([linha(2)], pago)).toMatchObject({ entram: [], pagas: [2] });
  });
  it('avisa quando o título gravado tem uma nota que não está no arquivo', () => {
    expect(planejar([linha(2, '900')], [existente('a', '1')])).toMatchObject({ entram: [2], avisa: [2] });
  });
  it('o conflito do banco só descarta a mesma nota', () => {
    const pendente = { linha: 2, cliente_id: 'ana', valor: 100, data_vencimento: '2026-03-10', numero_nota: '2' };
    expect(removerJaExistentes([pendente], [existente('a', '1')])).toHaveLength(1);
    expect(removerJaExistentes([pendente], [existente('a', '2')])).toHaveLength(0);
    expect(removerJaExistentes([{ ...pendente, numero_nota: undefined }], [existente('a', '1')])).toHaveLength(0);
  });
});

describe('planejarComNotas', () => {
  const ok = (data: number): Resultado<number> => ({ ok: true, data, count: null });
  const falha = (codigo: string): Resultado<number> => ({
    ok: false, indisponivel: false, mensagem: '', detalhe: '', codigo,
  });
  const comBanco = (banco: TituloExistente[], linhas: LinhaImportacao[]) => ({
    lerExistentes: async () => banco.map((t) => ({ ...t })),
    planejar: (e: TituloExistente[]) => planejarImportacao(linhas, new Map([['5511987654321', 'ana']]), e),
  });

  it('anota e replaneja com o banco de depois', async () => {
    const banco = [existente('a')];
    const r = await planejarComNotas({
      ...comBanco(banco, [linha(2, '1'), linha(3, '2')]),
      completar: async (notas) => {
        banco[0].numero_nota = notas[0].numero_nota;
        return ok(1);
      },
    });
    expect(r).toMatchObject({ notasCompletadas: 1, semAnotar: 0 });
    expect(r.plano.aInserir.map((t) => t.linha)).toEqual([3]);
  });
  it('quem perde a corrida pelo título antigo insere a própria nota em vez de perdê-la', async () => {
    const banco = [existente('a')];
    const r = await planejarComNotas({
      ...comBanco(banco, [linha(2, '1')]),
      completar: async () => {
        banco[0].numero_nota = '9'; // a outra importação chegou antes
        return ok(0);
      },
    });
    expect(r).toMatchObject({ notasCompletadas: 0, semAnotar: 0 });
    expect(r.plano.aInserir.map((t) => t.linha)).toEqual([2]);
  });
  it('conflito repete com teto; outra falha vira aviso sem parar a importação', async () => {
    const conflito = vi.fn(async () => falha(CONFLITO_UNICIDADE));
    expect(await planejarComNotas({ ...comBanco([existente('a')], [linha(2, '1')]), completar: conflito })).toMatchObject({
      semAnotar: 1,
    });
    expect(conflito.mock.calls.length).toBeLessThan(10);

    const outra = vi.fn(async () => falha('57014'));
    const r = await planejarComNotas({ ...comBanco([existente('a')], [linha(2, '1'), linha(3, '2')]), completar: outra });
    expect(outra).toHaveBeenCalledTimes(1);
    expect(r.semAnotar).toBe(1);
    expect(r.plano.aInserir.map((t) => t.linha)).toEqual([3]);
  });
});

describe('a coluna da nota no arquivo', () => {
  const ler = (csv: string, escolha = {}) => {
    const a = abrirCsv(csv);
    if (!a.ok) throw new Error(a.motivo);
    const r = interpretar(a.arquivo, escolha);
    if (r.tipo !== 'lida') throw new Error(r.tipo);
    return r;
  };
  const comColuna = (nome: string, celula = 'NF 021') =>
    `Cliente;Telefone;${nome};Valor;Vencimento\nAna;(11) 98765-4321;${celula};150,00;25/10/2026\n`;
  const colunas = { nome: 'Cliente', telefone: 'Telefone', valor: 'Valor', data_vencimento: 'Vencimento' };

  it.each(['NF', 'Nota Fiscal', 'Nº NF', 'N. Nota', 'NF-e', 'Nº Documento', 'Duplicata', 'Num_Titulo'])('reconhece %s', (nome) => {
    const r = ler(comColuna(nome));
    expect(r.mapeamento.numero_nota).toBe(nome);
    expect(r.linhas[0].numeroNota).toBe('21');
    expect(r.originais.get(2)?.numero_nota).toBe('NF 021');
  });
  it.each(['Documento', 'Nosso Número', 'Pedido', 'Contrato', 'Observação'])('não adivinha com %s', (nome) => {
    expect(ler(comColuna(nome)).mapeamento.numero_nota).toBeNull();
  });
  it('coluna com CPF ou CNPJ não é nota', () => {
    expect(ler(comColuna('Nº Documento', '123.456.789-09')).mapeamento.numero_nota).toBeNull();
  });
  it('prefere a nota ao título quando há as duas', () => {
    const r = ler('Cliente;Telefone;Duplicata;NF;Valor;Vencimento\nAna;(11) 98765-4321;7;21;150,00;25/10/2026\n');
    expect(r.linhas[0].numeroNota).toBe('21');
  });
  it('mapeamento lembrado de antes ganha a coluna; "não tem" continua valendo', () => {
    expect(ler(comColuna('NF'), { lembrado: { mapeamento: colunas } }).mapeamento.numero_nota).toBe('NF');
    expect(ler(comColuna('NF'), { informado: { ...colunas, numero_nota: null } }).linhas[0].numeroNota).toBeUndefined();
  });
  it('valida a escolha da pessoa', () => {
    const hs = ['Cliente', 'Telefone', 'NF', 'Valor', 'Vencimento'];
    expect(validarMapeamento({ ...colunas, numero_nota: 'NF' }, hs)).toMatchObject({ ok: true, mapeamento: { numero_nota: 'NF' } });
    expect(validarMapeamento({ ...colunas, numero_nota: '' }, hs)).toMatchObject({ ok: true, mapeamento: { numero_nota: null } });
    expect(validarMapeamento({ ...colunas, numero_nota: 'Valor' }, hs).ok).toBe(false);
    expect(validarMapeamento({ ...colunas, numero_nota: 'Outra' }, hs).ok).toBe(false);
  });
});

describe('faltaMigrationDaNota', () => {
  it('reconhece coluna e função ausentes, e não as das outras migrations', () => {
    expect(faltaMigrationDaNota('column titulos.numero_nota does not exist')).toBe(true);
    expect(faltaMigrationDaNota("Could not find the 'numero_nota' column of 'importacao_linhas' in the schema cache")).toBe(true);
    expect(faltaMigrationDaNota("Could not find the 'original' column of 'importacao_linhas' in the schema cache")).toBe(false);
  });
});
