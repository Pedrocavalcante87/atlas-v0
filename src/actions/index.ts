'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';
import { gravar, ler } from '@/lib/supabase-io';
import { calcularSilenciadoAte } from '@/lib/prioridade';
import {
  faltaMigrationDaTrilha,
  MENSAGEM_FALTA_MIGRATION_DA_TRILHA,
  montarRegistros,
  type TituloDoEnvio,
} from '@/lib/fotografia';
import { COOKIE_SESSAO, sessaoValida } from '@/lib/sessao';
import { credenciaisDoAmbiente, segredoDeSessao } from '@/lib/credenciais';
import { StatusTitulo } from '@/types';

/**
 * Revalida a sessão DENTRO da ação, em vez de confiar no gate de `src/proxy.ts`.
 *
 * Não é redundância: uma Server Action não é uma rota própria. Ela chega como
 * POST na rota onde é usada, então a cobertura dela depende inteiramente do
 * `matcher` do Proxy — e mudar esse matcher, ou mover um componente para outra
 * rota, remove a proteção **em silêncio**, sem erro de compilação e sem teste
 * que pegue. A documentação do Next 16 é explícita a respeito:
 *
 *   "A page-level authentication check does not extend to the Server Actions
 *    defined within it. Always re-verify inside the action."
 *   "treat Server Actions as reachable via direct POST requests and verify
 *    authentication and authorization inside each one."
 *   (node_modules/next/dist/docs/01-app/02-guides/data-security.md)
 *
 * Estas duas ações gravam histórico de cobrança e mudam status de título —
 * dado financeiro. O custo de checar é uma leitura de cookie.
 *
 * O comportamento sem `APP_PASSWORD` espelha `src/proxy.ts` de propósito: em
 * desenvolvimento libera (o risco é local e rodar sem senha é conveniente), em
 * produção recusa. Divergir do proxy aqui criaria um caso em que a página abre
 * e os botões não funcionam, sem explicação.
 */
async function exigirSessao(): Promise<void> {
  const credenciais = credenciaisDoAmbiente();

  if (!credenciais) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Atlas não está configurado: defina APP_EMAIL e APP_PASSWORD.');
    }
    return;
  }

  const cookie = (await cookies()).get(COOKIE_SESSAO)?.value;
  if (!sessaoValida(segredoDeSessao(credenciais), cookie)) {
    throw new Error('Sua sessão expirou. Entre de novo para continuar.');
  }
}

/** Ids por leitura: todos numa URL só estourariam o limite dela num cliente com centenas de títulos. */
const IDS_POR_LEITURA = 100;

/**
 * Registra que uma mensagem foi enviada, ANTES de sabermos o resultado.
 * Chamado no clique do botão "Enviar via WhatsApp" — o envio em si acontece
 * fora do app (o usuário sai pro WhatsApp), então isso é a única forma de
 * garantir que o histórico exista mesmo se ninguém voltar pra marcar status.
 *
 * Recebe TODOS os títulos da mensagem. Uma chamada por título relia a carteira
 * inteira a cada uma, em série: 10 títulos levavam uns 10 s para confirmar.
 * Continua sendo uma linha de histórico por título.
 *
 * As linhas vão num INSERT só, que o Postgres grava inteiro ou não grava. Se
 * esta função lança, nenhum registro foi confirmado; se volta, `naoGravados`
 * são os títulos que não existem mais no banco, e todos os outros foram salvos.
 *
 * Junto vai a fotografia do envio (migration-05, `lib/fotografia.ts`): número,
 * nome, valor, vencimento e cálculo LIDOS DO BANCO agora, não do navegador —
 * e o link que o navegador abriu, guardado como veio, que é a prova do clique.
 */
