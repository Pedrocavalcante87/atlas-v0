@AGENTS.md

# Atlas — Contexto para Claude Code

Painel de priorização de cobrança para pequenos negócios (CSV de títulos em aberto → lista
priorizada → mensagem pronta → WhatsApp manual → registro de resultado). Para o que o produto
faz, ver [README.md](README.md). Para arquitetura, módulos, fluxos de dados, duplicações e
inconsistências detalhadas, ver [ARCHITECTURE.md](ARCHITECTURE.md) — **não repita esse conteúdo
aqui, leia o documento**.

Este arquivo é sobre como atuar neste projeto especificamente, mais os fatos que uma sessão nova
precisa antes de tocar em qualquer coisa.

---

## Regras permanentes de atuação

1. **Entenda antes de alterar.** Antes de mexer em código relevante, identifique onde ele vive,
   quem o chama, quais dependências e contratos ele carrega, e que efeitos colaterais uma mudança
   pode ter. Não altere código só para descobrir como ele funciona — leia.
2. **Preserve o sistema existente.** O Atlas já existe e está em uso. Prefira mudanças
   incrementais e localizadas. Não refatore nem reorganize partes não relacionadas à tarefa pedida.
3. **Autonomia técnica.** Decisões pequenas e reversíveis não precisam de aprovação prévia —
   escolha com base em simplicidade, consistência com o que já existe, manutenibilidade, segurança
   e impacto, e prossiga.
4. **Mudanças arquiteturais exigem análise antes de código.** Se for estrutural, de alto impacto
   ou puder alterar um contrato (schema, formato de resposta de API, regra financeira), explique
   problema, evidência, alternativas, decisão e trade-offs antes de implementar.
5. **Separe fato de hipótese.** Fato = confirmado no código/config/teste/documentação. Hipótese =
   interpretação ainda não validada. Nunca apresente hipótese como se fosse fato.
6. **Não invente contexto.** Regra de negócio, requisito, comportamento de API ou intenção de
   design que não estiver no código ou na documentação não deve ser assumido — investigue ou
   sinalize a incerteza.
7. **Evite overengineering.** Sem abstrações prematuras, camadas ou dependências novas sem
   benefício concreto e imediato para a tarefa em mãos.
8. **Regras de negócio são contrato.** Antes de alterar cálculo de prioridade, categorização,
   templates de mensagem ou regra de deduplicação, veja quem consome (ver `lib/prioridade.ts` e
   `lib/templates.ts` em ARCHITECTURE.md §5). Mudança com efeito financeiro/operacional pede
   cautela extra.
9. **Segurança é requisito**, não opcional, em tudo que toca autenticação, o cookie de sessão,
   Supabase (service_role vs anon), dados de cliente/telefone, ou as rotas de importação/exclusão
   de dados. Nunca exponha secrets (ver `.env.local`, nunca commitado — está no `.gitignore`).
10. **Teste o que alterar.** A suíte cobre o domínio e a política de I/O, **não** rotas, Server
    Actions nem componentes (ver §Comandos) — rode `npm run test`, `npm run lint` e
    `npx tsc --noEmit`, e valide o fluxo manualmente via `npm run dev` quando a mudança afetar UI,
    rota ou dado. Mudança de interface se valida também **visualmente**, no desktop e em 375px
    (ver §Comandos, "Validação visual existe"). Para concorrência, indisponibilidade ou qualquer
    coisa que envolva o banco de verdade, teste unitário **não é evidência suficiente** — este
    projeto já produziu defeitos que só apareceram na reprodução real (ver §Descobertas empíricas).
11. **Revise criticamente depois de implementar.** Procure bug, regressão, edge case, duplicação
    nova, complexidade desnecessária e problema de segurança antes de considerar concluído.
12. **Respeite o escopo.** Implemente o que foi pedido. Se achar problema não relacionado,
    registre e explique o impacto em vez de consertar por conta própria dentro da mesma tarefa.
13. **Git com rastreabilidade e branches.** Nunca comece funcionalidade, correção ou refatoração
    commitando direto na `main` — crie uma branch dedicada primeiro. **Commit e push da branch de
    trabalho estão autorizados a cada evolução do sistema** (desde 2026-09-23); integrar à `main`
    continua exigindo autorização explícita. Política completa de branches, commits, push, merge e
    o que exige autorização em §Workflow Git.
14. **Documentação no lugar certo.** Fato arquitetural novo vai para `ARCHITECTURE.md`; este
    arquivo (`CLAUDE.md`) é para regra de comportamento, contexto essencial e comandos — não para
    documentação extensa de sistema.
15. **Documentação faz parte do trabalho, não vem depois dele.** Após qualquer alteração
    importante no sistema, ou ao concluir um ciclo, a documentação operacional deve ser revisada e
    atualizada **antes de considerar o ciclo encerrado**. Ver §Manutenção da documentação.

---

## Manutenção da documentação (regra permanente de processo)

> **Uma alteração importante não está encerrada enquanto a documentação afetada estiver
> desatualizada.** Documentação errada não é dívida cosmética: ela é ativamente perigosa, porque a
> próxima sessão vai confiar nela e decidir errado. Trate afirmação falsa em documento como bug.

### Quando revisar

Ao concluir um ciclo, ou após qualquer mudança que altere comportamento, contrato, schema,
garantia ou invariante. Não é preciso revisar tudo a cada commit — é preciso revisar **antes de
declarar concluído**.

### O que revisar (quando aplicável à mudança)

| Documento | Revisar quando mudou |
|---|---|
| `CLAUDE.md` | Regra de atuação, invariante, decisão em vigor, comando, descoberta empírica, o que está fora de escopo |
| `ARCHITECTURE.md` | Módulo, dependência, fluxo de dado, contrato de API, acoplamento, ponto frágil, limitação |
| `README.md` | O que o produto faz, telas, formato de CSV, **estrutura do banco**, setup, roteiro de teste, limitação do v0 |
| `PLANEJAMENTO.md` | Direção de evolução pós-v0: fase concluída/autorizada, decisão de arquitetura pretendida, hipótese que virou fato, decisão aberta que foi respondida. **Não** é descrição do sistema atual — isso é `ARCHITECTURE.md` |
| `supabase/*.sql` | Qualquer mudança de schema. Um banco NOVO só roda `schema.sql` — toda garantia criada por migration precisa existir lá também, senão instalação limpa nasce sem ela |
| Cobertura de teste | Contagem de casos e **quais áreas seguem sem cobertura** — declarar cobertura que não existe é pior do que não declarar nada |

### Precedência

**Código, schema, testes e comportamento validado têm precedência sobre documentação antiga.**
Divergiu? O documento está errado até prova em contrário — corrija o documento, não force o código
a caber nele. Se o código é que está errado, isso é um bug, e vira tarefa própria.

### O que preservar ao atualizar

- **Decisões deliberadas fora de escopo.** Elas existem para não serem reabertas a cada ciclo por
  preferência. Só saem de lá com evidência nova — e o registro deve dizer qual evidência.
- **Descobertas empíricas** que mudaram uma decisão de implementação. Custaram medição; sem
  registro, o próximo ciclo repete o experimento ou, pior, toma o caminho já descartado.
- **A separação entre os cinco tipos de afirmação**, que não podem se misturar:

  | Tipo | Significa | Como escrever |
  |---|---|---|
  | Regra de negócio | Contrato do domínio | "só `pago` é terminal" |
  | Decisão arquitetural | Escolhido entre alternativas | "decidido: X, porque Y" |
  | Implementação atual | Como está hoje, podia ser outra | "hoje a confirmação grava em lotes de 500" |
  | Limitação conhecida | Sabemos, aceitamos, por ora | "não faz W — fora de escopo por N" |
  | Hipótese não validada | Achamos, não medimos | "**hipótese**: … Como testar: …" |

  Nunca promova hipótese a fato sem medição, e diga o que foi medido quando promover.

---

## Workflow Git

Repositório real é `atlas/` (a pasta um nível acima não é um repo git). Remote `origin` →
`github.com/Pedrocavalcante87/atlas-v0`. A branch principal é `main` — não há `develop`; as demais
são branches de trabalho (liste com `git branch -a`, não confie em lista escrita aqui). Não há
CI/GitHub Actions nem branch protection configurados neste repositório (nada em
`.github/workflows/`; proteção de branch no GitHub não pôde ser verificada por falta de acesso à
API/gh CLI neste ambiente — não assuma que existe nem que não existe, confirme se for relevante
para uma decisão). A política abaixo é de **processo**, não depende de proteção técnica do GitHub
para valer.

O histórico anterior a esta política foi construído direto na `main` e **não deve ser reescrito,
reorganizado ou "corrigido"** por causa disso — a política vale a partir de agora, para trabalho
novo.

### Regras obrigatórias

- **Nunca inicie trabalho novo (feature, fix, refactor) commitando direto na `main`.** Sempre crie
  uma branch dedicada antes do primeiro commit da tarefa.
- **Antes de iniciar qualquer trabalho**, rode `git status` e `git branch --show-current` para
  confirmar em que branch está, se o working tree está limpo, e a relação com `origin` (ahead/behind
  — `git fetch` primeiro se precisar confirmar). Não assuma o estado a partir de memória de uma
  sessão anterior.
- **Antes de criar uma branch nova**, confirme que a branch-base (normalmente `main`) está limpa e
  atualizada com `origin` (`git checkout main && git pull` antes de `git checkout -b ...`). Se
  houver alterações locais não commitadas que não pertencem à tarefa nova, **não as descarte** —
  avise o usuário e pergunte como proceder (stash, commit separado, etc.) antes de ramificar.
- **Nomenclatura de branch por tipo de trabalho**, a partir da `main`:
  - `feature/<slug>` — nova funcionalidade
  - `fix/<slug>` — correção de bug
  - `refactor/<slug>` — refatoração sem mudança de comportamento
  - `hotfix/<slug>` — correção urgente (bug ativo afetando uso real), só quando a urgência for real;
    caso contrário use `fix/*`
- **Commits pequenos, coerentes e semanticamente relacionados a uma única mudança lógica.** Não
  misture feature + fix + refactor não relacionados no mesmo commit. Se a tarefa naturalmente gerar
  mudanças de tipos diferentes, separe em commits (ou branches) distintos e explique por quê.
- **Antes de cada commit**, revise `git status`/`git diff` (staged e unstaged) e confirme que só
  entram mudanças relacionadas à tarefa. Não use `git add -A`/`git add .` sem olhar o que está
  sendo incluído.
