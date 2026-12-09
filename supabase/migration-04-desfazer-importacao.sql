-- Atlas — Migration 04: desfazer uma importação
--
-- Rode este arquivo no SQL Editor do Supabase, DEPOIS da migration-03.
-- Seguro de rodar mais de uma vez. Não apaga nem altera nenhum dado existente:
-- só acrescenta um status, uma coluna e uma função.
--
-- POR QUÊ (PLANEJAMENTO.md §5.4 e §9/#7)
-- Uma importação com a coluna errada, o arquivo errado ou o mês errado só
-- tinha um remédio: "Limpar tudo". Agora um lote confirmado pode ser desfeito.
--
-- A REGRA: desfazer remove só o que continua exatamente como a importação o
-- deixou — título `aberto` e sem nenhuma interação. Fica de fora, e o
-- relatório diz quanto:
--   * título PAGO — apagar destruiria a prova de dinheiro recebido;
--   * título com qualquer interação (mensagem enviada, promessa, sem
--     resposta) — o histórico é a única prova de que a cobrança aconteceu.
-- Cliente só sai se ficar sem nenhum título.
--
-- POR QUE UMA FUNÇÃO NO BANCO, e não deletes vindos da aplicação:
-- "não tem interação" e "apagar" precisam ser a mesma decisão. Feito em duas
-- requisições, uma mensagem registrada entre a leitura e o delete apagaria o
-- título junto com o histórico (a interação cai em cascata). Aqui a função
-- trava os títulos do lote antes de decidir: um registro de envio ou de
-- resultado concorrente espera, e depois falha por o título não existir mais,
-- em vez de sumir calado. E o PostgREST não expõe transação entre requisições.

alter table importacoes drop constraint if exists importacoes_status_check;
alter table importacoes add constraint importacoes_status_check
  check (status in ('previa', 'confirmando', 'confirmada', 'interrompida', 'desfeita'));

alter table importacoes add column if not exists desfeita_em timestamptz;

create or replace function desfazer_importacao(p_importacao uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_status              text;
  v_removidos           integer;
  v_valor_removido      numeric;
  v_clientes            uuid[];
  v_pagos               integer;
  v_valor_pagos         numeric;
  v_em_cobranca         integer;
  v_valor_em_cobranca   numeric;
  v_clientes_removidos  integer;
begin
  -- Trava o lote: duas chamadas simultâneas não desfazem duas vezes, e uma
  -- confirmação concorrente não reserva um lote que está sendo desfeito.
  select status into v_status from importacoes where id = p_importacao for update;
  if not found then
    return jsonb_build_object('resultado', 'nao_encontrada');
  end if;
  if v_status not in ('confirmada', 'interrompida') then
    return jsonb_build_object('resultado', 'status_invalido', 'status', v_status);
  end if;

  -- Trava os títulos do lote antes de olhar o histórico (ver cabeçalho).
  perform 1 from titulos where importacao_id = p_importacao for update;

  select
    count(*) filter (where t.status = 'pago'),
    coalesce(sum(t.valor) filter (where t.status = 'pago'), 0),
    count(*) filter (where t.status <> 'pago'
                       and (t.status <> 'aberto'
                            or exists (select 1 from interacoes i where i.titulo_id = t.id))),
    coalesce(sum(t.valor) filter (where t.status <> 'pago'
                       and (t.status <> 'aberto'
                            or exists (select 1 from interacoes i where i.titulo_id = t.id))), 0)
  into v_pagos, v_valor_pagos, v_em_cobranca, v_valor_em_cobranca
  from titulos t
  where t.importacao_id = p_importacao;

  with removidos as (
    delete from titulos t
    where t.importacao_id = p_importacao
      and t.status = 'aberto'
      and not exists (select 1 from interacoes i where i.titulo_id = t.id)
    returning t.cliente_id, t.valor
  )
  select count(*), coalesce(sum(valor), 0), coalesce(array_agg(distinct cliente_id), '{}')
  into v_removidos, v_valor_removido, v_clientes
  from removidos;

  delete from clientes c
  where c.id = any (v_clientes)
    and not exists (select 1 from titulos t where t.cliente_id = c.id);
  get diagnostics v_clientes_removidos = row_count;

  -- Lote 'interrompida' ainda guarda linhas encenadas (nome e telefone).
  delete from importacao_linhas where importacao_id = p_importacao;

  update importacoes set status = 'desfeita', desfeita_em = now() where id = p_importacao;

  return jsonb_build_object(
    'resultado',               'desfeita',
    'removidos',               v_removidos,
    'valor_removido',          v_valor_removido,
    'preservados_pagos',       v_pagos,
    'valor_preservado_pago',   v_valor_pagos,
    'preservados_em_cobranca', v_em_cobranca,
    'valor_preservado_em_cobranca', v_valor_em_cobranca,
    'clientes_removidos',      v_clientes_removidos
  );
end;
$$;

-- O Supabase concede EXECUTE a `anon` e `authenticated` em toda função nova do
-- schema public. A função é `security invoker` — chamada com a chave anônima,
-- o RLS sem políticas já a deixaria sem ver nada —, mas a regra do projeto é
-- não depender disso: só o servidor (service_role) a chama.
revoke all on function desfazer_importacao(uuid) from public;
do $$ begin
  revoke all on function desfazer_importacao(uuid) from anon, authenticated;
exception when undefined_object then null; end $$;
do $$ begin
  grant execute on function desfazer_importacao(uuid) to service_role;
exception when undefined_object then null; end $$;
