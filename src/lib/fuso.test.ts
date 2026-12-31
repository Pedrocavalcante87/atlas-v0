import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dataLocalISO, diasEntre, hojeISO, inicioDoDia, somarDias, validarFuso } from './fuso';
import { calcularDiasAtraso, calcularSilenciadoAte, estaNaFilaHoje } from './prioridade';
import { gerarMensagem, gerarMensagemConsolidada } from './templates';
import { formatarHora } from './format';
import { inicioJanelaRecuperacao } from './recuperacao';

// O defeito que estes testes guardam só aparecia com o servidor fora do fuso
// da empresa. Por isso o fuso do PROCESSO também varia aqui: rodar a suíte só
// na máquina de quem desenvolve (Brasília) nunca o pegaria.
const TZ_ORIGINAL = process.env.TZ;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_APP_FUSO', '');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  if (TZ_ORIGINAL === undefined) delete process.env.TZ;
  else process.env.TZ = TZ_ORIGINAL;
});

describe.each(['UTC', 'America/Sao_Paulo', 'Asia/Tokyo'])('servidor em %s', (tz) => {
  beforeEach(() => {
    process.env.TZ = tz;
  });

  it.each(['00:01', '20:59', '21:01', '23:59'])('às %s de Brasília, hoje ainda é hoje', (hora) => {
    vi.setSystemTime(new Date(`2027-01-10T${hora}:00-03:00`));

    expect(hojeISO()).toBe('2027-01-10');
    expect(calcularDiasAtraso('2027-01-10')).toBe(0);
    expect(calcularDiasAtraso('2027-01-03')).toBe(7); // atraso leve, não longo
    expect(calcularDiasAtraso('2027-01-11')).toBe(-1);
    expect(calcularSilenciadoAte()).toBe('2027-01-13');
    expect(formatarHora(new Date())).toBe(hora);
    expect(inicioJanelaRecuperacao(30).toISOString()).toBe('2026-12-11T03:00:00.000Z');

    const promessa = (data_promessa: string) =>
      estaNaFilaHoje({ status: 'promessa', data_vencimento: '2027-01-01', data_promessa, silenciado_ate: null });
    expect(promessa('2027-01-10')).toBe(true);
    expect(promessa('2027-01-11')).toBe(false);

    const titulo = { valor: 100, data_vencimento: '2027-01-10', categoria: 'preventivo' as const };
    expect(gerarMensagemConsolidada('Ana Lima', [titulo])).toContain('R$ 100,00 vence hoje.');
  });
});

describe('mensagem de vencimento', () => {
  it.each([
    [0, 'vence hoje.'],
    [1, 'vence amanhã.'],
    [2, 'vence em 2 dias.'],
  ])('%i dia(s) → "%s"', (dias, texto) => {
    expect(gerarMensagem('Ana Lima', 100, '2027-01-10', 'preventivo', dias)).toContain(texto);
  });
});

describe('calendário', () => {
  it('conta e soma dias atravessando mês, ano e bissexto', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29');
    expect(diasEntre('2026-12-30', '2027-01-02')).toBe(3);
    expect(diasEntre('2027-01-02', '2026-12-30')).toBe(-3);
  });

  it('usa o fuso configurado', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_FUSO', 'America/Manaus'); // uma hora atrás de Brasília
    expect(dataLocalISO(new Date('2027-01-11T00:30:00-03:00'))).toBe('2027-01-10');
    expect(inicioDoDia('2027-01-10').toISOString()).toBe('2027-01-10T04:00:00.000Z');
  });

  it('acerta o início do dia na mudança para o horário de verão', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_FUSO', 'America/New_York');
    expect(inicioDoDia('2027-03-14').toISOString()).toBe('2027-03-14T05:00:00.000Z');
    expect(inicioDoDia('2027-03-15').toISOString()).toBe('2027-03-15T04:00:00.000Z');
  });

  it('recusa fuso que não existe', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_FUSO', 'Brasilia');
    expect(() => validarFuso()).toThrow(/NEXT_PUBLIC_APP_FUSO inválido: "Brasilia"/);
  });
});
