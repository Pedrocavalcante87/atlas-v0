import { expect, it } from 'vitest';
import { abrirPlanilha } from './ensaio';
import { excessoDeLinhas, excessoDeTamanho, LIMITE_DE_LINHAS, MAX_LINHAS } from './limites-da-importacao';

it('no limite passa; uma linha a mais diz quantas tem, o limite e o que fazer', () => {
  expect(excessoDeLinhas(MAX_LINHAS)).toBeNull();
  const motivo = excessoDeLinhas(20_001)!;
  expect(motivo).toContain('20.001 linhas');
  expect(motivo).toContain(LIMITE_DE_LINHAS);
  expect(motivo).toMatch(/só os títulos em aberto.*divida por período/);
});

it('o tamanho recusado nunca aparece igual ao limite', () => {
  expect(excessoDeTamanho(4_000_000)).toBeNull();
  expect(excessoDeTamanho(4_000_001)).toContain('tem 4,1 MB e o limite é de 4 MB');
  expect(excessoDeTamanho(13_937_018)).toContain('tem 14 MB');
});

it('/testar recusa com o mesmo texto da importação', () => {
  const csv = 'Cliente;Telefone;Valor;Vencimento\n' + 'Ana;(11) 98765-4321;1,00;25/10/2026\n'.repeat(MAX_LINHAS + 1);
  expect(abrirPlanilha(new TextEncoder().encode(csv))).toEqual({ ok: false, motivo: excessoDeLinhas(MAX_LINHAS + 1) });
});
