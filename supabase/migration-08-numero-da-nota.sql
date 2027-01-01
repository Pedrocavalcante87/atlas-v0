-- Atlas — Migration 08: número da nota no título
--
-- Não apaga nada. Rode no SQL Editor do Supabase, depois da migration-07 e
-- ANTES de usar a versão do Atlas que a acompanha: sem ela, analisar uma
-- planilha responde com a instrução de rodar este arquivo. A versão anterior do
-- Atlas continua funcionando com ela aplicada. Seguro de rodar mais de uma vez.
-- Tudo numa transação: se falhar, nada muda.
--
-- POR QUÊ
-- Duas notas do mesmo cliente, com o mesmo valor e o mesmo vencimento, contavam
-- como um título só, e uma delas deixava de ser cobrada. O número da nota entra
-- na identidade do título e as separa.
--
-- TÍTULOS QUE JÁ EXISTEM
-- Ficam com o número vazio, e vazio conta como um valor: continua valendo no
-- máximo um título não pago sem nota por (cliente, valor, vencimento). A próxima
-- importação que trouxer o número o anota no título (`completar_notas`) em vez
-- de criar uma segunda cobrança.

begin;

-- As migrations 02 e 07 protegem por (cliente, valor, vencimento). Sem nenhuma
-- delas pode haver cópias, e criar o índice aqui falharia sem dizer o porquê.
do $$ begin
  if to_regclass('public.idx_titulos_nao_pago_unico') is null
     and to_regclass('public.idx_titulos_cobranca_unica') is null then
    raise exception 'Rode antes supabase/migration-07-titulo-nao-pago-unico.sql: o índice dela não existe neste banco.';
  end if;
end $$;

alter table titulos           add column if not exists numero_nota text;
alter table importacao_linhas add column if not exists numero_nota text;

create unique index if not exists idx_titulos_cobranca_unica
  on titulos (cliente_id, valor, data_vencimento, coalesce(numero_nota, ''))
  where status <> 'pago';
drop index if exists idx_titulos_nao_pago_unico;

comment on index idx_titulos_cobranca_unica is
  'Impede dois títulos não pagos idênticos (cliente, valor, vencimento e número da nota). A checagem de duplicata da importação depende desta garantia sob concorrência.';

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

-- O PostgREST guarda o schema em memória; isto o faz enxergar as colunas já.
notify pgrst, 'reload schema';

commit;

-- CONFERÊNCIA (só leitura): deve devolver uma linha, idx_titulos_cobranca_unica.
-- select indexname from pg_indexes
--  where tablename = 'titulos' and indexname like 'idx_titulos_%unic%';
