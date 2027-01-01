-- Atlas v0 — Schema Supabase
-- Execute este arquivo no SQL Editor do seu projeto Supabase

create table if not exists clientes (
  id        uuid primary key default gen_random_uuid(),
  nome      text not null,
  telefone  text not null unique,  -- unique para upsert no upload CSV
  criado_em timestamp default now()
);

-- Ciclo de vida do título: só 'pago' é terminal. 'promessa' e 'sem_resposta'
-- tiram o título da fila TEMPORARIAMENTE — ele volta quando a promessa vence
-- (data_promessa) ou quando o silêncio expira (silenciado_ate). Quem decide
-- isso é lib/prioridade.ts::estaNaFilaHoje, na leitura — não há job/cron.
create table if not exists titulos (
  id              uuid primary key default gen_random_uuid(),
  cliente_id      uuid references clientes(id) on delete cascade,
  valor           numeric not null,
  data_vencimento date not null,
  status          text not null default 'aberto'
                    check (status in ('aberto', 'pago', 'promessa', 'sem_resposta')),
  data_promessa   date,
  silenciado_ate  date,         -- 'sem_resposta': fora da fila até esta data
  resolvido_em    timestamptz,  -- preenchido só quando status vira 'pago'
  criado_em       timestamp default now(),
  -- De que importação e de que linha do arquivo veio (migration-03). Nulo para
  -- o que não veio de importação.
  importacao_id   uuid,
  importacao_linha integer,
  -- Número da nota, já normalizado pela aplicação (migration-08). Nulo = a
  -- planilha não trazia.
  numero_nota     text
);

create table if not exists interacoes (
  id               uuid primary key default gen_random_uuid(),
  -- `set null`, não cascade (migration-06): apagar o título não apaga o histórico.
  titulo_id        uuid references titulos(id) on delete set null,
  mensagem_enviada text,
  data_envio       timestamp default now(),
  resultado        text,
  -- Fotografia do envio (migration-05): o que o Atlas entregou no clique.
  -- Nulos em interação antiga e em resultado marcado sem envio.
  resultado_em     timestamptz,
  telefone_destino text,
  nome_destino     text,
  link_aberto      text,
  valor            numeric,
  data_vencimento  date,
  categoria        text,
  dias_atraso      integer,
  regra_versao     integer
);

-- Índices para as queries principais
create index if not exists idx_titulos_status       on titulos(status);
create index if not exists idx_titulos_cliente_id   on titulos(cliente_id);
create index if not exists idx_interacoes_titulo_id on interacoes(titulo_id);

-- Apuração de receita recuperada (soma de 'pago' numa janela de tempo)
create index if not exists idx_titulos_resolvido_em on titulos(resolvido_em)
  where resolvido_em is not null;

-- No máximo UM título NÃO PAGO por (cliente, valor, vencimento, número da nota).
--
-- Essa é a identidade de uma cobrança para a importação, mas
-- verificar-antes-de-escrever não é atômico fora do banco. Sem este índice,
-- duas importações simultâneas do mesmo arquivo gravam a mesma cobrança duas
-- vezes (medido: 40 linhas viraram 80 títulos, com as duas respostas dizendo
-- "0 duplicatas").
--
-- O recorte é `<> 'pago'`, não `= 'aberto'`: promessa e sem resposta são pausas
-- da MESMA dívida (ver supabase/migration-07). Título pago fica de fora do
-- índice porque uma cobrança nova igual é possível; quem decide é a pessoa, na
-- prévia da importação. Sem número, a nota conta como '' (ver migration-08).
create unique index if not exists idx_titulos_cobranca_unica
  on titulos (cliente_id, valor, data_vencimento, coalesce(numero_nota, ''))
  where status <> 'pago';


-- Lote de importação (ver migration-03 para o porquê). A prévia grava aqui o
-- que leu; a confirmação lê daqui pelo id do lote; o título guarda a origem.
create table if not exists importacoes (
  id             uuid primary key default gen_random_uuid(),
  status         text not null default 'previa'
                   check (status in ('previa', 'confirmando', 'confirmada', 'interrompida', 'desfeita')),
  arquivo_nome   text,
  total_linhas   integer not null,
  linhas_validas integer not null,
  leitura        jsonb not null,
  criado_em      timestamptz not null default now(),
  confirmada_em  timestamptz,
  desfeita_em    timestamptz
);

create table if not exists importacao_linhas (
  id              uuid primary key default gen_random_uuid(),
  importacao_id   uuid not null references importacoes(id) on delete cascade,
  linha           integer not null,
  nome            text not null,
  telefone        text not null,
  valor           numeric not null,
  data_vencimento date not null,
  -- Células como vieram no arquivo, só as mapeadas (migration-05).
  original        jsonb,
  numero_nota     text,  -- migration-08
  unique (importacao_id, linha)
);

