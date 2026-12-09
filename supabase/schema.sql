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
  importacao_linha integer
);

create table if not exists interacoes (
  id               uuid primary key default gen_random_uuid(),
  titulo_id        uuid references titulos(id) on delete cascade,
  mensagem_enviada text,
  data_envio       timestamp default now(),
  resultado        text
);

-- Índices para as queries principais
create index if not exists idx_titulos_status       on titulos(status);
create index if not exists idx_titulos_cliente_id   on titulos(cliente_id);
create index if not exists idx_interacoes_titulo_id on interacoes(titulo_id);

-- Apuração de receita recuperada (soma de 'pago' numa janela de tempo)
create index if not exists idx_titulos_resolvido_em on titulos(resolvido_em)
  where resolvido_em is not null;

-- No máximo UM título em aberto por (cliente, valor, vencimento).
--
-- A importação de CSV sempre tratou essa tripla como identidade de um título em
-- aberto, mas a regra vivia só na aplicação, entre uma consulta e um insert —
-- e verificar-antes-de-escrever não é atômico fora do banco. Sem este índice,
-- duas importações simultâneas do mesmo arquivo gravam a mesma cobrança duas
-- vezes (medido: 40 linhas viraram 80 títulos, com as duas respostas dizendo
-- "0 duplicatas").
--
-- O recorte `status = 'aberto'` é deliberado: um título PAGO com os mesmos
-- valores não bloqueia uma cobrança nova. Ver supabase/migration-02 para o
-- mesmo índice em bancos que já existem.
create unique index if not exists idx_titulos_aberto_unico
  on titulos (cliente_id, valor, data_vencimento)
  where status = 'aberto';



-- Lote de importação (ver migration-03 para o porquê). A prévia grava aqui o
-- que leu; a confirmação lê daqui pelo id do lote; o título guarda a origem.
create table if not exists importacoes (
  id             uuid primary key default gen_random_uuid(),
  status         text not null default 'previa'
                   check (status in ('previa', 'confirmando', 'confirmada', 'interrompida')),
  arquivo_nome   text,
  total_linhas   integer not null,
  linhas_validas integer not null,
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

-- A referência é criada aqui, e não na definição de `titulos`, porque
-- `importacoes` ainda não existia lá. `on delete set null`: apagar o registro
-- de um lote nunca apaga dinheiro.
do $$ begin
  alter table titulos add constraint titulos_importacao_id_fkey
    foreign key (importacao_id) references importacoes(id) on delete set null;
exception when duplicate_object then null; end $$;

create index if not exists idx_titulos_importacao_id
  on titulos (importacao_id) where importacao_id is not null;