export async function registrarEnvio(
  tituloIds: string[],
  mensagem: string,
  linkAberto: string | null = null,
): Promise<{ naoGravados: string[] }> {
  await exigirSessao();

  const ids = [...new Set(tituloIds)];
  const partes = Array.from({ length: Math.ceil(ids.length / IDS_POR_LEITURA) }, (_, i) =>
    ids.slice(i * IDS_POR_LEITURA, (i + 1) * IDS_POR_LEITURA),
  );
  const lidos = await Promise.all(
    partes.map((parte) =>
      ler<TituloDoEnvio[]>(
        (sinal) =>
          supabase
            .from('titulos')
            .select('id, valor, data_vencimento, clientes(nome, telefone)')
            .in('id', parte)
            .abortSignal(sinal)
            // Muitos-para-um: o PostgREST devolve um objeto, não a lista que o parser supõe.
            .overrideTypes<TituloDoEnvio[], { merge: false }>(),
        'títulos do envio',
      ),
    ),
  );

  const { linhas, naoEncontrados } = montarRegistros({
    ids,
    titulos: lidos.flatMap((l) => l.data),
    mensagem,
    linkAberto,
  });
  if (linhas.length === 0) {
    throw new Error('Não foi possível registrar o envio: nenhum título foi encontrado.');
  }

  const r = await gravar<null>(
    (sinal) => supabase.from('interacoes').insert(linhas).abortSignal(sinal),
    'registro de envio',
  );

  if (!r.ok) {
    throw new Error(
      faltaMigrationDaTrilha(r.codigo)
        ? `Não foi possível registrar o envio da mensagem. ${MENSAGEM_FALTA_MIGRATION_DA_TRILHA}`
        : `Não foi possível registrar o envio da mensagem. ${r.mensagem}`,
    );
  }

  revalidatePath('/');
  revalidatePath('/clientes', 'layout');
  return { naoGravados: naoEncontrados };
}

/**
 * Marca o resultado de uma cobrança. Se já existir uma interação pendente
 * (resultado null) pra esse título — o normal, criada por registrarEnvio —
 * atualiza ela em vez de criar uma linha solta. Se não existir (ex: usuário
 * marcou "pago" sem ter clicado em enviar mensagem antes), cria uma nova.
 */
export async function atualizarStatusTitulo(
  tituloId: string,
  status: StatusTitulo,
  mensagemGerada: string,
  dataPromessa?: string,
) {
  await exigirSessao();

  const { data: pendente } = await ler<{ id: string } | null>(
    (sinal) =>
      supabase
        .from('interacoes')
        .select('id')
        .eq('titulo_id', tituloId)
        .is('resultado', null)
        .order('data_envio', { ascending: false })
        .limit(1)
        .abortSignal(sinal)
        .maybeSingle(),
    'interação pendente do título',
  );

  const historico = pendente
    ? await gravar<null>(
        (sinal) =>
          supabase
            .from('interacoes')
            .update({ resultado: status, resultado_em: new Date().toISOString() })
            .eq('id', pendente.id)
            .abortSignal(sinal),
        'atualização da interação',
      )
    : await gravar<null>(
        (sinal) =>
          supabase
            .from('interacoes')
            .insert({
              titulo_id: tituloId,
              mensagem_enviada: mensagemGerada,
              resultado: status,
              resultado_em: new Date().toISOString(),
            })
            .abortSignal(sinal),
        'criação da interação',
      );

  // Parar ANTES de mexer no título. Se o histórico não pôde ser gravado, mudar
  // o status assim mesmo deixaria uma cobrança resolvida sem registro de como
  // — e a ordem inversa é pior: título alterado, histórico perdido, sem sinal.
  if (!historico.ok) {
    throw new Error(
      `Não foi possível registrar o histórico desta cobrança. ` +
      `${faltaMigrationDaTrilha(historico.codigo) ? MENSAGEM_FALTA_MIGRATION_DA_TRILHA : historico.mensagem} ` +
      `O título não foi alterado.`,
    );
  }

  // Só 'pago' encerra o título. 'promessa' e 'sem_resposta' apenas o tiram da
  // fila até a data correspondente — quem lê isso de volta é
  // lib/prioridade.ts::estaNaFilaHoje. Os três campos são sempre reescritos
  // juntos para não sobrar estado de uma marcação anterior (ex: um título que
  // tinha promessa e depois virou "sem resposta" não pode voltar pela promessa
  // antiga).
  const r = await gravar<null>(
    (sinal) =>
      supabase
        .from('titulos')
        .update({
          status,
          data_promessa: status === 'promessa' ? (dataPromessa ?? null) : null,
          silenciado_ate: status === 'sem_resposta' ? calcularSilenciadoAte() : null,
          resolvido_em: status === 'pago' ? new Date().toISOString() : null,
        })
        .eq('id', tituloId)
        .abortSignal(sinal),
    'atualização de status do título',
  );

  // Falhar alto: sem isso a UI marcava o título como resolvido na tela
  // enquanto o banco continuava intacto — o usuário achava que registrou uma
  // cobrança que nunca foi gravada.
  if (!r.ok) {
    throw new Error(
      `Não foi possível registrar o resultado do título. ${r.mensagem}` +
      (r.detalhe.includes('does not exist')
        ? ' — rode supabase/migration-01-ciclo-operacional.sql.'
        : ''),
    );
  }

  revalidatePath('/');
  revalidatePath('/clientes', 'layout');
}
