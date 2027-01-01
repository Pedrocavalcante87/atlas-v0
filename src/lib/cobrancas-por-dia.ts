// ---------------------------------------------------------------------------
// Cobranças por dia, lidas da trilha (`interacoes`), que é somente inserção:
// apagar título não apaga o que foi enviado, então este histórico é completo.
//
// Conta CLIENTES, pelo número de destino gravado no clique: um envio com três
// títulos grava três linhas e é uma cobrança só. Linha sem destino é resultado
// marcado sem mensagem, e não entra.
//
// "Registrada" e não "feita": o Atlas prova que abriu o WhatsApp, não que a
// mensagem saiu (lib/linha-do-tempo.ts).
// ---------------------------------------------------------------------------

import { dataLocalISO, somarDias } from './fuso';
import { instanteDoBanco } from './format';

export const JANELA_COBRANCAS_DIAS = 30;

export interface EnvioRegistrado {
  data_envio: string;
  telefone_destino: string | null;
}

export interface DiaDeCobranca {
  dia: string;
  clientes: number;
}

/** Um item por dia da janela, inclusive os zerados, terminando hoje. */
export function cobrancasPorDia(
  envios: EnvioRegistrado[],
  hoje: string,
  dias: number = JANELA_COBRANCAS_DIAS,
): DiaDeCobranca[] {
  const porDia = new Map<string, Set<string>>();
  for (let i = dias - 1; i >= 0; i--) porDia.set(somarDias(hoje, -i), new Set());
  for (const e of envios) {
    if (e.telefone_destino) porDia.get(dataLocalISO(instanteDoBanco(e.data_envio)))?.add(e.telefone_destino);
  }
  return [...porDia].map(([dia, clientes]) => ({ dia, clientes: clientes.size }));
}