create index if not exists idx_importacoes_status_criado
  on importacoes (status, criado_em);

-- A referência é criada aqui, e não na definição de `titulos`, porque
-- `importacoes` ainda não existia lá. `on delete set null`: apagar o registro
-- de um lote nunca apaga dinheiro.
do $$ begin
  alter table titulos add constraint titulos_importacao_id_fkey
    foreign key (importacao_id) references importacoes(id) on delete set null;
exception when duplicate_object then null; end $$;

create index if not exists idx_titulos_importacao_id
  on titulos (importacao_id) where importacao_id is not null;


-- Desfazer uma importação (ver migration-04 para a regra e o porquê de ser
-- uma função): remove só título 'aberto' e sem interação do lote; pago e com
-- histórico ficam. Cliente só sai se ficar sem nenhum título.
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


-- Anota o número da nota em títulos que não o têm. Numa função porque são
-- milhares de linhas com valores diferentes, e uma a uma seriam milhares de
-- requisições. Só preenche o vazio: nunca troca um número, nem toca em pago.
create or replace function completar_notas(p_notas jsonb)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_quantos integer;
begin
  update titulos t
     set numero_nota = n.numero_nota
    from jsonb_to_recordset(p_notas) as n(id uuid, numero_nota text)
   where t.id = n.id
     and t.numero_nota is null
     and t.status <> 'pago'
     and n.numero_nota <> '';
  get diagnostics v_quantos = row_count;
  return v_quantos;
end;
$$;

revoke all on function completar_notas(jsonb) from public;
do $$ begin
  revoke all on function completar_notas(jsonb) from anon, authenticated;
exception when undefined_object then null; end $$;
do $$ begin
  grant execute on function completar_notas(jsonb) to service_role;
exception when undefined_object then null; end $$;


-- Trilha de auditoria imutável (ver migration-06 para a regra e o porquê):
-- interacoes é somente inserção; linha e lote de importação que saíram da
-- prévia não podem ser apagados.
-- 2. interacoes: somente inserção.
create or replace function proteger_interacoes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'O histórico de cobrança não pode ser apagado (interacoes %).', old.id
      using errcode = 'P0001', hint = 'Trilha de auditoria: ver supabase/migration-06-trilha-imutavel.sql';
  end if;

  -- Marcar o resultado pela primeira vez.
  if old.resultado is null and new.resultado is not null
     and (to_jsonb(new) - 'resultado' - 'resultado_em') = (to_jsonb(old) - 'resultado' - 'resultado_em') then
    return new;
  end if;

  -- O `on delete set null` de um título apagado.
  if new.titulo_id is null and old.titulo_id is not null
     and (to_jsonb(new) - 'titulo_id') = (to_jsonb(old) - 'titulo_id') then
    return new;
  end if;

  raise exception 'O histórico de cobrança não pode ser alterado (interacoes %).', old.id
    using errcode = 'P0001', hint = 'Trilha de auditoria: ver supabase/migration-06-trilha-imutavel.sql';
end;
$$;

drop trigger if exists interacoes_somente_insercao on interacoes;
create trigger interacoes_somente_insercao
  before update or delete on interacoes
  for each row execute function proteger_interacoes();

-- 3. Linhas de importação e o lote.
create or replace function proteger_importacao_linhas()
returns trigger
language plpgsql
set search_path = public
as $$
declare v_status text;
begin
  select status into v_status from importacoes where id = old.importacao_id;
  -- Sem lote: a remoção vem da cascata de um lote apagado, e o gatilho de
  -- `importacoes` abaixo só deixa apagar lote em 'previa'.
  if v_status is null or v_status = 'previa' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  raise exception 'A linha % do lote % é prova de origem e não pode ser %.',
    old.linha, old.importacao_id, case when tg_op = 'DELETE' then 'apagada' else 'alterada' end
    using errcode = 'P0001', hint = 'Trilha de auditoria: ver supabase/migration-06-trilha-imutavel.sql';
end;
$$;

drop trigger if exists importacao_linhas_protegidas on importacao_linhas;
create trigger importacao_linhas_protegidas
  before update or delete on importacao_linhas
  for each row execute function proteger_importacao_linhas();

create or replace function proteger_importacoes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status <> 'previa' then
    raise exception 'O lote % (%) é prova de origem e não pode ser apagado.', old.id, old.status
      using errcode = 'P0001', hint = 'Trilha de auditoria: ver supabase/migration-06-trilha-imutavel.sql';
  end if;
  return old;
end;
$$;

drop trigger if exists importacoes_protegidas on importacoes;
create trigger importacoes_protegidas
  before delete on importacoes
  for each row execute function proteger_importacoes();
