import { describe, expect, it } from 'vitest';
import { abrirPlanilha, ensaiar, motivoSemDados, resumoDoEnsaio, type ResultadoDoEnsaio } from './ensaio';
import { CASOS } from './leitura-planilha.casos';
import { hojeISO, somarDias } from './fuso';

const br = (iso: string) => iso.split('-').reverse().join('/');
const dia = (n: number) => br(somarDias(hojeISO(), n));

function rodar(csv: string): ResultadoDoEnsaio {
  const a = abrirPlanilha(new TextEncoder().encode(csv));
  if (!a.ok) throw new Error(a.motivo);
  const e = ensaiar(a.arquivo, { respostas: { situacoes: {}, ordemData: 'dmy', concluidas: true } });
  if (e.tipo !== 'pronto') throw new Error(`parou em ${e.tipo}`);
  return e.resultado;
}

const PLANILHA = [
  'Cliente;Celular;Valor;Vencimento;Situação',
  `Ana Segredo;(11) 98765-4321;1.500,00;${dia(-10)};aberto`,
  `Ana Segredo;(11) 98765-4321;250,50;${dia(-2)};aberto`,
  `Ana Segredo;(11) 98765-4321;250,50;${dia(-2)};aberto`,
  `Beto Sigilo;(21) 99876-5432;90,00;${dia(2)};aberto`,
  `Caio Oculto;(31) 98888-7777;80,00;${dia(30)};aberto`,
  `Davi Privado;98888-1234;70,00;${dia(-5)};aberto`,
  `Eva Reservada;(41) 97777-6666;60,00;${dia(-5)};pago`,
].join('\n');

describe('ensaiar', () => {
  it('lê, separa o que fica de fora e monta a lista de hoje por cliente', () => {
    const r = rodar(PLANILHA);
    expect(r.totalLinhas).toBe(7);
    expect(r.lidos).toHaveLength(4);
    expect(r.totalValor).toBe(1920.5);
    expect(r.duplicatas).toBe(1);
    expect(r.ignoradas.map((l) => l.nome)).toEqual(['Davi Privado']);
    expect(r.fora.reduce((s, f) => s + f.quantidade, 0)).toBe(1);
    expect(r.fila.map((g) => [g.cliente.nome, g.valorTotal])).toEqual([
      ['Ana Segredo', 1750.5],
      ['Beto Sigilo', 90],
    ]);
    expect(r.maisAdiante).toBe(1);
  });

  it('toda linha do arquivo termina em um lugar só', () => {
    for (const c of CASOS) {
      if (c.codificacao === 'xlsx') continue;
      const a = abrirPlanilha(new Uint8Array(Buffer.from(c.conteudo, c.codificacao ?? 'utf8')));
      if (!a.ok) continue;
      const e = ensaiar(a.arquivo);
      if (e.tipo !== 'pronto') continue;
      const r = e.resultado;
      const soma = r.lidos.length + r.duplicatas + r.ignoradas.length + r.fora.reduce((s, f) => s + f.quantidade, 0);
      expect(soma, c.nome).toBe(r.totalLinhas);
    }
  });

  it('planilha do Excel é recusada dizendo como salvar', () => {
    const a = abrirPlanilha(new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
    expect(a).toMatchObject({ ok: false, motivo: expect.stringContaining('Salvar como') });
  });
});

describe('resumoDoEnsaio', () => {
  const parecer = { acertou: null, comentario: '' };

  it('conta sem levar nome, telefone, valor nem data', () => {
    const texto = resumoDoEnsaio({ tipo: 'pronto', resultado: rodar(PLANILHA) }, { acertou: 'nao', comentario: 'ok' });
    expect(texto).toContain('Lidas: 4');
    expect(texto).toContain('1x Telefone sem DDD');
    expect(texto).toContain('Leu certo? Não');
    expect(texto).not.toMatch(/Segredo|Sigilo|Oculto|Privado|Reservada/);
    expect(texto).not.toMatch(/\d{4,}|\d,\d{2}|\d\/\d/);
  });

  it('célula com dois telefones entra, mostra qual foi usado e não vaza no resumo', () => {
    const r = rodar(
      'Cliente;Telefone;Valor;Vencimento\nAna Segredo;(11) 3322-1100 / (11) 98765-4321;150,00;25/10/2026\n' +
        'Ana Segredo;(11) 3322-1100 / (11) 98765-4321;80,00;26/10/2026\n',
    );
    expect(r.telefonesEscolhidos).toEqual([
      { nome: 'Ana Segredo', celula: '(11) 3322-1100 / (11) 98765-4321', usado: '5511987654321', linhas: [2, 3] },
    ]);
    expect(r.lidos).toHaveLength(2);
    const texto = resumoDoEnsaio({ tipo: 'pronto', resultado: r }, parecer);
    expect(texto).toContain('mais de um telefone na célula: 1');
    expect(texto).not.toMatch(/Segredo|3322/);
  });

  // Quem mexer num motivo e puser a célula antes das aspas quebra aqui.
  it('nenhum motivo das planilhas bagunçadas leva a célula junto', () => {
    for (const c of CASOS) {
      if (c.codificacao === 'xlsx') continue;
      const a = abrirPlanilha(new Uint8Array(Buffer.from(c.conteudo, c.codificacao ?? 'utf8')));
      if (!a.ok) continue;
      const e = ensaiar(a.arquivo, { respostas: { situacoes: {}, ordemData: 'dmy', concluidas: true } });
      if (e.tipo !== 'pronto') continue;
      for (const l of e.resultado.ignoradas) {
        const celulas = Object.values(a.arquivo.linhas.find((x) => x.linha === l.linha)!.celulas);
        for (const cel of celulas.map((x) => x.trim()).filter((x) => x.length > 3)) {
          expect(motivoSemDados(l.motivo), `${c.nome}: ${l.motivo}`).not.toContain(cel);
        }
      }
    }
  });

  it('diz onde parou e por quê', () => {
    expect(resumoDoEnsaio({ tipo: 'recusado', motivo: 'O arquivo está vazio.' }, parecer)).toContain('vazio');
    expect(resumoDoEnsaio({ tipo: 'parou', em: 'colunas', headers: ['Sacado', 'Fone'] }, parecer)).toContain('Sacado, Fone');
  });
});