- **Commit e push da branch de trabalho estão autorizados, sem pedir, a cada evolução do
  sistema.** Autorização permanente dada pelo usuário em 2026-09-23 ("você tem autorização de
  fazer commit e push a cada evolução do sistema"). Até então cada commit e cada push exigiam
  pedido explícito. Na prática:
  - Commite ao fechar cada mudança lógica, sempre na branch dedicada — nunca direto na `main`.
  - Faça push da branch (`git push -u origin <branch>`) ao concluir a evolução, **depois** de as
    verificações passarem: `npm run test`, `npm run lint`, `npx tsc --noEmit`, `npm run build` e,
    se a mudança mexe em interface, a validação visual (ver §Comandos). Branch com verificação
    falhando não sobe.
  - Depois do push o histórico da branch é público: correção vira commit novo, nunca reescrita.
  - Ao terminar, informe a branch, os commits e o link de pull request que o push imprime
    (`pull/new/<branch>`) — este ambiente não tem `gh` para abrir o PR.
  - A autorização **não cobre** integrar à `main` nem as operações da lista "Exige autorização
    explícita" abaixo.
- **Antes de sugerir ou abrir um merge para `main`**, rode as verificações que existem hoje no
  projeto — `npm run lint`, `npx tsc --noEmit` — e valide manualmente via `npm run dev` quando a
  mudança afeta UI ou dado (a suíte cobre só o domínio, ver §Comandos). Reporte o resultado dessas
  checagens ao usuário antes do merge, não depois.
- **Nunca faça merge para `main`, nem push direto para a `main`, sem autorização explícita do
  usuário para aquela ação específica** — merge local (`git merge`) ou via Pull Request no GitHub,
  o que o usuário preferir no momento. Push de branch de trabalho está autorizado (item acima).
- **Nunca use `git reset --hard`, `git push --force`/`--force-with-lease`, rebase que reescreve
  commits já publicados, `git branch -D`, `git push origin --delete`, ou qualquer operação que
  apague/reescreva histórico** sem autorização explícita do usuário para aquela operação específica.
- **Mantenha rastreabilidade tarefa → branch → commit**: nome da branch deve refletir a tarefa,
  mensagens de commit devem descrever o quê (e o porquê quando não for óbvio). Ao final de uma
  tarefa, informe ao usuário qual branch e quais commits foram gerados.

### Comportamentos recomendados (aplicar quando fizer sentido)

- Branches curtas — mergeie ou descarte rápido para não divergir muito da `main`.
- Depois de um merge confirmado pelo usuário, sugerir apagar a branch local correspondente (sem
  forçar, e só depois da confirmação de que o merge foi feito).
- Para mudança trivial e de risco desprezível (ex.: typo em comentário, ajuste de string), pode
  perguntar ao usuário se prefere pular a branch dedicada — mas o padrão é sempre criar branch.
- Ao avaliar se algo é `hotfix/*`, checar se é de fato um bug ativo afetando uso real antes de usar
  esse prefixo em vez de `fix/*`.

### Exige autorização explícita do usuário (parar e perguntar)

- Merge para `main`, por qualquer método (fast-forward, merge commit, squash) — local ou via PR.
- Push para `main`. (Push de branch de trabalho deixou de precisar de pedido em 2026-09-23 — ver
  §Regras obrigatórias.)
- `git reset --hard`, `git push --force`/`--force-with-lease`, rebase de commits já publicados,
  `git branch -D`, `git push origin --delete`, ou remoção de branch/tag.
- Descartar alterações não commitadas fora do escopo estrito da tarefa (`git checkout -- .`,
  `git restore`, `git clean -f`).

---

## Stack (confirmado em `package.json`)

| Camada | Tecnologia | Versão |
|---|---|---|
| Framework | Next.js — **App Router** | 16.2.12 |
| UI | React | 19.2.4 |
| Estilo | Tailwind CSS | v4 (via `@tailwindcss/postcss`, `@import "tailwindcss"` em `globals.css`) |
| Linguagem | TypeScript | ^5, `strict: true` |
| Banco | Supabase (Postgres gerenciado) | `@supabase/supabase-js` ^2.110.9 |
| Parse de CSV | PapaParse | ^5.5.4 |
| Lint | ESLint | ^9, `eslint-config-next` |
| Testes | Vitest | ^4 — 679 casos em `lib/`; rotas, Server Actions e componentes sem cobertura |

### ⚠️ Next.js 16 tem breaking changes reais neste projeto — não confie no seu treino

O `AGENTS.md` (importado no topo deste arquivo) avisa que esta versão do Next.js difere do que
está no seu conhecimento de treino. Isso **já se manifestou no código real**: o middleware de
autenticação está em `src/proxy.ts`, não `src/middleware.ts` — no Next 16 o antigo "Middleware"
foi renomeado para "Proxy" (confirmado em
`node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md`). Antes de escrever qualquer
código que dependa de uma convenção do Next.js, confira `node_modules/next/dist/docs/`.

---

## Comandos

```bash
npm run dev     # servidor de desenvolvimento (localhost:3000)
npm run build   # build de produção
npm run start   # serve o build de produção
npm run lint    # ESLint
npm run test    # vitest — 679 casos, todos em src/lib/
```

**O que tem cobertura** (`src/lib/*.test.ts`, 679 casos): `prioridade.ts` (score, categorização,
reentrada), `csv-import.ts` (parsing, validação, planejamento do lote, deduplicação),
`arquivo-csv.ts` + `leitura-planilha.ts` (63 planilhas bagunçadas em `leitura-planilha.casos.ts`:
nenhuma lida errado sem aviso), `situacao.ts` (pago, cancelado, parcial, texto desconhecido),
`recuperacao.ts` (apuração), `supabase-io.ts` (classificação de falha, paginação por cursor),
`importacao.ts` (máquina de estados de conflito), número da nota (`numero-da-nota.test.ts`: escrita única, plano com nota, corrida pelo título antigo), `mapeamento.ts` (validação do mapeamento
escolhido, assinatura do cabeçalho, telefones que juntam nomes), `desfazer-importacao.ts` (o que sai
e o que fica, relatório da função lido sem inventar número), `sessao.ts` (assinatura, expiração e recusa de
cookie forjado), `rate-limit.ts` (janela, reinício e expurgo de entradas velhas), `credenciais.ts`
(normalização de e-mail e derivação do segredo de sessão), `resposta-http.ts` (como o navegador
lê a resposta de uma rota: sessão expirada, queda de rede, corpo que não é JSON), `format.ts`
(plural, datas sem fuso, `timestamp` do banco lido como UTC, rótulo de vencimento), `fuso.ts` (hoje na empresa com o servidor em outro fuso, início do dia, mensagem "vence hoje"), `contato.ts`
(último contato por cliente, o rótulo "hoje às 10:32" e o de retorno à fila), `linha-do-tempo.ts`
(de onde veio cada título: lote, mapeamento, leitura, linha original, envios, cálculo de hoje e o que o Atlas não registrou)
`fotografia.ts` (o que o clique em "Enviar" grava: destino, cálculo do momento, versão da regra)
`resumo-do-dia.ts` (os números do topo da lista do dia: vencidos, vencem hoje, a vencer, em aberto),
`nivel-de-prioridade.ts` (crítica, alta, média e baixa: o terço do topo, empate, vencido nunca no nível de quem não venceu),
`ordem-em-uso.ts` (a ordem da tela com linha aberta: ninguém some nem repete)
`carteira.ts` (em aberto por vencimento e por cliente, com as partes somando o total),
`evolucao-da-carteira.ts` (saldo por dia, desde quando dá para provar, último dia igual ao indicador),
`cobrancas-por-dia.ts` (clientes cobrados por dia, da trilha), `contagem.ts` (o número animado termina
no valor exato) , `grafico.ts` (eixo, posições e a curva que não inventa saldo) e `filtro-da-fila.ts` (os recortes da lista).

`como-chamar.ts` (pessoa ou empresa, e a mensagem com o nome certo), `lista-aos-poucos.ts` (quantos
clientes desenhar, sem esconder o próximo), `limites-da-importacao.ts` (linhas e tamanho, com o mesmo
texto em `/testar`), `ensaio.ts` (planilha lida e priorizada sem banco, resumo sem dado de cliente).

**Validação visual existe**, fora da suíte: não há teste de componente, mas a interface pode ser
exercitada num navegador real (Edge headless controlado por `puppeteer-core` instalado fora do
projeto). Mudança de UI se valida assim — captura em desktop e em 375px, e o fluxo clicado —, não
só com `tsc` e lint. Ao validar, **não grave dado de verdade**: nada de marcar pago, confirmar
importação ou limpar dados; se precisar gravar para ver um fluxo, use um cliente de teste e diga
qual e o que mudou.

**O que NÃO tem cobertura, e precisa de verificação manual**: rotas de API, Server Actions,
componentes React, o encadeamento HTTP entre UI e backend, comportamento sob dependência
indisponível, e concorrência real contra o Postgres. Para essas partes a verificação é
`npm run lint` + `npx tsc --noEmit` (sem script próprio) + `npm run dev`.

Não declare cobertura que não existe: afirmar que algo está testado quando não está é pior do que
admitir a lacuna.

---

## Estrutura (visão rápida — detalhes em ARCHITECTURE.md)

```
src/
├── app/             # rotas (App Router) + API routes em app/api/*/route.ts; na raiz,
│                    #   loading, error, not-found e icon.svg
├── components/       # componentes de UI ('use client' onde há interação)
│   ├── ui/             # primitivas: Pagina, CabecalhoPagina, Painel, Aviso, KpiCard, Badge, Placa,
│   │                   #   Botao (+ estiloBotao), BotaoIcone, Icone
│   │                   #   AnimatedNumber/AnimatedCurrency/AnimatedPercent, Seletor, Barra
│   ├── CobrarHoje.tsx    # a abertura: quanto cobrar hoje e progresso do dia
│   ├── DivisaoPorPrazo.tsx, RecorteDaFila.tsx # o total por prazo e o filtro que ele aciona
│   ├── graficos/         # linhas e colunas em SVG/HTML, dica, estado vazio (sem biblioteca)
│   ├── FilaCobranca.tsx  # a fila do dia como tabela, com filtro e busca por cliente
│   ├── EvolucaoDaCarteira.tsx, DistribuicaoDosVencimentos.tsx, GraficoRecuperado.tsx # gráficos da home
│   ├── HistoricoDeCobrancas.tsx, MaioresDevedores.tsx, AtividadeRecente.tsx # apoio, abaixo da fila
│   ├── ClienteLinha.tsx  # uma linha = um cliente; expande para os títulos
│   ├── TelefonesEscolhidos.tsx # células com dois telefones e qual foi usado (importação e /testar)
│   ├── Avisos.tsx      # avisos flutuantes (provedor no layout, `useAvisos`)
│   └── Marca.tsx       # símbolo + wordmark
├── lib/
│   ├── prioridade.ts   # domínio puro: urgência, score, fila do dia, agrupamento
│   ├── templates.ts    # domínio puro: texto das mensagens
│   ├── csv-import.ts   # domínio puro: parsing, validação, planejamento do lote
│   ├── arquivo-csv.ts  # domínio puro: bytes → grade de células, ou o motivo de não abrir
│   ├── situacao.ts     # domínio puro: o título ainda é devido? (colunas de situação e pagamento)
│   ├── ensaio.ts       # domínio puro: a planilha lida e priorizada sem banco, no navegador (/testar)
│   ├── leitura-planilha.ts # domínio puro: grade → linhas lidas, ignoradas, fora ou perguntas
│   ├── format.ts       # exibição pura: moeda, plural, datas, `instanteDoBanco`, rótulo de vencimento
│   ├── fuso.ts         # domínio puro: que dia é hoje na empresa (NEXT_PUBLIC_APP_FUSO), conta de dias
│   ├── contato.ts      # exibição pura: último contato por cliente e "hoje às 10:32"
│   ├── linha-do-tempo.ts # domínio puro: "de onde veio isto" de um título, com fontes e lacunas
│   ├── fotografia.ts   # domínio puro: o que o envio grava (destino, cálculo, REGRA_VERSAO) + link wa.me
│   ├── nivel-de-prioridade.ts # exibição pura: crítica/alta/média/baixa, pela situação e pela fila de hoje
│   ├── ordem-em-uso.ts # exibição pura: a ordem da tela enquanto há linha aberta
│   ├── resumo-do-dia.ts # domínio puro: os números da FILA de hoje (faixa e cards)
│   ├── carteira.ts     # domínio puro: tudo o que está em aberto, por vencimento e por cliente
│   ├── evolucao-da-carteira.ts # domínio puro: saldo por dia, só nos dias que dá para provar
│   ├── cobrancas-por-dia.ts # domínio puro: clientes cobrados por dia, da trilha
│   ├── filtro-da-fila.ts # domínio puro: quem aparece em cada recorte da lista
│   ├── lista-aos-poucos.ts # exibição pura: quantos clientes da fila desenhar por vez
│   ├── como-chamar.ts  # domínio puro: primeiro nome para pessoa, nome inteiro para empresa
│   ├── limites-da-importacao.ts # domínio puro: máximo de linhas e MB, e o texto da recusa
│   ├── contagem.ts, grafico.ts # exibição pura: quadros do número animado, geometria dos gráficos
│   ├── importacao.ts   # gravação do lote (conflito/conciliação) — I/O injetado, sem importar supabase
│   ├── lote-importacao.ts # domínio puro do lote: id, prazo da prévia, por que não dá para confirmar
│   ├── mapeamento.ts   # domínio puro: qual coluna é qual, memória por cabeçalho, fusão por telefone
│   ├── desfazer-importacao.ts # domínio puro: o que desfazer tira e o que preserva, relatório da função
│   ├── recuperacao.ts  # misto: apuração pura + uma leitura
│   ├── supabase-io.ts  # POLÍTICA de I/O: prazo, classificação de falha, paginação
│   ├── supabase.ts     # client Supabase (service_role, servidor-only)
│   ├── sessao.ts       # domínio puro: assina/valida o cookie de sessão (HMAC + expiração)
│   ├── credenciais.ts  # e-mail + senha do ambiente e o segredo derivado das duas
│   ├── rate-limit.ts   # domínio puro: janela de tentativas por chave, com expurgo
│   ├── resposta-http.ts # navegador: lê resposta de API — sessão expirada, rede, corpo inválido
│   └── *.test.ts       # vitest (npm run test)
├── actions/          # Server Actions ('use server')
├── types/            # tipos TS compartilhados
├── proxy.ts          # middleware de autenticação (ver aviso acima sobre Next 16)
supabase/
├── schema.sql                            # DDL de banco NOVO — rodar primeiro
├── rls.sql                               # habilita RLS sem políticas — rodar depois do schema
├── migration-01-ciclo-operacional.sql    # silenciado_ate / resolvido_em (banco existente)
├── migration-02-titulo-aberto-unico.sql  # índice único de título em aberto (banco existente)
├── migration-03-lote-de-importacao.sql   # lote de importação + origem do título (banco existente)
├── migration-04-desfazer-importacao.sql  # função desfazer_importacao + status 'desfeita' (banco existente)
├── migration-05-trilha-de-auditoria.sql  # fotografia do envio, linha original, hora do resultado (banco existente)
├── migration-06-trilha-imutavel.sql      # interacoes somente inserção, lote/linha confirmados não se apagam
├── migration-07-titulo-nao-pago-unico.sql # índice único de título não pago (rodar DEPOIS de publicar o código)
└── migration-08-numero-da-nota.sql       # número da nota na identidade do título (rodar ANTES de publicar o código)
```

Não existe camada de repositório/DAO: quem precisa de dado monta a query com `lib/supabase.ts`
direto, de Server Component, Server Action ou API route. **Mas a chamada passa por
`lib/supabase-io.ts`** (`ler`/`lerPaginado`/`gravar`), que carrega a política de prazo, falha e
paginação. Os dois juntos são o padrão real do projeto — não introduza repositório/DAO.

---

## Convenções observadas no código existente

- **Nomenclatura de domínio em português** (`cliente`, `titulo`, `interacao`, `dias_atraso`,
  `vencimento`) mesmo com identificadores de código em `camelCase`. Preserve — é o vocabulário do
  domínio, não uma inconsistência a "corrigir".
- **Comentários explicam o porquê, não o quê** (ver `lib/prioridade.ts`, `lib/templates.ts`,
  `actions/index.ts`). Ex.: por que a mensagem é consolidada por cliente, por que a checagem de
  duplicata é refeita na confirmação do CSV. Siga esse estilo — comentário só quando há uma razão
  não óbvia por trás da linha.
- **Server Components fazem query direta ao Supabase** é o padrão majoritário para leitura
  (`app/page.tsx`, `app/clientes/[id]/page.tsx`). `app/dados/page.tsx` é a única exceção (Client
  Component + `fetch` para API route) — não é o padrão a copiar sem motivo.
- **Mutação mistura Server Actions e API routes** sem critério documentado: ações da lista do dia
  usam Server Actions (`actions/index.ts`); importação de CSV e limpeza de dados usam API routes
  chamadas via `fetch` no client. Registrado como inconsistência real em ARCHITECTURE.md §8 — não
  tente unificar sem que a tarefa peça isso.
- **Tailwind inline com TOKENS SEMÂNTICOS, nunca cor literal.** Use `bg-superficie`,
  `border-borda`, `text-texto-suave`, `bg-marca-700` — **não** `bg-white`, `border-slate-200`,
  `text-gray-500`. Os tokens vivem em `@theme` no `src/app/globals.css`; é o que permite mudar a
  identidade, acrescentar tema escuro ou introduzir um segundo domínio editando um arquivo em vez
  de caçar classe em quinze. A paleta `slate`/`blue`/`emerald` do Tailwind **saiu do código** —
  reintroduzi-la quebra o sistema em silêncio, porque a cor continua funcionando e só a
  consistência morre.
- **A cor do domínio é gramática, não estética — e é uma ESCALA de urgência, a mesma em toda
  tela.** `risco` = atraso longo (mais de 7 dias), `atencao` (laranja) = atraso leve (1 a 7 dias) **e
  vence hoje**, `breve` (amarelo) = vence nos próximos 3 dias, neutro = vence depois disso ou estado
  sem urgência própria (promessa, sem resposta), `marca` = pago/recuperado. Fora da escala, `aberto`
  (azul) = dívida total, sem dizer se está atrasada; não é verde porque verde é dinheiro que entrou.
  Fora da fila, `risco` é erro que impede a operação e `atencao` é cuidado (duplicata, prévia
  ainda não gravada). O usuário lê a fila por cor antes de ler o texto. Os tons são dessaturados
  de propósito: vermelho vivo numa lista inteira de inadimplentes vira ruído e para de significar
  urgência. `tomDoPrazo` e `TOM_DO_NIVEL` (`components/ui/Badge.tsx`) são a fonte única da tradução
  domínio → cor. (Até 2027-01-01 o que vence em breve era neutro; o amarelo entrou a pedido do
  usuário, com referência.) Número verde em "R$ 0,00" não: zero não é conquista.
- **Crítica, Alta, Média e Baixa são só exibição** (`lib/nivel-de-prioridade.ts`): vencido é Crítica (o
  terço de maior `dias × valor` entre os vencidos de hoje) ou Alta, vence hoje é Média, a vencer é Baixa.
  Situações diferentes nunca dividem nível (pedido do usuário). Num filtro, prazo e nível da linha são os
  dos títulos do recorte (`prazoNoRecorte`), com o atraso maior do cliente ao lado.
  É comparação dentro da fila, não corte em reais. Não muda ordem, mensagem nem `REGRA_VERSAO`, e é
  calculada sobre a fila inteira, antes de filtro e busca.
- **`texto-fraco` passa no contraste AA** (5,00:1 sobre branco, 4,62:1 sobre `linha-hover`), mas
  **não sobre `superficie-afundada`** (4,42:1). Texto pequeno colorido usa o degrau 700: o
  `atencao-600` fica em 4,03:1 sobre o `atencao-100`. Cor nova de texto se mede antes de entrar — o valor anterior do
  token media 2,55:1 e reprovava em trinta e um lugares.
- **Verde é a marca E significa "pago" — não é colisão.** O Atlas existe para recuperar dinheiro,
  então marca e sucesso são a mesma ideia; o contexto desambigua (badge verde = pago, botão verde
  = ação primária). Não crie um segundo verde para "resolver" isso.
- **Forma: painel branco com raio de 22px (`rounded-lg`), borda de 1px quase invisível e sombra leve
  (`shadow-painel`); campo e item de menu com 12px (`rounded-md`); botão, etiqueta, filtro e placa de
  ícone redondos (`rounded-full`).** Três alturas: `painel` (parado), `elevada` (indicador sob o cursor)
  e `flutuante` (aviso). Não se inventa uma quarta.
- **Peso de letra: `font-medium` é o mais forte, `font-normal` é o resto.** Hierarquia vem de tamanho e
  espaço. `font-semibold` e `font-bold` saíram em 2027-01-01, na rodada de refino que o usuário pediu
  citando a Clerio (minimalismo, transições suaves, muita interação). Ela é inspiração, não modelo.
- **Um degradê só no produto**: o véu de esmeralda no alto da página (`body`, `globals.css`).
  `texto-fraco` não passa no contraste sobre ele (4,15:1); ali use `texto-suave` (5,20:1).
  **Exceção única: o cartão do login** (`rounded-cartao` + `shadow-cartao`, pedido em 2026-12-15),
  que está sozinho na tela, sem dado ao lado. Não reaproveite esses dois tokens dentro do painel.
- **A casca é verde-escura** (`casca`): barra lateral a partir de `lg`, barra no topo abaixo disso.
  Dentro da página há um bloco escuro só (`faixa`): o progresso do dia, ou a fila vazia no lugar dele.
  Bloco escuro leva `data-escuro`, que clareia o contorno de foco.
- **Card de indicador é branco, com a cor só na placa do ícone e o valor em destaque.** Zero apaga o
  número (`zerado`); apuração que falhou é "—". Na segunda rodada (2027-01-01) o cartão inteiro era
  tingido; o usuário pediu em seguida que a cor indicasse o estado sem dominar. Só é clicável o card com
  `acao` (`AbrirNaLista`), e a seta no canto é o que diz isso; os outros só informam.
- **Valor do dia leva à lista** (`components/RecorteDaFila.tsx`): clicar numa parte do total ou em
  Vencidos, Vencem hoje e A vencer filtra a fila e rola até ela. O cliente entra num recorte se tem
  ALGUM título nele (`lib/filtro-da-fila.ts`), então as contagens podem somar mais que "Todos"; antes
  valia só o título mais atrasado, e um indicador com valor podia abrir uma lista vazia.
- **O número acima do gráfico segue o cursor** (`graficos/Manchete.tsx`), e a dica só diz qual ponto é.
  O número do ponto vai POR CIMA do de repouso, que continua ocupando o lugar: trocar um pelo outro
  mudava a largura, quebrava a linha e o gráfico pulava 44px sob o cursor, sem parar.
  A linha é curva monótona: entre dois dias ela nunca passa dos valores deles, com teste.
- **Número animado é `AnimatedCurrency`/`AnimatedNumber`, e o valor verdadeiro está sempre no DOM.** O
  contador é uma camada `aria-hidden` por cima do texto que o servidor escreveu; o fim da animação é
  tirar a camada, não escrever o último quadro. Não conta com movimento reduzido, fora da tela, com a
  aba no fundo ou se o JavaScript chegou tarde. `KpiCard` recebe o número (`valor`, `moeda`), não o
  texto formatado.
- **Movimento tem três velocidades** (comentadas em `globals.css`): 150 a 220 ms para resposta ao
  toque, 240 a 320 ms para bloco que entra, 900 ms para gráfico e 1100 ms para número. Só `transform`,
  `opacity` e `clip-path`; barra anda por `translate` dentro de um trilho, não por largura. Classe de
  animação nova entra no bloco `prefers-reduced-motion: no-preference`. Sem biblioteca de animação
  nem de gráfico: CSS e dois componentes bastaram.
- **Gráfico de histórico só mostra dia que dá para provar.** O saldo de cada dia é refeito dos títulos
  que existem, e título apagado some do passado também: `inicioProvavel` corta a série no último
  apagamento, e com menos de 3 dias a tela mostra um estado vazio. Nunca estimativa. **Caminho novo
  que apague título precisa entrar nessa conta** (`lib/evolucao-da-carteira.ts`).
- **Todo gráfico tem dica, teclado (setas) e tabela para leitor de tela**, e falha ou demora dele não
  atrasa a fila (`Suspense`).
- **Painel da home só mostra número que existe no banco.** A imagem de referência tinha meta do dia,
  variação contra ontem e rosca; nada disso tem dado por trás. Barra sempre com o valor ao lado. As
  partes de um painel somam o total que ele divide, com teste (`carteira.ts`, `resumo-do-dia.ts`,
  `recuperadoPorDia`).
- **Tamanho de texto vem da escala, nunca de `text-[Npx]`.** Os degraus são nomeados por papel —
  `text-micro`, `text-legenda`, `text-corpo`, `text-base`, `text-destaque`, `text-titulo`,
  `text-pagina` (o `h1`), `text-cifra`, `text-manchete` e `text-manchete-larga` (o total a cobrar hoje)
  (mais `text-subtitulo` e `text-abertura`, só no login) — e cada um já traz altura de linha e espacejamento. Escrever `text-[13px]` de novo
  desfaz o sistema em silêncio: funciona na tela e some da escala. (A primeira versão do sistema
  fez exatamente isso; foi corrigido.) `text-xs`/`text-sm`/`text-lg`/`text-xl` do Tailwind também
  saíram do código.
- **Uma família: Inter.** Dinheiro também, com `tabular-nums`. Até 2027-01-01 dinheiro e telefone
  usavam IBM Plex Mono; saiu na direção visual aprovada. `font-mono` (a do sistema) ficou só para
  texto técnico.
- **Todo número de dinheiro leva a classe `.numero`** — ela aplica `tabular-nums`. Sem
  largura de dígito fixa a coluna de valores muda de largura a cada render e fica impossível
  comparar de relance, que é a tarefa do usuário na lista do dia.
- **Botão e etiqueta vêm de `components/ui/`**, com variante por PAPEL (`primario`, `secundario`,
  `sutil`, `perigo`), não por cor. Só um `primario` por bloco. Na fila, "Cobrar" é
  `primario` no próximo cliente a cobrar, `suave` nos outros que faltam (enche sob o cursor) e
  `secundario` ("Reenviar") em quem já foi contatado hoje. `Link` do Next com cara de botão usa
  `estiloBotao(variante, tamanho)` — não copie a lista de classes. Botão que espera o servidor usa
  `carregando`, não esmaece.
- **Toda tela depois do login é `Pagina` + `CabecalhoPagina`** (o único `h1`), com `Painel` para
  blocos e `Aviso` para mensagens. O login tem layout próprio, centralizado e sem barra. Emoji não
  é ícone: os ícones vêm de `components/ui/Icone.tsx`, no grid de 16. `font-mono` direto só em
  texto técnico — nome de coluna em `<code>`, a frase que se digita para confirmar —; dinheiro e
  telefone usam `.numero`.
- **Ação sem volta pede confirmação que diz o que vai acontecer, com o valor.** "Pago" é o único
  estado terminal e a interface não oferece desfazer: pede um segundo clique, em outro lugar da
  tela, dizendo o valor. "Limpar tudo" pede a frase digitada. Promessa e sem resposta não pedem —
  são pausas. Esc cancela.
- **Confirmação de registro vai para `useAvisos`, não para dentro da linha.** A Server Action
  revalida a página e o título registrado sai da fila na hora; com o único título do cliente, a
  linha inteira some — e qualquer mensagem desenhada nela some junto.
- **Rótulo que depende do relógio ("hoje", "há 3 dias") é calculado no servidor** e entregue
  pronto ao componente. Calculado no navegador, servidor e navegador podem discordar sobre o fuso
  e a hidratação quebra. "Hoje" é o dia no fuso da empresa
  (`lib/fuso.ts`), o mesmo de `calcularDiasAtraso` — nunca `getDate()`/`setHours()`, que usam o fuso
  do processo.
- **Hora de coluna `timestamp` passa por `instanteDoBanco`** (`lib/format.ts`). `data_envio` e
  `criado_em` não têm fuso e vêm sem `Z`; `new Date()` direto as lê como hora local e adianta três
  horas (medido, ver §Descobertas empíricas).
- **Releitura não pode tirar da pessoa o que ela está digitando.** Três mecanismos, cada um com defeito
  reproduzido com 9.500 títulos: linha aberta segura a ordem da fila (`lib/ordem-em-uso.ts`), releitura
  que falha mantém a lista anterior com aviso (`components/UltimaLeitura.tsx`), e o registro de um título
  só fecha o formulário dele (`ClienteLinha`, data guardada por título).
- **Filtro e busca da fila só escondem.** A ordem é a do domínio, a tela abre sempre em "Todos", e a
  linha escondida continua montada (`visivel`) para não perder o erro de um envio em curso.
- **A fila desenha 50 clientes por vez** (`lib/lista-aos-poucos.ts`), sempre até o próximo a cobrar.
  Totais, contagens, filtro, busca e ordem são calculados sobre a fila inteira, e o rodapé diz quantos
  faltam. Só é montado quem já apareceu: montar todos fazia cada letra da busca levar 6 s com 20 mil
  clientes. Os dados de todos ainda vão para o navegador (30 MB, 2,8 MB comprimidos, com 20 mil).
- **Celular não rola na horizontal.** Tabela que não cabe esconde colunas secundárias e desce
  valor e prazo para baixo do nome; ação principal (WhatsApp) sempre visível. Dinheiro não
  divide largura com outro card no celular — cortado ("R$ 10.56…") não serve.
- **`'use client'` só onde há estado/interação** (formulários, botões com handler). Páginas que só
  leem e renderizam são Server Components por padrão.
- **Chamada de API a partir do navegador passa por `chamarApi`** (`lib/resposta-http.ts`), nunca
  `fetch` + `res.json()` + `res.ok` direto. O proxy devolve a rota de API sem sessão para `/login`,
  e o `fetch` segue o redirecionamento: o GET chega como **200 com o HTML do login**, o POST como
  404 em texto. `res.ok` sozinho lê o HTML como sucesso, e `res.json()` sozinho lança e trava a
  tela. `chamarApi` nunca rejeita e devolve um desfecho; a **mensagem final é de quem chama**,
  porque só ele sabe o que a operação pode ter feito — "nada foi gravado" é verdade numa prévia e
  numa sessão expirada, não numa confirmação que perdeu a conexão.

---

## Particularidades de domínio que já são "regra", não sugestão

- **Ciclo de vida do título — só `pago` é terminal.** `promessa` e `sem_resposta` tiram o título
  da fila **temporariamente**: ele volta quando `data_promessa` chega ou quando `silenciado_ate`
  expira (`DIAS_SILENCIO_SEM_RESPOSTA`, constante em `lib/prioridade.ts`). Quem decide é
  `lib/prioridade.ts::estaNaFilaHoje`, na **leitura** — não há cron/worker. Consequência que já
  causou bug: "concluído" **não** é `status != 'aberto'`; qualquer query que precise de "ainda
  devido" usa `status != 'pago'`. Nunca reintroduza `.neq('status','aberto')` numa exclusão.
- **Categorização de urgência**: `> 7 dias` de atraso = `atraso_longo`; `1–7 dias` =
  `atraso_leve`; vence hoje até `+3 dias` = `preventivo`; vencimento `> 3 dias` no futuro **não
  aparece** na lista do dia. Fonte oficial e única: `lib/prioridade.ts::categorizarTitulo`,
  reaproveitada por `api/upload-csv/route.ts`, `api/dados/route.ts` e `ClienteLinha.tsx` (que usa
  `titulo.categoria`, não recalcula). Coberto por teste.
- **Exceção deliberada ao corte de urgência**: um título que reentra por promessa vencida ou fim
  do silêncio entra na fila **mesmo com vencimento distante** — o compromisso com o cliente vence
  o "ainda não é urgente".
- **Score de priorização** = `dias_em_atraso × valor`, maior primeiro. Só se aplica a vencidos;
  preventivos ordenam por vencimento mais próximo.
- **Cobrança é por cliente, não por título**: um cliente com vários títulos em aberto recebe uma
  mensagem e um envio de WhatsApp consolidados (`lib/prioridade.ts::agruparPorCliente`,
  `ClienteLinha.tsx`). Cada título individual mantém seu próprio controle de status, na expansão da linha.
- **`telefone` é a chave de upsert de cliente** (`onConflict: 'telefone'` em
  `upload-csv/confirmar/route.ts`). Dois clientes reais com o mesmo número se fundem sob o mesmo
  registro, com o último nome do arquivo. **Desde 2026-12-09 isso não é mais silencioso**: a prévia
  lista os telefones que juntam nomes diferentes, inclusive contra o nome já cadastrado
  (`lib/mapeamento.ts::fusoesPorTelefone`, PLANEJAMENTO.md §12.4). A chave não mudou — decidido
  manter; quem decide se é a mesma pessoa é quem conhece os clientes.
- **Qual coluna é qual: escolha da tela > escolha lembrada > aliases** (`lib/mapeamento.ts`,
  desde 2026-12-09). Cabeçalho que nenhum alias reconhece **não é mais 400**: a prévia responde 200
  com `precisaMapeamento` e as colunas com exemplos, e a tela reenvia o arquivo com `mapeamento`.
  A memória não é tabela própria: é o `leitura.colunas` do último lote **confirmado** com a mesma
  `leitura.assinatura` (conjunto de cabeçalhos normalizados, ordem não importa). Prévia não
  confirmada não ensina nada. Falha ao ler a memória não bloqueia — cai nos aliases ou pede a
  escolha. O mapeamento só diz QUAL coluna; a conversão da célula continua no parser.
- **`55` no início de um telefone não prova que há DDI — 55 também é o DDD de Santa Maria/RS.**
  `limparTelefone` desempata pelo comprimento: número brasileiro com DDI tem 12 (fixo) ou 13
  (celular) dígitos; com 10 ou 11 o `55` é DDD e o país falta. A versão anterior olhava só o
  prefixo, e um celular `(55) 99999-8888` ia para o banco sem DDI, passava a validação de 10–15
  dígitos e mandava a cobrança para outro número pelo `wa.me`.
- **Dois telefones na mesma célula: vale o primeiro celular completo, senão o primeiro fixo** (desde
  2027-01-01, `validarTelefone`). Antes o título era recusado. A prévia e `/testar` listam cada célula
  e o número usado (`telefonesEscolhidos`), e a célula original fica no lote. Número sem DDD não
  empresta o do vizinho, e pedaços de números diferentes nunca são juntados.
- **Pessoa é chamada pelo primeiro nome, empresa pelo nome inteiro** (`lib/como-chamar.ts`, regra
  versão 3). É um palpite pelo nome, porque não há campo que diga; na dúvida vai o nome inteiro, que
  nunca fica errado.
- **O limite da importação é 20.000 linhas e 4 MB** (`lib/limites-da-importacao.ts`), escrito na tela
  antes do envio e na recusa, com o que fazer. Não há limite de clientes: cada linha é de um só. Os
  4 MB existem porque acima de 10 MB o Next corta o corpo no proxy e a rota responde 500 vazio, e a
  Vercel documenta 4,5 MB. Tela e servidor leem a mesma constante; não escreva o número à mão.
- **Telefone sem DDD é recusado, não completado.** Mesma raiz do item acima, outro caminho:
  `9999-1111` (8 dígitos) ou `99999-8888` (9) ganhava `55` na frente e virava 10 ou 11 dígitos —
  dentro da faixa antiga de 10–15 — com o `55` lido como DDD de Santa Maria/RS. Visto numa
  importação de teste (linha aceita que devia ser recusada). O critério agora é a **forma**, não o
  comprimento: `telefoneComFormaBrasileira` exige `55` + DDD sem zero + fixo de 8 dígitos ou celular
  de 9 começando em 9 (12 ou 13 dígitos). `validarTelefone` (prévia) diz o motivo — "sem DDD" ou
  "fora do padrão" — e `validarLinhaRecebida` aplica o mesmo critério na confirmação. Não confere se
  o DDD existe (a lista muda). Um teste antigo afirmava o contrário e foi invertido.
- **Valor ambíguo é recusado, nunca adivinhado.** `normalizarValor` devolve `NaN` para `"1.500"`
  (um ponto, exatamente três dígitos) porque mil-e-quinhentos e um-e-cinquenta são leituras
  igualmente válidas. Antes assumia decimal e gravava R$ 1,50 no lugar de R$ 1.500, calado.
  **Não "conserte" isso escolhendo a convenção BR** — consertaria o arquivo brasileiro e passaria
  a cobrar 1000x a mais de quem exporta em US. Quem desempata é a **coluna**
  (`perfilarColunaValor`, desde 2026-12-08): se alguma célula prova ponto de milhar (`2.350,90`,
  `1.234.567`), `"1.500"` vira 1500 nas linhas daquele arquivo. A prova de ponto **decimal**
  (`2850.00`) **não** destrava a leitura de R$ 1,50 — três casas decimais não é dinheiro, e o caso
  real é ERP que exporta `2850.00` cru com uma célula digitada à mão como `1.500`. Simétrico: numa
  coluna provada BR, `"1,500"` é recusado. **Sem prova, `"1,500"` também é recusado** (desde
  2026-12-31; antes uma regra fixa lia 1500): é o mesmo caso visto do outro lado. O texto inteiro
  precisa ter forma de dinheiro: `1500,0000`, `150,00 D` e `1 500,00` já viraram 15.000.000, 15.000
  e 1 por remoção de caracteres. Coluna com prova nos dois sentidos não decide nada. Quem transforma a recusa em mensagem acionável é
  `motivoValorRecusado(raw, perfil)`. Casos com leitura única continuam aceitos: `1.234.567` =
  milhar, `1500.00` = decimal.
- **Data impossível é recusada no parse, não adiante.** `normalizarData` valida mês 1–12 e dia
  1–31 em todos os formatos. Antes, um arquivo americano (`10/25/2026`) virava `"2026-25-10"` e
  só era barrado por `dataEmFaixaRazoavel`, com a mensagem errada ("mais de 5 anos no passado ou
  no futuro"). **Ordem dia/mês é decidida pela coluna** (`perfilarColunaData`, desde
  2026-12-08): se alguma data da coluna tem o segundo número acima de 12 (`10/25/2026`), a coluna
  é MM/DD e `03/04/2026` vira 4 de março; se tem o primeiro acima de 12, é DD/MM; se tem os dois,
  as células ambíguas são recusadas. **Sem prova, a prévia pergunta** (desde 2026-12-31; antes seguia
  DD/MM calada). Dia que não existe no mês (31/11) recusa só a linha dele.
- **Planilha com duas leituras vira pergunta ou recusa, nunca palpite** (desde 2026-12-31,
  `lib/leitura-planilha.ts`). Toda linha termina em um de quatro lugares, e a prévia mostra os
  quatro: lida, ignorada com motivo (e o valor, quando legível), fora pela situação, ou à espera de
  resposta. O que vira pergunta:
  - **Coluna em disputa** ("Valor" e "Saldo", "Data" e "Vencto"): só quando os números ou as datas
    diferem em alguma linha. Volta como `precisaMapeamento` com `disputas`.
  - **Situação desconhecida** ("falta 350", pagamento parcial sem coluna de saldo): `precisaResposta`.
    Pago, cancelado, estornado e afins ficam fora sem perguntar, e a prévia diz quantos
    (`lib/situacao.ts`). A resposta é lembrada junto do mapeamento, no lote confirmado.
  - **Ordem dia/mês sem prova** na coluna, quando ela muda o dia: também `precisaResposta`. Esta
    **não** é lembrada: o próximo arquivo pode ter outra ordem.
- **Mapeamento lembrado de antes de `leitura.versao` 2 não dispensa a pergunta de disputa**, porque
  foi confirmado sem ela. Mudou o que a prévia pergunta? Incremente `VERSAO_DA_LEITURA`.
- **O arquivo é aberto por `lib/arquivo-csv.ts`, que recusa o que não entende.** UTF-8 ou
  Windows-1252 (o CSV do Excel brasileiro); xlsx, xls e UTF-16 respondem como salvar em CSV. Aspas
  que não fecham e título acima do cabeçalho param o arquivo inteiro e dizem a linha: antes, uma
  aspa aberta engolia as linhas seguintes em silêncio. `linha` é a linha física do arquivo, a que a
  pessoa vê no Excel; não a recalcule pelo índice. Encontrar sozinho o cabeçalho abaixo de um
  título, ler xlsx e juntar DDD de outra coluna **não foi feito** (PLANEJAMENTO.md §14).
- **O formato de valor e de data é decidido uma vez por arquivo, na prévia**, e a decisão vai na
  resposta (`leituraDetectada`) e na tela antes de confirmar. A confirmação não reparseia: recebe
  linhas já normalizadas, então não há como prévia e gravação lerem o mesmo texto de jeitos
  diferentes.
- **Importação de CSV é sempre em duas chamadas, e a segunda é por id de LOTE** (desde
  2026-12-08, migration-03): `POST /api/upload-csv` valida, grava o que leu em `importacoes` +
  `importacao_linhas` (status `previa`) e devolve `importacaoId` + uma amostra — **nada entra em
  `clientes` nem em `titulos`**; `POST /api/upload-csv/confirmar` recebe `{ importacaoId, linhasAutorizadas? }`,
  **reserva** o lote com um `update ... where status in ('previa','interrompida')` (atômico: a
  segunda confirmação recebe 409, não grava de novo), lê as linhas do banco e só então grava.
  Todo título importado nasce com `importacao_id` e `importacao_linha`. Lote que parou no meio fica
  `interrompida` e pode ser confirmado de novo (a gravação é idempotente). As linhas do lote
  **ficam** depois de confirmar e depois de desfazer (desde 2026-12-15, migration-05): são a prova
  do que o arquivo dizia, com as células mapeadas como vieram em `original`. Prévia não confirmada some na próxima análise depois de 24h
  (`lib/lote-importacao.ts`), **só** em `previa` — apagar um lote `interrompida` zeraria a origem
  dos títulos que ele já gravou. As duas pontas compartilham **duas** funções
  de `lib/csv-import.ts`, e é isso que garante que a prévia nunca prometa o que a gravação recusa:
  `validarLinhaRecebida` (o que é uma linha válida) e `planejarImportacao` (o que conta como
  duplicata, inclusive duplicata **dentro do próprio arquivo**). Mudou a regra? Mude só lá.
- **Reimportar não repete cobrança, em nenhum status** (desde 2026-12-31, migration-07). Linha com o
  mesmo cliente, valor e vencimento de um título **não pago** (`aberto`, `promessa`, `sem_resposta`)
  é duplicata, e o título existente não é tocado. Igual a um título **pago** é `jaPagas`: fica fora,
  a prévia lista linha a linha, e só entra se a pessoa marcar "cobrança nova". Essas marcas são as
  `linhasAutorizadas` da confirmação: lista malformada é 400 antes de reservar o lote, e número que
  não é do lote é ignorado. Antes disso a checagem só olhava `aberto`, e uma promessa reimportada
  voltava como segunda cobrança aberta. **Não coberto**: título pago no ERP que some do arquivo novo
  continua em aberto aqui.
- **O número da nota separa cobranças iguais** (desde 2027-01-01, migration-08, `titulos.numero_nota`).
  Coluna opcional: achada pelo nome (`acharColunaDaNota`) ou escolhida na tela; "documento" sozinho,
  "nosso número", "pedido" e "contrato" não são adivinhados. `normalizarNota` escreve o número de um
  jeito só e é ela que a comparação usa: **mudar a normalização muda a identidade dos títulos
  gravados** e faria a próxima importação cobrar de novo. A nota só separa quando os dois lados a têm:
  - título não pago **sem** nota responde por UMA linha do arquivo e recebe o número dela
    (`aCompletar`, gravado por `completar_notas`), sem mudar de status; a segunda nota igual entra;
  - título **pago** sem nota faz a prévia perguntar por todas as notas iguais;
  - linha sem nota igual a qualquer título não pago continua duplicata;
  - linha com nota igual a um título gravado com **outra** nota, que não está no arquivo, entra com
    aviso (`comOutraNota`): pode ser a mesma dívida se a coluna escolhida mudou.
  **Limites**: linha com nota e linha sem nota gravadas por duas importações simultâneas não são
  barradas pelo índice; desfazer uma importação não tira o número que ela anotou.
- **Desfazer importação nunca apaga título pago nem título com interação** (desde 2026-12-09,
  migration-04, PLANEJAMENTO.md §9/#7). Sai só o que está `aberto` e sem nenhuma linha em
  `interacoes` — exatamente como a importação deixou; cliente sai só se ficar sem título. Quem
  decide e apaga é a função `desfazer_importacao` no banco, numa transação, com o lote e os
  títulos travados (`for update`): um registro de envio concorrente espera e depois falha por
  FK, em vez de o título sumir levando o histórico (medido num Postgres 16 local). **Não troque
  por deletes vindos da aplicação** — "não tem interação" e "apagar" deixariam de ser a mesma
  decisão. A prévia do desfazer (`GET /api/importacoes/[id]`) é só para a confirmação dizer o
  valor; o relatório final vem da função. Lote `desfeita` não é confirmável nem lembrado pelo
  mapeamento. Limitação: o nome de cliente que a importação trocou não volta.
- **Todo envio grava a fotografia do que o Atlas entregou** (desde 2026-12-15, migration-05,
  `lib/fotografia.ts`): número, nome, valor, vencimento, categoria, dias de atraso e
  `REGRA_VERSAO`, **lidos do banco na Server Action**, não do navegador — mais o link que o
  navegador abriu, guardado como veio. Sem a fotografia o registro do envio falha alto. A linha do
  tempo (`lib/linha-do-tempo.ts`) prova o que o Atlas entregou, **nunca** o que foi enviado: o
  envio acontece no WhatsApp de quem clica. Mudou categoria, score ou template? **Incremente
  `REGRA_VERSAO`** em `lib/prioridade.ts`. Lacuna na trilha aparece como lacuna, nunca como
  suposição.
- **A trilha de auditoria é somente inserção** (desde 2026-12-15, migration-06). Nada na
  aplicação apaga `interacoes`, nem lote confirmado e as linhas dele: o banco recusa. "Limpar
  tudo" e "Limpar pagos" removem títulos e clientes e o histórico fica, com `titulo_id` nulo.
  Precisa corrigir um registro? Não dá, por desenho — registre um novo. Expurgo por prazo (LGPD)
  será uma migration própria, ato deliberado. Toda mutação nova em `interacoes` precisa caber nas
  duas exceções do gatilho, ou falha.
- **Status de título**: `aberto | pago | promessa | sem_resposta` (CHECK constraint no banco,
  `supabase/schema.sql`). Toda mudança de status gera/atualiza uma linha em `interacoes` e
  reescreve `data_promessa`/`silenciado_ate`/`resolvido_em` juntos (`actions/index.ts`), para não
  sobrar estado de uma marcação anterior.
- **`resolvido_em` é a fonte de verdade da receita recuperada** (`lib/recuperacao.ts`). Não usar
  `interacoes.data_envio` para isso: ela marca o envio da mensagem, não a confirmação do
  pagamento.

---

## Decisões arquiteturais em vigor (não reabrir sem motivo novo)

Decidido e implementado; mudar qualquer uma exige justificativa explícita, não preferência.

- **Reentrada na fila é predicado de leitura, não job.** A home busca `.neq('status','pago')` e
  `estaNaFilaHoje` decide quem aparece. Não introduza cron, worker, fila ou tabela de agendamento
  para isso — a regra é uma função pura e testável, e o sistema não precisa de infraestrutura nova.
- **`DIAS_SILENCIO_SEM_RESPOSTA` não é persistido.** É recalculado no momento da marcação, então
  mudar a constante muda o comportamento sem migration.
- **Datas de controle nulas contam como "já chegou"** — na dúvida o título volta para a fila.
  Perder uma cobrança é pior do que mostrá-la cedo demais.
- **Números de dinheiro nunca são inventados.** Quando a apuração de recuperado falha,
  `totalRecuperado` devolve `null` e a UI mostra "—"; zero seria uma afirmação falsa. Mesma lógica
  vale para qualquer métrica financeira nova.
- **Uma validação de linha de CSV, chamada nas duas pontas** (prévia e confirmação). Paridade por
  construção — não confie em manter duas listas de regras sincronizadas na mão.
- **`lib/supabase.ts` é servidor-only e usa `service_role`.** Não criar política de RLS nem usar a
  chave anônima no client — isso quebraria o modelo de segurança atual (ver §Banco de dados).
- **Todo acesso ao banco passa por `lib/supabase-io.ts`** (`ler` / `lerPaginado` / `gravar`). Não é
  camada de repositório — não conhece tabela nem regra, e a query continua sendo montada com
  `lib/supabase.ts` direto. Ele só carrega a política: prazo, classificação de falha e paginação.
  Ver §Leitura de listas e §Falha de dependência.
- **Lógica que só é observável com banco real mora em `lib/`, com I/O injetado.**
  `lib/importacao.ts` recebe as operações de banco como parâmetro (`Portas`) em vez de importar
  `lib/supabase.ts`. Não é purismo: enquanto essa máquina de estados morava dentro da rota, ela
  produziu dois defeitos que nenhum teste pegou. Se uma lógica nova só puder ser exercitada subindo
  servidor, ela está no lugar errado.

## Invariantes garantidos (o sistema deixa de funcionar corretamente se algum cair)

Cada um está garantido por mecanismo, não por disciplina de quem escreve o código:

| Invariante | Garantido por |
|---|---|
| Nenhum estado inventado quando o banco não responde | `ler`/`lerPaginado` lançam; rotas devolvem 503; nunca `?? 0` |
| No navegador, resposta que não veio da rota — login, HTML, rede fora — nunca vira sucesso nem botão travado | `lib/resposta-http.ts::lerResposta` checa o desvio para `/login` antes do status; `chamarApi` nunca rejeita |
| Leitura de lista é completa ou é erro — nunca truncada em silêncio | `lerPaginado` por cursor, `T extends { id: string }` |
| No máximo um título **não pago** por (cliente, valor, vencimento, número da nota) | `idx_titulos_cobranca_unica` no Postgres (migration-08; nota vazia conta como um valor) |
| Título já pago não volta à fila por reimportação sem escolha da pessoa | `planejarImportacao` separa `jaPagas`; só entra linha em `linhasAutorizadas` |
| Título que a planilha diz pago ou cancelado não entra na fila; situação que o Atlas não entende não é adivinhada | `situacaoDaLinha` em `interpretar`, antes de montar o lote; o desconhecido vira pergunta |
| Reimportar o mesmo arquivo não duplica cobrança | Índice único + tratamento de 23505 como duplicata |
| Prévia nunca aprova linha que a gravação vá recusar | `validarLinhaRecebida` chamada nas duas pontas |
| Prévia e confirmação contam duplicata igual | `planejarImportacao` chamada nas duas pontas |
| Confirmar o mesmo lote duas vezes não grava duas vezes | Reserva do lote por `update` condicional de status, atômico no Postgres; quem perde recebe 409 |
| Desfazer importação nunca apaga título pago nem com histórico | `desfazer_importacao` (migration-04): filtro `status = 'aberto' and not exists interacoes`, com os títulos travados antes de decidir |
| Envio registrado sempre diz para qual número e com que cálculo o Atlas abriu o WhatsApp | `registrarEnvio` lê títulos e cliente do banco e grava a fotografia de cada um no mesmo insert; sem ela, lança (migration-05) |
| A trilha de auditoria não se apaga pela aplicação | Gatilhos da migration-06: `interacoes` recusa DELETE e todo UPDATE que não seja preencher um resultado vazio ou o `set null` de título apagado; lote fora de `previa` e as linhas dele recusam DELETE. Quem tem acesso de dono ao banco ainda pode desligá-los |
| Todo título importado sabe de onde veio | `titulos.importacao_id` + `importacao_linha`, gravados no insert; `on delete set null` — apagar um lote nunca apaga dinheiro |
| Falha de infraestrutura nunca é apresentada como erro do dado do usuário | `ehFalhaDeInfraestrutura` + `resultado: 'indisponivel'` |
| Nenhuma requisição fica pendurada indefinidamente | Prazos de 8s/15s em `supabase-io.ts` |
| `service_role` nunca chega ao navegador | Só `lib/supabase.ts` a lê; nenhum Client Component o importa |
| Sessão só vale se este servidor a emitiu, e só até expirar | `lib/sessao.ts`: HMAC-SHA256 com chave derivada de `APP_EMAIL` + `APP_PASSWORD`, expiração dentro da carga assinada |
| Mutação de dado financeiro nunca roda sem sessão válida | `proxy.ts` (gate de rota) **e** `exigirSessao()` no topo de cada Server Action — duas camadas, porque Server Action não é rota própria |

## Leitura de listas — o PostgREST corta em 1000 linhas

Fato medido neste projeto (1149 títulos não pagos): um `select` sem paginar devolveu **1000**
linhas e a soma de "valor em aberto" saiu **R$ 137.287,50 menor** que a real, com HTTP 200 e
nenhum aviso. Resposta truncada é indistinguível de resposta completa.

**Toda leitura que alimenta soma de dinheiro, checagem de duplicata ou a lista do dia usa
`lerPaginado`.** Não é otimização, é correção: sem isso o sistema subnotifica dívida e insere
título repetido conforme o negócio cresce. `ler` (sem paginar) só serve para `count`/`head` e para
buscar UMA linha.

`lerPaginado` pagina **por cursor**, não por offset — quem chama precisa selecionar `id`,
ordenar por `id` e aplicar `.gt('id', apos)`; o tipo `T extends { id: string }` obriga. Duas
razões, as duas com cicatriz:

- **Nunca infira "acabou" do tamanho da página.** A versão anterior parava quando a página vinha
  incompleta, o que só funcionava porque o tamanho da página era igual ao teto. Com página de
  1500 contra teto de 1000, ela lia 1000 de 1269 linhas e subnotificava R$ 243 mil, calada.
- **Offset sem ordenação não particiona.** Sem `order by`, duas requisições podem devolver as
  linhas em ordens diferentes e uma linha some ou é contada duas vezes numa soma de dinheiro.

Se precisar de outra ordem para EXIBIR, ordene em memória depois de ler tudo (é o que
`clientes/[id]` faz) — a chave de paginação precisa ser única e estável, e `data_vencimento` não é.

## Falha de dependência — o que não pode acontecer

Invariante do produto, não preferência de estilo:

> Se o sistema não sabe o estado real do banco, ele não pode inventar um estado que pareça válido.

Na prática, uma falha de infraestrutura **nunca** pode virar zero cliente, zero título, R$ 0,00,
lista vazia ou sucesso aparente — e **nunca** pode ser apresentada ao usuário como problema no
dado que ele enviou. Foi exatamente isso que aconteceu: `/api/dados` respondia 200 com o banco
vazio enquanto havia dados, e a importação culpava linhas do CSV por uma queda de rede.

- Leitura que falha ⇒ exceção ⇒ 503 (API) ou tela de indisponibilidade (página). Nunca `?? 0`.
- `ehFalhaDeInfraestrutura` distingue "não falei com o banco" de "o banco recusou" pelo `code`
  (SQLSTATE presente = erro do banco; vazio = infraestrutura). Sem código conta como
  infraestrutura — direção conservadora de propósito.
- **Escrita não tem retry, e isso é decisão.** O `postgrest-js` só repete GET/HEAD/OPTIONS;
  reenviar um `insert` cuja resposta se perdeu duplicaria um título. Não reintroduza retry de
  escrita. A recuperação é reimportar — a checagem de duplicata torna isso idempotente.
  (Exceção controlada: `lib/importacao.ts::gravarLoteDeTitulos` reenvia após um **conflito de
  unicidade**, que é outra coisa — ali o banco já garantiu que nada foi gravado em duplicidade, e o
  reenvio leva só o que ainda não existe.)
- **Prazos em `lib/supabase-io.ts`: 8s leitura, 15s escrita.** Sem eles o padrão do undici é 300s —
  medido: um fetch sem prazo contra uma dependência que aceita a conexão e não responde continuava
  pendurado depois de 20s.

## Duplicidade de título é garantida pelo BANCO, não pela aplicação

`idx_titulos_cobranca_unica` (migration 08, rodada no banco do usuário em 2027-01-01, segundo o
próprio) é a fonte de verdade: no máximo um título
não pago por (cliente, valor, vencimento, número da nota). A checagem em memória
(`planejarImportacao`) continua existindo para **relatar** duplicatas e evitar ida desnecessária ao
banco — mas ela não é garantia, porque verificar-e-depois-escrever não é atômico fora do banco.

Consequência prática para quem mexer aqui: **um `insert` em `titulos` pode falhar com 23505 e isso
não é erro** — é "alguém já gravou". Trate como duplicata (ver
`lib/importacao.ts::gravarLoteDeTitulos`), nunca como falha para o usuário.

O recorte `where status <> 'pago'` do índice é a regra de negócio, não detalhe: só `pago` é terminal,
e um título pago com os mesmos valores não bloqueia no banco uma cobrança nova. Quem decide se ela é
nova mesmo é a pessoa, na prévia. Um índice sem esse recorte funcionaria melhor com
o PostgREST (ver §Descobertas empíricas) mas mudaria a regra em silêncio — não faça essa troca.

## Descobertas empíricas (medidas neste projeto — não redescubra)

Cada item abaixo foi **medido neste projeto** — contra o Supabase real ou o servidor Next local — e
mudou uma decisão de implementação. Não são hipóteses. Se alguma parecer errada, meça de novo antes
de agir — mas meça.

| Descoberta | Consequência no código |
|---|---|
| O PostgREST corta a resposta em **1000 linhas**. Com 1149 títulos não pagos, um `select` sem paginar devolveu 1000 e a soma saiu **R$ 137.287,50 menor**, com HTTP 200 | Toda leitura de lista usa `lerPaginado` |
| Paginar por offset e parar quando "a página veio incompleta" só funciona se a página for ≤ o teto. Página 1500 contra teto 1000 leu 1000 de 1269 linhas | `lerPaginado` avança por **cursor** (`id`), nunca infere fim pelo tamanho |
| `ignoreDuplicates` **sem** `onConflict` estoura 23505 — o PostgREST mira a PK, não emite `ON CONFLICT` nu | Não dá para pedir "ignore duplicatas" genericamente |
| `onConflict` só aceita **nomes de coluna**, e o Postgres exige o predicado para inferir índice **parcial** | Por isso a aplicação trata o 23505 em vez de pedir `DO NOTHING`. Caminho alternativo seria RPC |
| Erro do Postgres traz o SQLSTATE em `error.code`; a **mensagem não contém o número** | Discrimine erro específico por `Resultado.codigo`, nunca por `.includes()` na mensagem — isso já deixou um caminho inteiro morto |
| Telefone repetido no mesmo `upsert` derruba o comando inteiro (SQLSTATE **21000**) | Deduplicar por telefone antes do lote é obrigatório |
| `.select()` num upsert devolve **só as linhas realmente inseridas** | É daí que sai a contagem honesta de gravados |
| Sem `AbortSignal`, o padrão do undici deixa um fetch pendurado (>20s medido; documentado 300s) | Prazos explícitos em `supabase-io.ts` |
| `postgrest-js` repete só GET/HEAD/OPTIONS, 3× com backoff 1s/2s/4s | Leitura ganha teto de tempo; escrita não ganha retry |
| Sem sessão, o proxy redireciona **também as rotas de API** para `/login` (307), e o `fetch` do navegador segue: `GET /api/dados` termina em **200 com HTML**; `POST /api/upload-csv` termina em **404 "Server action not found."** em texto | Chamada de API no navegador passa por `lib/resposta-http.ts`, que olha o desvio para o login **antes** do status |
| `interacoes.data_envio` é `timestamp` **sem fuso**, gravado em UTC; o PostgREST devolve `"2026-09-21T10:21:49.650311"`, sem `Z`, e `new Date()` lê como hora **local**. Medido contra um `resolvido_em` (timestamptz) gravado no mesmo instante: `10:21:49+00:00` | Exibição passa por `instanteDoBanco`; o histórico mostrava as horas três horas adiantadas |
| O "hoje" pelo relógio do processo erra o dia num servidor em UTC: às 22h de Brasília, título que vence hoje saiu com a mensagem "que venceu dia 10/01" e 7 dias viraram `atraso_longo` (simulado com relógio fixo em 2026-12-31). A Vercel reserva `TZ`, então não dá para ajustar lá | Calendário fixado em `lib/fuso.ts`; os testes variam o fuso do PROCESSO, porque em Brasília o defeito não aparece |
| `revalidatePath` dentro de Server Action atualiza a tela **na hora** (doc do Next 16, confirmado no navegador): o título registrado sai da fila, e a linha do cliente some se era o único | Confirmação de registro mora em `components/Avisos.tsx`, no layout, fora da fila |

## Fora de escopo por decisão (não implementar sem pedido explícito)

Não são esquecimentos — foram avaliados e adiados por não serem o gargalo atual:

- Multi-tenancy, contas de usuário individuais, isolamento por empresa. O Atlas é mono-empresa por
  instância. Isso muda o modelo de segurança inteiro, não é ajuste incremental.
- Envio automático de WhatsApp via API oficial. O `wa.me` manual resolve com fricção aceitável.
- IA para priorização ou geração de mensagem. Não há volume de dado para aprender nada, e a
  fórmula atual não foi provada insuficiente.
- **Desfazer "pago" pela UI.** É edição de título (item abaixo) e mexe em `resolvido_em`, que
  sustenta a apuração de recuperado. A mitigação escolhida é a confirmação com o valor antes de
  gravar (ver §Convenções), não o desfazer depois.
- Notificações/lembretes agendados, exportação de relatórios, edição de cliente/título pela UI,
  integrações com ERP.
- ~~Paginação de UI da lista do dia~~ — **feita** em 2027-01-01, a pedido do usuário, depois de uma
  planilha com 1.008 clientes na fila dar 73 mil elementos na página (ver §Convenções).
- Testes de componente React e E2E em CI.
- ~~Batching na importação de CSV~~ — **feito**: a confirmação grava em lote (ver ARCHITECTURE.md
  §4.2). Transação de verdade continua fora: o PostgREST não expõe transação multi-requisição, e a
  recuperação hoje é por reimportação idempotente, não por rollback.

## Banco de dados / Supabase

- Ordem de execução obrigatória no SQL Editor do Supabase: `supabase/schema.sql` **depois**
  `supabase/rls.sql`. Em banco que **já existe**, rodar também, nesta ordem:
  1. `supabase/migration-01-ciclo-operacional.sql` — as colunas `silenciado_ate`/`resolvido_em`
     não chegam por `schema.sql`, que usa `create table if not exists`. Sem ela a apuração de
     recuperado devolve `null` (a UI mostra "—") e registrar resultado de título falha com erro
     explícito — por design, nada de número falso.
  2. `supabase/migration-02-titulo-aberto-unico.sql` — índice único de título em aberto. **Apaga
     duplicatas pré-existentes** (preservando as interações delas); leia o cabeçalho antes de
     rodar. Sem ela, duas importações simultâneas do mesmo arquivo gravam a mesma cobrança duas
     vezes, sem aviso — reproduzido: 40 linhas viraram 80 títulos com as duas respostas dizendo
     "0 duplicatas". A aplicação funciona sem o índice, só não tem a garantia.
  3. `supabase/migration-03-lote-de-importacao.sql` — tabelas `importacoes` e
     `importacao_linhas`, colunas `titulos.importacao_id`/`importacao_linha`, RLS nas tabelas
     novas. Não apaga nada. **Sem ela a importação para** — a prévia responde com a instrução de
     rodar este arquivo (`faltaMigrationDoLote`), em vez de "o banco recusou a operação".
  4. `supabase/migration-04-desfazer-importacao.sql` — função `desfazer_importacao`, status
     `desfeita`, coluna `importacoes.desfeita_em`. Não apaga nada. A função só pode ser
     executada por `service_role` (o arquivo revoga de `public`, `anon` e `authenticated`). Sem
     ela, "Desfazer" responde com a instrução de rodá-la (`faltaMigrationDoDesfazer`).
  5. `supabase/migration-05-trilha-de-auditoria.sql` — colunas da fotografia do envio em
     `interacoes` (`telefone_destino`, `nome_destino`, `link_aberto`, `valor`, `data_vencimento`,
     `categoria`, `dias_atraso`, `regra_versao`, `resultado_em`), `importacao_linhas.original`, e
     `desfazer_importacao` sem apagar as linhas do lote. Não apaga nada. **Rodar antes de usar a
     versão que a acompanha**: sem ela, registrar envio e analisar arquivo falham com a instrução
     de rodá-la (`faltaMigrationDaTrilha`).
  6. `supabase/migration-06-trilha-imutavel.sql` — `interacoes.titulo_id` vira `on delete set
     null` e gatilhos tornam `interacoes` somente inserção (só aceita preencher um resultado vazio
     e o `set null`), e proíbem apagar lote fora de `previa` e as linhas dele. Não apaga nada.
     **Rodar antes de usar a versão que a acompanha**: sem ela, "Limpar tudo" (que deixou de
     apagar `interacoes`) levaria o histórico em cascata junto com os títulos.
  7. `supabase/migration-07-titulo-nao-pago-unico.sql` — o índice único passa a cobrir todo título
     **não pago** (`idx_titulos_nao_pago_unico` no lugar de `idx_titulos_aberto_unico`). **Pode
     apagar cópias** em aberto e sem histórico de uma dívida que já tem outro título não pago; rode
     antes o diagnóstico do cabeçalho. **Rodar DEPOIS de publicar a versão que a acompanha** (o
     contrário da 05 e da 06): a versão antiga só conhece `aberto` e, com este índice, relataria um
     lote inteiro como não gravado. A versão nova funciona sem ela, só não tem a garantia sob
     importações simultâneas. Se duas cópias tiverem histórico, ela falha inteira e nada muda.
     Rodada no banco do usuário em 2026-12-31, segundo o próprio.
  8. `supabase/migration-08-numero-da-nota.sql` — `numero_nota` em `titulos` e `importacao_linhas`,
     índice `idx_titulos_cobranca_unica` no lugar do da 07 e a função `completar_notas` (só
     `service_role`). Não apaga nada e recusa rodar sem a 07. **Rodar ANTES de usar a versão que a
     acompanha** (a versão anterior convive com ela): sem ela, analisar arquivo responde com a
     instrução de rodá-la (`faltaMigrationDaNota`). **Depois dela, a 02 e a 07 se recusam a rodar**:
     não conhecem a nota e apagariam cobranças legítimas.
- RLS está habilitado em **todas** as tabelas **sem nenhuma política** (tabela nova nasce com
  `enable row level security` no mesmo arquivo que a cria — `importacao_linhas` tem nome e
  telefone) — isso bloqueia totalmente a chave
  anônima (exposta no browser por design do Supabase). Todo acesso do app passa pela
  `SUPABASE_SERVICE_ROLE_KEY`, usada só em `lib/supabase.ts`, só no servidor. **Não crie política
  de RLS nem use a chave anônima no client** — isso quebraria o modelo de segurança atual.
  Qualquer necessidade de acesso direto do browser ao banco exigiria repensar esse modelo, não
  ajustá-lo pontualmente.
- Client Supabase é um singleton lazy-init via `Proxy` (`lib/supabase.ts`) — existe assim
  especificamente para não quebrar o build do Next.js quando as env vars ainda não estão
  disponíveis nesse momento. Não trocar por instanciação direta no topo do módulo.

---

## Pontos de segurança a ter em mente ao mexer perto

> Os itens abaixo refletem o estado **corrigido** do código (histórico completo em
> ARCHITECTURE.md §9). Confira o código antes de assumir que continuam assim.

- `lib/supabase.ts` usa `SUPABASE_SERVICE_ROLE_KEY` (variável sem prefixo `NEXT_PUBLIC_`) — **antes
  usava a chave anônima por engano desde o commit inicial**, o que ou quebrava o app sob RLS ou
  expunha os dados sem controle de acesso, dependendo se `rls.sql` tinha sido aplicado. Se
  `SUPABASE_SERVICE_ROLE_KEY` não estiver em `.env.local`, toda rota que toca o banco lança um erro
  explícito em vez de falhar silenciosamente — normal em ambiente novo, preencha a variável.
- `POST /api/upload-csv/confirmar` não recebe mais linhas do navegador, só o id do lote, e lê as
  linhas do banco. Ainda assim revalida cada uma (`lib/csv-import.ts::validarLinhaRecebida`) antes
  de gravar — a regra é uma só nas duas pontas. Se mudar o formato de uma linha em `lib/csv-import.ts::LinhaImportacao`, atualize o
  validador junto, senão a confirmação passa a rejeitar dados legítimos.
- `DELETE /api/dados?modo=tudo` exige `{ confirmacao: "EXCLUIR TUDO" }` no corpo, além da senha do
  app. A tela só envia a frase **depois que a pessoa a digita** — até 2026-09-23 ela a enviava
  sozinha no segundo clique. É decisão revista sem evidência nova, por reavaliação; o registro e o
  porquê estão em ARCHITECTURE.md §9.
- **O acesso é uma credencial única de DUAS partes (`APP_EMAIL` + `APP_PASSWORD`), não contas de usuário.** Não há tabela de usuários, cadastro nem trilha de "quem fez o quê" — duas pessoas com a mesma credencial são indistinguíveis. Multi-usuário de verdade é reescrita do modelo de segurança (PLANEJAMENTO.md §5.7), não incremento. O segredo que assina a sessão deriva das duas partes, então trocar qualquer uma encerra as sessões abertas.
- **O cookie de sessão é assinado (`lib/sessao.ts`) — não reintroduza um valor constante.** Ele já
  foi a string literal `'1'`, e o gate aceitava qualquer requisição que a trouxesse: `curl -H
  'Cookie: atlas_auth=1'` entrava sem ver a senha, em toda rota, inclusive na exclusão total. Hoje o
  valor é `v1.<expiraEm>.<HMAC>`, com chave derivada de `APP_PASSWORD` e expiração **dentro da carga
  assinada** — `maxAge` é instrução ao navegador, não garantia. Quem valida é `sessaoValida` em
  `src/proxy.ts`. Consequência operacional: trocar `APP_PASSWORD` desloga todo mundo (desejável).
- **O Proxy do Next 16 roda em runtime Node.js** e definir `runtime` nele lança erro (confirmado em
  `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md` §Runtime). Por
  isso `lib/sessao.ts` pode usar `node:crypto` direto. Se algum dia o Proxy voltar ao Edge, essa
  importação quebra e o caminho é Web Crypto (`crypto.subtle`, assíncrono).
- **Toda Server Action revalida a sessão por conta própria** (`exigirSessao()` em
  `actions/index.ts`), antes de qualquer I/O. **Ação nova nasce com essa chamada no topo** — uma
  Server Action não é rota própria, chega como POST na rota onde é usada, e confiar só no matcher
  do Proxy significa que mover um componente de rota remove a proteção sem erro de compilação e
  sem teste que pegue. É exigência explícita da doc do Next 16
  (`node_modules/next/dist/docs/01-app/02-guides/data-security.md`), não preferência.
  O comportamento sem `APP_PASSWORD` espelha `proxy.ts` de propósito (dev libera, produção recusa);
  divergir criaria página que abre com botões que não funcionam.
- Comparação de senha em `api/login/route.ts` usa `crypto.timingSafeEqual` (constant-time).
- **`/testar` promete que a planilha não sai do aparelho** (desde 2026-12-31). Nada de `fetch`,
  Server Action, `localStorage` ou script de terceiros em `components/TesteDePlanilha.tsx`. Com
  `ATLAS_MODO_TESTE=1` o proxy serve só essa página, sem login, e recusa qualquer método além de
  GET/HEAD: é uma instância separada, sem banco, nunca a de um cliente. O resumo que a pessoa copia
  corta cada motivo no primeiro sinal antes da célula (`ensaio.ts::motivoSemDados`): **motivo novo de
  linha recusada põe o conteúdo da planilha entre aspas, depois do diagnóstico.**
- **`POST /api/logout` é pública no proxy, de propósito** — só apaga o cookie de quem chama. Com
  ela protegida, "Sair" com a sessão vencida caía num 404 em texto. É POST, nunca GET (o prefetch
  do `Link` dispararia um link de saída). O nome do cookie é `COOKIE_SESSAO` (`lib/sessao.ts`),
  usado por quem grava, valida e apaga — não reescreva o literal.
- `/icon.svg` fica fora do `matcher` do proxy, como o favicon: é arte estática.
- Login tem rate limiting em memória (10 tentativas / 5 min / IP), com a mecânica em
  `lib/rate-limit.ts` — não sobrevive a restart nem é compartilhado entre instâncias; ok para o
  deploy de instância única atual, revisar se isso mudar. As entradas expiradas são expurgadas:
  antes só saíam se o mesmo IP voltasse, então o mapa crescia sem teto.
- **Falha de Server Action precisa ser tratada por quem chama.** `registrarEnvio` e
  `atualizarStatusTitulo` lançam de propósito (o histórico é a única prova de que a cobrança
  aconteceu). O componente de lista não capturava, e o resultado era o pior dos dois mundos: o WhatsApp
  abria, o botão travava em "Registrando envio..." e o registro não existia. Ao chamar uma Server
  Action de um componente, trate a rejeição e mostre o que falhou.
- **Vários títulos, UMA Server Action.** As ações rodam em série e cada uma relê a carteira: uma por
  título levava uns 10 s num cliente com 10 (simulação com 9.500 títulos). `registrarEnvio` recebe todos
  os ids e grava num INSERT só, tudo ou nada; `naoGravados` diz quais não existiam mais, e a tela os lista
  pelo valor. Exceção lançada = nenhum registro confirmado.

---

## Estado do git

**Não existe snapshot confiável de estado de git em documento.** Rode `git status`,
`git branch --show-current` e `git log --oneline main..HEAD` no início de qualquer trabalho — a
política está em §Workflow Git. Uma versão anterior deste arquivo mantinha um snapshot com número
de commit; ele envelheceu em dias e só servia para induzir erro.

Único fato histórico que vale guardar: se um `src/middleware.ts` vazio reaparecer, ele conflita com
`src/proxy.ts` (o arquivo real e funcional no Next 16) e deve ser removido — já aconteceu antes.

E o caso oposto, que parece o mesmo e não é: **editar `src/proxy.ts` com o `next dev` no ar faz o
servidor responder 500 em toda rota com `Could not parse module '[project]/src/middleware.ts',
file not found`**. Não falta arquivo nenhum — é o recarregamento do Turbopack (Next 16.2.12).
Reinicie o `next dev`. **Não crie `src/middleware.ts` para "resolver"**: ele conflitaria com o
proxy. Reproduzido duas vezes em 2026-09-23.

---

## Referências

- [README.md](README.md) — o que o produto faz, telas, formatos de CSV aceitos, roteiro de teste.
- [ARCHITECTURE.md](ARCHITECTURE.md) — módulos, dependências, fluxos de dados completos,
  duplicações, inconsistências arquiteturais e recomendações detalhadas.
- [PLANEJAMENTO.md](PLANEJAMENTO.md) — planejamento da evolução pós-v0: onde o produto vai, o que
  está autorizado a acontecer em seguida e o que ainda não está decidido. **Leia antes de propor
  mudança estrutural em ingestão, schema ou domínio** — a Etapa 1 já avaliou várias direções e
  registrou por que umas foram escolhidas e outras adiadas. Cada afirmação lá é marcada como fato,
  decisão, hipótese ou decisão aberta; não trate hipótese como requisito.
- [AGENTS.md](AGENTS.md) — aviso sobre breaking changes do Next.js 16 (importado no topo deste
  arquivo).
