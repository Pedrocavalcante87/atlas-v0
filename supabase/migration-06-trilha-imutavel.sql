-- Atlas — Migration 06: a trilha de auditoria não se apaga
--
-- Rode este arquivo no SQL Editor do Supabase, DEPOIS da migration-05, e
-- ANTES de usar a versão do Atlas que o acompanha. Seguro de rodar mais de uma
-- vez. Não apaga nem altera nenhum dado existente.
--
-- POR QUÊ (PLANEJAMENTO.md, "Trilha de auditoria da cobrança", Etapa 3)
-- A trilha só serve de prova se quem tem acesso ao Atlas não puder apagá-la.
-- Até aqui, "Limpar tudo" e "Limpar títulos pagos" apagavam `interacoes`, e
-- apagar um título levava as interações dele junto (`on delete cascade`).
-- Decisão do usuário em 2026-12-15: "Limpar tudo" não apaga a trilha.
--
-- O QUE MUDA
--   1. interacoes.titulo_id passa a `on delete set null`: apagar um título
--      (ou um cliente) deixa o histórico de cobrança dele no banco. A
--      fotografia do envio (migration-05) diz para quem e de quanto era.
--   2. interacoes é somente inserção. Um gatilho recusa DELETE e só aceita
--      dois UPDATEs, os únicos que o sistema faz:
--        * marcar o resultado de uma interação que ainda não tinha
--          (resultado nulo → preenchido, junto com resultado_em);
--        * o `set null` do item 1, quando o título é apagado.
--   3. importacao_linhas de lote que já saiu da prévia não pode ser apagada
--      nem alterada; o lote (`importacoes`) só pode ser apagado em 'previa'
--      — a limpeza de prévias de 24h e o descarte de lote incompleto
--      continuam funcionando.
--
-- O QUE ISTO NÃO PROTEGE: quem tem acesso de dono ao banco (o SQL Editor do
-- Supabase) pode desligar o gatilho. Contra isso nada na aplicação protege. O
-- gatilho protege contra a aplicação e contra quem só tem a senha do Atlas.
-- Um expurgo por prazo de retenção (LGPD), quando for decidido, terá de ser
-- uma migration própria — de propósito: apagar a trilha vira um ato
-- deliberado, não um clique.

-- 1. Apagar título não apaga histórico.
do $$
declare v_nome text;
begin
  select conname into v_nome
  from pg_constraint
  where conrelid = 'interacoes'::regclass and contype = 'f'
    and confrelid = 'titulos'::regclass;
  if v_nome is not null then
    execute format('alter table interacoes drop constraint %I', v_nome);
  end if;
  alter table interacoes add constraint interacoes_titulo_id_fkey
    foreign key (titulo_id) references titulos(id) on delete set null;
end $$;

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
