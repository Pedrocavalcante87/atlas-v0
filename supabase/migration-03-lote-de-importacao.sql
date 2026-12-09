-- Atlas — Migration 03: lote de importação e origem de cada título
--
-- Rode este arquivo no SQL Editor do Supabase, DEPOIS da migration-02.
-- Seguro de rodar mais de uma vez. Não apaga nem altera nenhum dado existente.
--
-- POR QUÊ (PLANEJAMENTO.md §5.4 e §9/#6)
-- Até aqui a importação não deixava rastro: um título não sabia de que arquivo
-- veio, e não havia como desfazer uma importação errada — o único "desfazer"
-- era apagar tudo. E a confirmação recebia de volta do NAVEGADOR as linhas que
-- a prévia tinha lido, então o servidor gravava o que o navegador mandasse
-- (revalidado linha a linha, mas ainda assim vindo de fora).
--
-- Agora:
--   1. A prévia grava o que leu num LOTE (`importacoes` + `importacao_linhas`).
--      Nada entra em `clientes` nem em `titulos` nessa hora.
--   2. A confirmação recebe só o id do lote e lê as linhas do banco.
--   3. Todo título importado nasce com `importacao_id` e `importacao_linha`:
--      dá para dizer de onde veio cada número, e é a base do desfazer.
--
-- As linhas encenadas são apagadas quando o lote é confirmado, e uma prévia
-- abandonada é apagada na próxima análise depois de 24 horas — elas têm nome e
-- telefone, e não há motivo para guardá-los fora de `clientes`.

create table if not exists importacoes (
  id             uuid primary key default gen_random_uuid(),
  -- previa       = analisada, esperando confirmação
  -- confirmando  = uma confirmação está gravando agora
  -- confirmada   = gravada
  -- interrompida = a confirmação parou no meio (rede ou banco); pode ser
  --                confirmada de novo, porque a gravação é idempotente
  status         text not null default 'previa'
                   check (status in ('previa', 'confirmando', 'confirmada', 'interrompida')),
  arquivo_nome   text,
  total_linhas   integer not null,
  linhas_validas integer not null,
  -- Como o arquivo foi lido: colunas reconhecidas, convenção de valor, ordem
  -- de data. É a "versão do mapeamento" do §9/#6.
  leitura        jsonb not null,
  criado_em      timestamptz not null default now(),
  confirmada_em  timestamptz
);

create table if not exists importacao_linhas (
  id              uuid primary key default gen_random_uuid(),
  importacao_id   uuid not null references importacoes(id) on delete cascade,
  linha           integer not null,
  nome            text not null,
  telefone        text not null,
  valor           numeric not null,
  data_vencimento date not null,
  unique (importacao_id, linha)
);

create index if not exists idx_importacoes_status_criado
  on importacoes (status, criado_em);

-- Origem do título. Nula para o que foi importado antes desta migration e para
-- o que vier por outro caminho. `on delete set null`: apagar o registro de um
-- lote nunca apaga dinheiro.
alter table titulos add column if not exists importacao_id uuid
  references importacoes(id) on delete set null;
alter table titulos add column if not exists importacao_linha integer;

create index if not exists idx_titulos_importacao_id
  on titulos (importacao_id) where importacao_id is not null;

-- As tabelas novas seguem o mesmo modelo das outras (ver rls.sql): RLS ligado,
-- nenhuma política. Sem isto, as linhas encenadas — nome e telefone — ficariam
-- legíveis pela chave anônima, que é pública no navegador.
alter table importacoes       enable row level security;
alter table importacao_linhas enable row level security;
