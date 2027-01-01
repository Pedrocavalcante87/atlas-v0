-- Atlas — Migration 07: um título NÃO PAGO por (cliente, valor, vencimento)
--
-- ⚠️ ESTA MIGRATION PODE APAGAR LINHAS DE `titulos`. Rode antes, sozinho, o
-- DIAGNÓSTICO abaixo.
--
-- ⚠️ PUBLIQUE O CÓDIGO QUE A ACOMPANHA ANTES DE RODAR. A versão anterior da
-- aplicação só conhece título `aberto`: com este índice, uma linha igual a um
-- título em promessa faria o lote inteiro ser relatado como não gravado. O
-- código novo sem este índice funciona; só não tem a garantia sob importações
-- simultâneas.
--
-- Rode no SQL Editor do Supabase, depois da migration-06. Seguro de rodar mais
-- de uma vez. Tudo numa transação: se falhar, nada muda.
--
-- POR QUÊ
-- O índice da migration-02 só cobria `status = 'aberto'`. Um título em promessa
-- ou sem resposta ficava invisível para a importação, e reimportar a planilha
-- criava uma segunda cobrança, aberta, da mesma dívida: o cliente voltava para
-- a fila no meio da promessa e o total em aberto contava em dobro (reproduzido
-- em 2026-12-31).
--
-- O QUE É APAGADO
-- Só a cópia que continua exatamente como a importação a deixou: `aberto`, sem
-- nenhuma interação, e havendo outro título não pago igual, que fica. Nunca um
-- título pago, em promessa, sem resposta ou com histórico.
--
-- SE FALHAR COM "could not create unique index"
-- Há duas cópias com histórico próprio. A migration não escolhe entre elas:
-- `interacoes` é somente inserção (migration-06), então o histórico não pode ser
-- transferido. Use o diagnóstico para ver quais são e decida caso a caso.

-- ---------------------------------------------------------------------------
-- DIAGNÓSTICO (só leitura) — rode sozinho antes. Sem linhas = nada a apagar.
-- ---------------------------------------------------------------------------
-- select c.nome, t.valor, t.data_vencimento, count(*) as copias,
--        array_agg(t.status order by t.criado_em) as status,
--        array_agg((select count(*) from interacoes i where i.titulo_id = t.id)
--                  order by t.criado_em) as interacoes
--   from titulos t join clientes c on c.id = t.cliente_id
--  where t.status <> 'pago'
--  group by c.id, c.nome, t.valor, t.data_vencimento
-- having count(*) > 1
--  order by c.nome;

begin;

-- Depois da migration-08 este arquivo não serve mais: ele compara só cliente,
-- valor e vencimento, e apagaria títulos de notas diferentes.
do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'titulos' and column_name = 'numero_nota') then
    raise exception 'A migration-08 já foi aplicada neste banco. Não rode este arquivo: ele apagaria títulos de notas diferentes.';
  end if;
end $$;

-- Ninguém grava título entre a limpeza e a criação do índice.
lock table titulos in share row exclusive mode;
with r as (
  select t.id, t.status,
         exists (select 1 from interacoes i where i.titulo_id = t.id) as tem_historico,
         row_number() over (
           partition by t.cliente_id, t.valor, t.data_vencimento
           order by (t.status <> 'aberto' or exists (select 1 from interacoes i where i.titulo_id = t.id)) desc,
                    t.criado_em asc nulls last, t.id) as pos
    from titulos t
   where t.status <> 'pago' and t.cliente_id is not null
)
delete from titulos t using r
 where t.id = r.id and r.pos > 1 and r.status = 'aberto' and not r.tem_historico;
create unique index if not exists idx_titulos_nao_pago_unico
  on titulos (cliente_id, valor, data_vencimento) where status <> 'pago';
drop index if exists idx_titulos_aberto_unico;

comment on index idx_titulos_nao_pago_unico is
  'Impede dois títulos não pagos idênticos para o mesmo cliente. A checagem de duplicata da importação depende desta garantia sob concorrência.';

commit;
