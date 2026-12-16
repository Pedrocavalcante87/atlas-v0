-- Atlas — Migration 05: trilha de auditoria (fotografia do envio e linha original)
--
-- Rode este arquivo no SQL Editor do Supabase, DEPOIS da migration-04, e
-- ANTES de usar a versão do Atlas que o acompanha: sem estas colunas o
-- registro de envio e a prévia de importação passam a falhar com a instrução
-- de rodar este arquivo.
-- Seguro de rodar mais de uma vez. Não apaga nem altera nenhum dado existente:
-- acrescenta colunas e troca o corpo da função desfazer_importacao.
--
-- POR QUÊ (PLANEJAMENTO.md, "Trilha de auditoria da cobrança")
-- Se alguém cobrar a pessoa errada e culpar o sistema, o Atlas precisa mostrar
-- o que entregou. Até aqui:
--   * o clique em "Enviar" guardava o texto, mas não o número, o nome nem o
--     link aberto — e o nome do cliente muda quando outra importação traz
--     outro nome para o mesmo telefone;
--   * o cálculo (dias de atraso, categoria) era refeito a cada leitura, com o
--     relógio de hoje;
--   * o resultado era escrito por cima da interação, sem a hora da marcação;
--   * a linha lida do arquivo era APAGADA ao confirmar a importação.
--
-- O QUE MUDA
--   interacoes: fotografia no momento do envio, montada no servidor a partir
--     do banco (telefone, nome, valor, vencimento, categoria, dias, versão da
--     regra) + o link que o navegador abriu; `resultado_em` ao marcar.
--   importacao_linhas: `original`, as quatro células mapeadas como vieram no
--     arquivo. As linhas deixam de ser apagadas ao confirmar e ao desfazer.
--
-- RETENÇÃO: a linha fica enquanto o lote existir. Prévia não confirmada
-- continua saindo depois de 24h (lote 'previa' apagado leva as linhas por
-- cascata). Prazo de expurgo de lote confirmado ainda não decidido.

alter table interacoes add column if not exists resultado_em     timestamptz;
alter table interacoes add column if not exists telefone_destino text;
alter table interacoes add column if not exists nome_destino     text;
alter table interacoes add column if not exists link_aberto      text;
alter table interacoes add column if not exists valor            numeric;
alter table interacoes add column if not exists data_vencimento  date;
alter table interacoes add column if not exists categoria        text;
alter table interacoes add column if not exists dias_atraso      integer;
alter table interacoes add column if not exists regra_versao     integer;

alter table importacao_linhas add column if not exists original jsonb;

-- Mesma função da migration-04, sem o `delete from importacao_linhas`.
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

  -- As linhas do lote ficam (migration-05): são a prova de onde vieram os
  -- títulos que o desfazer preservou, e o registro do que o arquivo dizia.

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

-- `create or replace` mantém os privilégios da função; repetidos aqui para o
-- arquivo valer sozinho num banco em que a migration-04 foi alterada à mão.
revoke all on function desfazer_importacao(uuid) from public;
do $$ begin
  revoke all on function desfazer_importacao(uuid) from anon, authenticated;
exception when undefined_object then null; end $$;
do $$ begin
  grant execute on function desfazer_importacao(uuid) to service_role;
exception when undefined_object then null; end $$;

-- O PostgREST guarda o formato das tabelas em cache; sem isto as colunas
-- novas podem demorar a aparecer para a aplicação.
notify pgrst, 'reload schema';
