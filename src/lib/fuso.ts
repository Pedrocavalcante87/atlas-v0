// ---------------------------------------------------------------------------
// Que dia é hoje NA EMPRESA — fonte única do calendário do Atlas.
//
// Até 2026-12-31 "hoje" era o dia do relógio do processo Node. Num servidor em
// UTC, a partir das 21h de Brasília o sistema já estava no dia seguinte: quem
// vencia HOJE recebia a mensagem de atrasado ("que venceu dia 10/01, ainda tá
// em aberto"). Configurar TZ no servidor não resolve em todo lugar — a Vercel
// reserva essa variável — e falha calada onde alguém esquecer.
//
// O nome leva NEXT_PUBLIC_ de propósito: há data calculada no navegador (o
// formulário de promessa, as importações recentes), e servidor e navegador
// precisam concordar. Fuso não é segredo. Consequência: o valor é embutido no
// BUILD; mudar exige novo build. Valor inválido derruba o build e o `dev`
// (next.config.ts), em vez de virar data errada.
//
// Data de calendário aqui é sempre string YYYY-MM-DD, e a conta entre duas é
// feita em UTC: sem hora e sem fuso, não há o que deslocar.
// ---------------------------------------------------------------------------

export const FUSO_PADRAO = 'America/Sao_Paulo';

const DIA_MS = 86_400_000;

/** O fuso IANA da empresa (`NEXT_PUBLIC_APP_FUSO`, ou Brasília). */
export function fusoDaEmpresa(): string {
  return process.env.NEXT_PUBLIC_APP_FUSO?.trim() || FUSO_PADRAO;
}

/** Lança se o fuso configurado não existe. Chamado por next.config.ts. */
export function validarFuso(): void {
  const fuso = fusoDaEmpresa();
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: fuso });
  } catch {
    throw new Error(
      `NEXT_PUBLIC_APP_FUSO inválido: "${fuso}". Use um nome IANA, como "America/Sao_Paulo" ou "America/Manaus".`,
    );
  }
}

// Criar um Intl.DateTimeFormat é caro, e a fila chama isto por título.
const formatadores = new Map<string, Intl.DateTimeFormat>();

function partes(instante: Date): Record<string, number> {
  const fuso = fusoDaEmpresa();
  let f = formatadores.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: fuso,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatadores.set(fuso, f);
  }
  return Object.fromEntries(f.formatToParts(instante).map((p) => [p.type, Number(p.value)]));
}

/** YYYY-MM-DD do instante, no calendário da empresa. */
export function dataLocalISO(instante: Date): string {
  const p = partes(instante);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Hoje na empresa, YYYY-MM-DD. */
export function hojeISO(): string {
  return dataLocalISO(new Date());
}

const emUTC = (iso: string): number => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

/** Dias de calendário de `de` até `ate` (negativo se `ate` vem antes). */
export function diasEntre(de: string, ate: string): number {
  return Math.round((emUTC(ate) - emUTC(de)) / DIA_MS);
}

export function somarDias(iso: string, dias: number): string {
  return new Date(emUTC(iso) + dias * DIA_MS).toISOString().slice(0, 10);
}

/** O instante em que o dia começa na empresa (00:00 de lá). */
export function inicioDoDia(iso: string): Date {
  const alvo = emUTC(iso);
  let instante = alvo;
  // Duas passadas: a segunda acerta quando o deslocamento muda perto da meia-noite.
  for (let i = 0; i < 2; i++) {
    const p = partes(new Date(instante));
    const relogio = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    instante += alvo - relogio;
  }
  return new Date(instante);
}
