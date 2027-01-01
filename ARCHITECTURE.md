# Atlas — Arquitetura

> ⚠️ **Escopo deste documento**: ele descreve a arquitetura **real e atual**
> do projeto, como implementada no código da `main`. Não é uma arquitetura
> alvo/idealizada — onde o sistema tem inconsistências, duplicações ou
> soluções ad-hoc, isso está registrado aqui de propósito. Antes de assumir
> que uma afirmação daqui continua verdadeira, confira o código: uma auditoria
> já encontrou afirmações deste arquivo que haviam ficado falsas, e
> documentação desatualizada é bug, não tarefa cosmética.
>
> Para o que o produto faz e como usar, ver [README.md](README.md).

---

## 1. Visão geral

Atlas é uma aplicação Next.js (App Router) monolítica, sem backend separado: as "rotas de API"
do próprio Next.js fazem o papel de backend, falando diretamente com um banco Postgres gerenciado
(Supabase). Não há fila, worker, cache ou serviço externo além do banco.

```
Browser ──▶ Next.js (App Router)
              ├─ Server Components  ──┐
              ├─ Server Actions      ─┼──▶ Supabase (service_role) ──▶ Postgres
              ├─ API Routes         ──┘
              └─ Middleware (proxy.ts) — gate de autenticação (e-mail + senha, cookie assinado)
```

Não existe camada de repositório/DAO. A query é montada com o client Supabase direto do lugar que
precisa do dado — Server Component, Server Action ou API Route. Isso é uma escolha real do projeto,
não um detalhe escondido: qualquer mudança de schema exige localizar todos os pontos de chamada
manualmente (ver §7).

O que existe é uma camada fina de **política**, `lib/supabase-io.ts`, que toda chamada atravessa —
prazo, classificação de falha e paginação. Ela não conhece tabela nem coluna, então não substitui
um repositório; ela impede que cada ponto de chamada invente o próprio tratamento de erro (ver §2).

---

## 2. Módulos / domínios

| Módulo | Arquivos | Responsabilidade |
|---|---|---|
| **Autenticação** | `src/proxy.ts`, `src/app/api/login/route.ts`, `src/app/api/logout/route.ts`, `src/app/login/page.tsx`, `src/lib/sessao.ts`, `src/lib/credenciais.ts` | Gate por credencial única de duas partes (`APP_EMAIL` + `APP_PASSWORD`) + cookie httpOnly **assinado (HMAC-SHA256)** de 30 dias + rate limiting em memória. Saída por `POST /api/logout`, que apaga o cookie deste navegador. Nome do cookie em `COOKIE_SESSAO` (`lib/sessao.ts`). **Não são contas de usuário** — ver §9 |
| **Ingestão de CSV** | `src/app/api/upload-csv/route.ts`, `src/app/api/upload-csv/confirmar/route.ts`, `src/lib/csv-import.ts`, `src/app/upload/page.tsx` | Parse, normalização, validação (prévia e confirmação), dedup e gravação de títulos importados |
| **Domínio de priorização** | `src/lib/prioridade.ts`, `src/lib/templates.ts`, `src/types/index.ts` | Cálculo de urgência/score, agrupamento por cliente, geração de mensagens |
| **Formatação de exibição** | `src/lib/format.ts` | Moeda, plural, telefone, data de calendário sem passar por fuso, hora, rótulo de vencimento ("12 dias em atraso", "vence amanhã") e `instanteDoBanco` — que lê como UTC o `timestamp` sem fuso que o banco devolve (ver §10) |
| **Calendário da empresa** | `src/lib/fuso.ts` | Que dia é hoje na empresa, dias entre duas datas, início do dia. Fonte única: ninguém mais usa `getDate`/`setHours` para decidir dia. Validado em `next.config.ts` |
| **Último contato** | `src/lib/contato.ts` | Último contato por cliente a partir de `interacoes.data_envio`, o rótulo "hoje às 10:32" / "há 3 dias" e o rótulo de retorno à fila (`rotuloReentrada`). Apresentação, não regra de negócio: "hoje" usa o mesmo relógio de `calcularDiasAtraso`. O domínio chama de `promessa_vencida` também a promessa PARA HOJE; o rótulo a distingue ("promessa para hoje"), porque no próprio dia ela não foi quebrada |
| **Linha do tempo do título (auditoria)** | `src/lib/linha-do-tempo.ts`, `src/components/LinhaDoTempo.tsx`, `src/app/clientes/[id]/page.tsx` | "De onde veio isto" em cada título do histórico do cliente: arquivo e linha (`importacoes` + `titulos.importacao_id`/`importacao_linha`), mapeamento de colunas e como valor/data foram lidos (`importacoes.leitura`), a linha do arquivo como veio (`importacao_linhas.original`, migration-05), cada interação com o texto montado e a fotografia do envio (número, nome, link, cálculo e versão da regra no momento — `lib/fotografia.ts`), a hora em que o resultado foi marcado (`resultado_em`), o pagamento (`resolvido_em`) e o cálculo de prioridade **de hoje**. Cada evento cita a tabela/coluna de onde saiu. O que não está gravado vai para "O que o Atlas não registrou" — nunca é preenchido com suposição. A leitura dos lotes falhar não derruba a página: o título diz que a origem não pôde ser lida agora. Ver PLANEJAMENTO.md, "Trilha de auditoria" |
| **Leitura de resposta HTTP (navegador)** | `src/lib/resposta-http.ts` | `chamarApi` / `lerResposta`: o que as telas de login, importação e dados usam no lugar de `fetch` + `res.json()`. Classifica a resposta em ok, erro com corpo, sessão expirada (desvio para `/login`), sem conexão e corpo inválido. Nunca rejeita. A frase final é de quem chama |
| **Lista do dia (apresentação)** | `src/app/page.tsx`, `src/components/FilaCobranca.tsx`, `src/components/ClienteLinha.tsx`, `src/components/CobrarHoje.tsx`, `src/components/DivisaoPorPrazo.tsx`, `src/components/RecorteDaFila.tsx` (contexto do filtro, lido pela fila e acionado pelos valores), `src/lib/filtro-da-fila.ts`, `src/components/EvolucaoDaCarteira.tsx`, `src/components/DistribuicaoDosVencimentos.tsx`, `src/components/GraficoRecuperado.tsx`, `src/components/HistoricoDeCobrancas.tsx`, `src/components/MaioresDevedores.tsx`, `src/components/AtividadeRecente.tsx`, `src/components/graficos/`, `src/lib/resumo-do-dia.ts`, `src/lib/carteira.ts`, `src/lib/evolucao-da-carteira.ts`, `src/lib/cobrancas-por-dia.ts`, `src/lib/nivel-de-prioridade.ts` | Abertura com o total a cobrar hoje por prazo e o progresso do dia; cinco indicadores sempre visíveis (`resumo-do-dia.ts`, universo = a FILA); gráficos da carteira inteira (`carteira.ts`, universo = todo não pago) e do recuperado por dia, que reaproveitam os títulos da fila e a apuração de `recuperacao.ts`. Dois gráficos leem por conta própria, cada um num `Suspense` para não atrasar a fila: a evolução da carteira (pagos + os dois últimos apagamentos) e o histórico de cobranças (`interacoes` dos últimos 30 dias); falha de um deles vira aviso no painel. Abaixo, "Atividade recente" com duas leituras curtas (`ler` + limite, 3 importações e 5 registros de `interacoes`) que falham sozinhas sem derrubar a fila. Renderiza a fila priorizada como TABELA, uma linha por cliente, com filtro por prazo e busca por nome no navegador (só escondem linhas), e captura as ações. Cada linha mostra o último contato e, se for o caso, por que o título voltou à fila, e o nível Crítica/Alta/Média/Baixa (`nivel-de-prioridade.ts`, só exibição, calculado em `FilaCobranca` sobre a fila inteira). Com linha aberta, a ordem da tela espera (`lib/ordem-em-uso.ts`); releitura que falha mantém a lista anterior com aviso (`UltimaLeitura.tsx`). A linha expande para a mensagem consolidada, o envio pelo WhatsApp e os títulos individuais, onde o resultado é registrado. "Pago" pede confirmação |
| **Avisos flutuantes** | `src/components/Avisos.tsx` | Provedor no layout (`useAvisos`) para a confirmação de um registro. Fica fora da fila porque a revalidação tira da tela a linha que acabou de ser registrada |
| **Histórico do cliente** | `src/app/clientes/[id]/page.tsx` | Leitura de títulos + interações de um cliente, com situação e urgência de cada título |
| **Mutação de estado** | `src/actions/index.ts` | Server Actions: registrar envio, atualizar status de título |
| **Administração** | `src/app/dados/page.tsx`, `src/app/api/dados/route.ts` | Estatísticas agregadas + limpeza destrutiva de dados (protegida por frase de confirmação) |
| **Acesso a dados** | `src/lib/supabase.ts` | Client Supabase único (service_role), lazy-init via Proxy |
| **Política de I/O** | `src/lib/supabase-io.ts` | Prazo (8s leitura / 15s escrita), classificação infra × banco, paginação por cursor, e leitura que lança em vez de devolver vazio |
| **Sistema visual** | `src/app/globals.css`, `src/components/ui/`, `src/components/Marca.tsx`, `src/app/icon.svg` | Tokens semânticos em `@theme` — cor (superficie, borda, texto, marca, risco, atencao, breve, aberto), escala de tipo nomeada por papel (micro→manchete-larga, cada degrau com altura de linha e tracking) três alturas de sombra e o movimento (fim do arquivo) — mais as primitivas que os consomem: `Pagina`, `CabecalhoPagina` (o h1), `Painel`, `Aviso`, `KpiCard`, `Badge`, `Placa`, `Botao`/`estiloBotao`, `BotaoIcone`, `Icone`, `Seletor`, `Barra` e `AnimatedNumber`/`AnimatedCurrency` (contador por cima do valor real, sem render por quadro). Gráficos próprios em SVG/HTML (`components/graficos/`), sem biblioteca. `app/template.tsx` dá a entrada suave de cada tela. Uma família, Inter; `.numero` liga `tabular-nums`. Telas usam token, nunca cor ou tamanho literal. Todas as telas estão no sistema desde 2026-09-23; direção visual atual (casca verde-escura, esmeralda, painéis brancos com sombra leve) desde 2027-01-01 |
| **Limite de tentativas** | `src/lib/rate-limit.ts` | Janela, contagem por chave e expurgo das entradas expiradas, com o "agora" injetável. Estado por processo — não sobrevive a restart nem é compartilhado entre instâncias |
| **Gravação da importação** | `src/lib/importacao.ts` | Máquina de estados que grava um lote convivendo com o índice único: conflito vira duplicata, e a conciliação final diz o que de fato ficou no banco. Recebe as operações de banco como parâmetro (`Portas`), então é testável com dublês |
| **Layout / navegação** | `src/app/layout.tsx`, `src/components/Navbar.tsx`, `src/components/NavbarWrapper.tsx`, `src/app/loading.tsx`, `src/app/error.tsx`, `src/app/not-found.tsx`, `src/app/{login,upload,dados}/layout.tsx` | Casca visual: barra lateral escura a partir de 1024px, barra no topo abaixo disso (com "Sair"; no celular, ícones e o nome da tela atual), link de pular para o conteúdo, provedor de avisos, título da aba por tela (`%s · Atlas`), carregamento, erro e 404 próprios. Esconde a barra no login e em `/testar`. Os `layout.tsx` de rota existem só para o título: página Client Component não exporta `metadata` |

Os módulos sem acesso direto ao banco são **priorização** (`lib/prioridade.ts` +
`lib/templates.ts`), **ingestão de CSV** (`lib/csv-import.ts`), **formatação** (`lib/format.ts`) e
**gravação da importação** (`lib/importacao.ts`). Os três primeiros são puros: recebem dados
carregados e devolvem dados derivados. `lib/importacao.ts` é diferente — ele orquestra I/O, mas
**recebe as operações como parâmetro** em vez de importar `lib/supabase.ts`, o que o torna
exercitável com dublês sem subir servidor.

`lib/recuperacao.ts` é misto de propósito — a apuração (`somarRecuperado`,
`inicioJanelaRecuperacao`) é pura e testada; só `lerRecuperado` toca o banco, e é fino (`totalRecuperado` é ele sem o dia a dia).

`lib/supabase-io.ts` é a única exceção deliberada ao "não existe camada de acesso a dados" (§12):
ele **não** conhece tabela, coluna nem regra de negócio, e quem chama continua montando a query com
`lib/supabase.ts` diretamente. O que ele centraliza é política — prazo, o que conta como "o banco
está fora", e paginação. Existe porque a alternativa (repetir `if (error)` em cada chamada) é
justamente o que falhou: `?? 0` espalhado por `/api/dados` transformava apagão em R$ 0,00.

**Onde há teste automatizado**: `prioridade.test.ts`, `csv-import.test.ts`, `recuperacao.test.ts`,
`leitura-planilha.test.ts`, `situacao.test.ts`, `supabase-io.test.ts`, `importacao.test.ts`, `sessao.test.ts`, `rate-limit.test.ts`, `credenciais.test.ts`,
`resposta-http.test.ts`.
`format.test.ts`, `contato.test.ts`. `lib/templates.ts` **não tem** testes. Nenhuma rota,
Server Action ou componente React tem cobertura — a verificação deles é manual (`npm run dev`) ou
via E2E ad-hoc.

---

## 3. Dependências entre módulos

```
app/page.tsx ──▶ lib/prioridade.ts ──▶ lib/templates.ts ──▶ types/index.ts
     │                │                                          ▲
     │                └──▶ FilaCobranca.tsx ──▶ ClienteLinha.tsx ──▶ actions/index.ts
     └──▶ lib/supabase-io.ts ──▶ lib/supabase.ts

upload/page.tsx ──▶ api/upload-csv (fetch) ──▶ lib/arquivo-csv.ts + lib/leitura-planilha.ts
                 │                              (──▶ lib/situacao.ts, lib/csv-import.ts) + lib/prioridade.ts
                 │                          └─▶ lib/supabase-io.ts ──▶ lib/supabase.ts
                 └─▶ api/upload-csv/confirmar (fetch) ──▶ lib/csv-import.ts
                                                       ├─▶ lib/importacao.ts  (I/O injetado)
                                                       └─▶ lib/supabase-io.ts ──▶ lib/supabase.ts
                       (as duas rotas compartilham validarLinhaRecebida E planejarImportacao —
                        paridade de validação e de contagem de duplicata por construção)

dados/page.tsx ──▶ api/dados (fetch) ──▶ lib/prioridade.ts (calcularDiasAtraso)
                                      └─▶ lib/supabase-io.ts ──▶ lib/supabase.ts

(todo "fetch" acima sai de lib/resposta-http.ts::chamarApi — login/page.tsx também)

clientes/[id]/page.tsx ──▶ lib/format.ts + lib/contato.ts + lib/supabase-io.ts ──▶ lib/supabase.ts
                       └─▶ lib/prioridade.ts (calcularDiasAtraso, categorizarTitulo — só para a
                           etiqueta de urgência; a ORDEM continua por data_vencimento)

app/page.tsx ──▶ lib/contato.ts (último contato por cliente, calculado no servidor)

lib/importacao.ts ──▶ lib/csv-import.ts + tipos de lib/supabase-io.ts
                   (NÃO importa lib/supabase.ts — recebe as operações de banco como parâmetro)

proxy.ts — isolado, não depende de nenhum módulo de domínio
```

Pontos a notar:

- **`lib/supabase.ts` é o nó compartilhado por quase todo o sistema** — 7 arquivos o importam
  diretamente (`actions/index.ts`, as 3 API routes, `page.tsx`, `clientes/[id]/page.tsx`,
  `lib/recuperacao.ts`). Não existe indireção de tabela/coluna entre eles.
- **`lib/supabase-io.ts` é atravessado por todos eles** — não substitui `lib/supabase.ts`, envolve
  a chamada com prazo, classificação de falha e paginação.
- **`lib/prioridade.ts` agora é usado pela Lista do Dia E por `/api/dados`** (para "valor
  vencido"). O histórico do cliente (`clientes/[id]/page.tsx`) usa só `calcularDiasAtraso` e
  `categorizarTitulo`, para pintar a urgência de cada título com a mesma escala da fila; a
  ORDENAÇÃO de lá continua cronológica (mais recente primeiro), não por urgência.
- **`ClienteCard.tsx` foi substituído por `ClienteLinha.tsx` em 2026-09-19** (a fila virou tabela);
  o registro abaixo é histórico. Antes disso ele existia no código
  (bem construído, com sua própria lógica de agrupamento e mensagem consolidada) mas não era
  importado por nenhuma página; a lista do dia renderizava títulos individuais direto. Era o maior
  gap entre o que o README descreve como comportamento do produto e o que de fato rodava.
- **As duas rotas de upload (`route.ts` e `confirmar/route.ts`) agora compartilham
  `lib/csv-import.ts`**: reconhecimento de coluna, normalização de valor/data/telefone e validação
  estrutural (`validarLinhaRecebida`) vivem lá. `confirmar/route.ts` não confia mais cegamente no
  payload que o browser reenvia — revalida cada linha antes de gravar (ver §9).

---

## 4. Fluxos de dados principais

### 4.1 Lista do dia (leitura + mutação)

```
Supabase: titulos JOIN clientes + interacoes(data_envio)   (status != pago)
                                                    ← o domínio é quem filtra a fila
   → priorizarTitulos()      [lib/prioridade.ts — estaNaFilaHoje decide quem entra;
                              calcula score, categoria, dias, mensagem, motivoReentrada]
   → agruparPorCliente()     [lib/prioridade.ts — agrupa por cliente_id, mensagem consolidada]
   → ultimoContatoPorCliente [lib/contato.ts — rótulo "hoje às 10:32" pronto, no servidor]
   → HomePage (Server Component)
   → FilaCobranca (tabela) → ClienteLinha (Client Component)
   → usuário clica "Enviar WhatsApp" ou marca status ("pago" pede confirmação)
   → Server Action (actions/index.ts)
   → grava em `interacoes` (sempre) e `titulos.status` (ao marcar resultado)
   → revalidatePath('/') + revalidatePath('/clientes', 'layout')
   → a tela é atualizada NA HORA (Server Function + revalidatePath, doc do Next 16): o título
     registrado sai da fila, e com o único título do cliente a linha inteira some
   → a confirmação do registro vai para o aviso flutuante (components/Avisos.tsx), fora da fila
```

**Evolução da carteira.** Não há foto diária do saldo no banco: a série é refeita de `criado_em` e
`resolvido_em` dos títulos que existem. Título apagado sumiria também do passado, então a série só
começa depois do último apagamento que atinge o período: pagamento de título já removido (interação
"pago" com `titulo_id` nulo), `importacoes.desfeita_em`, ou a data do título mais antigo (depois de
"Limpar tudo"). Nada antes de 2026-12-16, quando as limpezas ainda apagavam o histórico. Limitação: um
"Limpar pagos" recente encurta o gráfico; guardar uma foto diária resolveria, e exigiria tabela e job.

O embed `interacoes(data_envio)` traz só a data de cada contato, não a mensagem, e não muda a
paginação, que continua por `titulos.id`. O rótulo de contato é calculado no servidor porque
depende do relógio: calculado no navegador, servidor e navegador poderiam discordar sobre o fuso
na hidratação.

Não há cache de aplicação — cada carregamento da home é uma query nova ao Supabase
(`revalidate = 0`, `dynamic = 'force-dynamic'`).

### 4.2 Importação de CSV (dois passos, ligados por um lote no banco)

```
Passo 1 — prévia (nada entra em clientes nem em titulos):
  upload/page.tsx --POST--> /api/upload-csv
    → abre o arquivo (lib/arquivo-csv.ts): codificação, separador, aspas, cabeçalho — não abriu
      → 400 com a linha e o que fazer
    → interpreta (lib/leitura-planilha.ts::interpretar), que decide as colunas: `mapeamento` do formulário (escolhido na tela)
      > o do último lote 'confirmada' com a mesma assinatura de cabeçalho > aliases
      — nenhum completo → 200 { precisaMapeamento, colunasDoArquivo, amostras, sugestao,
        faltando, disputas } e PARA aqui, sem gravar nada. Duas colunas para o mesmo campo que
        discordam em alguma linha também param (`disputas`), mesmo com todos os campos achados
    → situação da linha (lib/situacao.ts): paga ou cancelada fica em `fora`; desconhecida, ou ordem
      dia/mês sem prova → 200 { precisaResposta } e PARA; a tela reenvia o arquivo com `respostas`
    → perfila a coluna de valor e a de vencimento (convenção numérica, ordem dia/mês)
    → normaliza valor/data/telefone com a decisão da coluna
    → valida linha a linha → checa duplicata (query só de leitura)
    → apaga prévias em 'previa' com mais de 24h (as linhas vão por cascata)
    → grava o LOTE: importacoes (status 'previa', leitura em jsonb) + importacao_linhas
      em inserts de 500; falhou no meio → apaga o lote e responde erro
    → lê o nome já cadastrado de cada telefone e calcula `fusoes` (fusoesPorTelefone)
    → separa `jaPagas` (igual a um título pago): vai para o lote, fora de `count` e dos totais
    → responde JSON com `importacaoId` + `jaPagas` + `amostra` (8 linhas) + relatório (breakdown, colunas
      detectadas, `leituraDetectada`, `origemMapeamento`, `mapeamento`, `fusoes`, erros); a
      `leitura` do lote guarda também `assinatura`, `origem`, `versao` e `respostas.situacoes` — é
      dela que sai a memória. Vão ainda `fora`, `maioresValores` e `acentosPerdidos`

Passo 2 — confirmação (grava no banco, EM LOTE):
  upload/page.tsx --POST--> /api/upload-csv/confirmar
    body: { importacaoId, linhasAutorizadas? } — lista malformada → 400 antes de reservar
    → reserva: update status='confirmando' where id and status in ('previa','interrompida')
      — 0 linhas = outra confirmação, já confirmada ou expirada → 409/404 com o motivo
    → lê importacao_linhas do lote (lerPaginado) e revalida cada uma (validarLinhaRecebida)
    → upsert de clientes em lotes de 500 (chave: telefone), deduplicados por telefone
    → lê títulos de TODOS os status dos clientes envolvidos, em lotes de 100 ids, paginado
    → planejarImportacao decide EM MEMÓRIA quem inserir, quem é duplicata (igual a um não pago),
      quem é `jaPagas` (igual a um pago e não autorizada) e que título antigo ganha número de nota
    → lib/importacao.ts::planejarComNotas: se há nota a anotar, rpc completar_notas (tudo ou nada),
      relê os títulos e decide de novo — outra importação pode ter anotado antes
    → insert de títulos em lotes de 500, cada um com importacao_id + importacao_linha
    → fecha o lote: 'confirmada' ou 'interrompida' (as linhas ficam nos dois casos — migration-05)
    → responde { resultado, count, duplicatas, jaPagas, notasCompletadas, naoGravadas, errors, message }
```

**O número de requisições não depende mais de N.** Antes eram 3 idas ao banco por linha (upsert,
consulta de duplicata, insert): 90 linhas custavam 270 requisições e 67s, com crescimento linear,
num endpoint que aceita até 20.000 linhas. Medido depois: 30 linhas 1,2s · 90 linhas 0,8s ·
300 linhas 1,5s · 20.000 linhas, cada uma de um cliente novo, 49s (prévia 39s), com 150 ms simulados
por ida ao banco (2027-01-01, Postgres local). A fórmula passou a ser `ceil(U/500) + ceil(U/100) + ceil(I/500)` requisições,
com U = clientes únicos e I = títulos a inserir.

A decisão de quem inserir vive em `lib/csv-import.ts::planejarImportacao` — domínio puro, coberto
por teste. Duas regras que a versão em lote precisa manter e que os testes protegem:

1. **Duplicata dentro do próprio arquivo.** O loop antigo acertava por acidente de ordem (a
   segunda linha igual consultava o banco depois de a primeira ter sido inserida). Agora a chave
   de cada título aceito entra num conjunto em memória.
2. **Telefone repetido no mesmo `upsert`** derruba o comando inteiro com SQLSTATE 21000
   ("ON CONFLICT DO UPDATE command cannot affect row a second time"). Deduplicar por telefone é
   obrigatório, não otimização.

**A garantia de não-duplicidade é do banco.** `idx_titulos_cobranca_unica`
(`supabase/migration-08-numero-da-nota.sql`, e também em `schema.sql` para bancos novos; substitui o
da migration-07, que não conhecia a nota) impede um segundo título não pago com o mesmo
(cliente, valor, vencimento, número da nota). `planejarImportacao` continua decidindo em memória, mas como
otimização e para *relatar* duplicatas — não como garantia: entre a consulta e o insert existe uma
janela, e ela foi explorada sem malícia nenhuma (duas abas). Medido antes do índice: duas
confirmações simultâneas de 40 linhas gravaram 80 títulos, ambas relatando "0 duplicatas"; na
versão linha a linha da `main`, 75.

Com o índice, o insert conflitante falha com **23505**, e `lib/importacao.ts::gravarLoteDeTitulos`
traduz isso para o que significa no domínio — "alguém já gravou isto" — reconsultando o que existe
e reenviando só o que falta. Esgotadas as tentativas, uma **conciliação final** relê o estado real:
o que está no banco é duplicata, e só o que falta de verdade é reportado como não gravado. Sem esse
passo o relatório inventava perda — medido: com 4 importações simultâneas de 120 linhas, as três
perdedoras diziam "100 não gravadas" com as 120 no banco.

O campo `duplicatas` soma as duas origens (detectadas na leitura + detectadas na gravação). A
contagem de gravados vem de `.select('id')` no insert, ou seja, do que o banco aceitou, não do que
foi pedido.

Validado com o índice aplicado: **2 confirmações simultâneas × 40 linhas → 40 títulos** (uma
reporta 40 gravados, a outra 40 duplicatas) e **4 × 120 → 120 títulos**; todas as requisições
respondem `completo`, com `count + duplicatas + naoGravadas` fechando (hoje a soma inclui também `jaPagas`), e nenhuma apresenta erro ao
usuário — porque não houve erro, só duas pessoas importando o mesmo arquivo.

**Contrato de resposta** — `resultado` é `completo` | `parcial` | `indisponivel`. HTTP 200 para os
dois primeiros (rejeição de linha por dado ruim é resposta legítima de import em lote); **503**
para `indisponivel`. Como a gravação não é transacional, um 503 pode vir com `count > 0`: parte
entrou antes da queda. A resposta diz quantos, e reimportar o mesmo arquivo é seguro — a checagem
de duplicata torna a operação idempotente. Verificado de ponta a ponta: 500 de 600 gravados numa
queda injetada, reimportação inseriu exatamente os 100 que faltavam e contou 500 duplicatas.

Sequela conhecida e benigna de uma importação interrompida: os clientes do lote são criados antes
dos títulos, então pode sobrar cliente sem título nenhum. Ele não aparece em lugar nenhum da UI
(tudo parte de `titulos`), só infla a contagem de clientes em `/dados`, e a reimportação o
reaproveita pelo telefone.

**Na tela** (`upload/page.tsx`): as duas chamadas passam por `lib/resposta-http.ts::chamarApi`, e a
prévia mostra, além das contagens, a `amostra` das primeiras linhas como o
servidor as leu — o lugar de perceber um valor ou uma data interpretados errado antes de gravar.
Erro da confirmação que não traz relatório aparece na própria prévia, ao lado do botão; o 503 com
relatório continua indo para a tela de resultado.

Até 2026-12-08 o dado a persistir saía do servidor (passo 1), passava pelo browser e voltava
(passo 2), e por isso **não era confiável**. Agora ele fica no banco, no lote, e o browser só
escolhe qual lote confirmar — mas a revalidação nas duas pontas continua. Os dois passos aplicam a mesma
`lib/csv-import.ts::validarLinhaRecebida`: o passo 1 como portão final antes de prometer ao
usuário "N títulos prontos", o passo 2 como borda de confiança antes de gravar. Chamar a mesma
função nos dois lugares garante por construção que a prévia nunca aprove uma linha que a gravação
recuse — antes cada lado tinha regras próprias (telefone `>= 8` dígitos vs. `10-15`) e a diferença
virava descarte silencioso na hora de gravar.

### 4.3 Histórico do cliente (somente leitura)

```
Supabase: clientes (by id) + titulos JOIN interacoes (by cliente_id)
   → clientes/[id]/page.tsx (Server Component, renderização direta)
```
A ordenação por urgência não existe aqui — a exibição é por `data_vencimento` (mais recente
primeiro). `lib/prioridade.ts` entra só para a etiqueta de urgência de cada título
(`calcularDiasAtraso` + `categorizarTitulo` + `tomDoPrazo`), a mesma escala de cor da fila.
As horas das interações passam por `instanteDoBanco` (ver §10): `data_envio` é `timestamp` sem
fuso, e ler como hora local as adiantava três horas.

Detalhe que parece um erro e não é: a **consulta** ordena por `id`, não por `data_vencimento`. É
exigência da paginação por cursor (a chave precisa ser única e estável, e `data_vencimento` não é);
a ordem de exibição é reaplicada em memória depois de ler tudo. Não "conserte" trocando o
`order('id')` da query pelo `order('data_vencimento')` — isso reintroduz leitura truncada.

### 4.4 Administração de dados (`/dados`)

```
dados/page.tsx (Client Component)
   --fetch GET--> /api/dados        → agregações (count/sum) + lib/recuperacao.ts::totalRecuperado
   --fetch DELETE--> /api/dados?modo=tudo|concluidos → apaga linhas em cascata manual
                     modo=concluidos apaga SOMENTE status='pago' (ver §5)
                     modo=tudo exige a frase "EXCLUIR TUDO" no corpo (ver §9) — e a TELA
                     só a envia depois que a pessoa a digita
```

dados/page.tsx → components/ImportacoesRecentes.tsx (Client Component)
   --fetch GET--> /api/importacoes          → últimos 20 lotes confirmada/interrompida/
                                              confirmando/desfeita (ler + limit; não soma nada)
   --fetch GET--> /api/importacoes/[id]     → PRÉVIA do desfazer: títulos do lote (lerPaginado)
                                              + quais abertos têm interação (lerPaginado, lotes
                                              de 100 ids) → lib/desfazer-importacao::planoDoDesfazer
   --fetch POST-> /api/importacoes/[id]/desfazer
                 → supabase.rpc('desfazer_importacao') via `gravar` (sem retry)
                   NUMA transação no Postgres (migration-04):
                   lock do lote (for update) → status precisa ser confirmada|interrompida
                   lock dos títulos do lote (for update)
                   delete titulos where aberto and not exists interacoes
                   delete clientes que ficaram sem título
                   delete importacao_linhas do lote → status 'desfeita', desfeita_em
                 → lib/desfazer-importacao::lerRelatorioDoDesfazer (campo torto = 500, nunca zero)
```
Os únicos fluxos do sistema em que a UI é Client Component chamando uma API Route via `fetch` em vez
de Server Component + Server Action. O desfazer seguiu o padrão da tela onde mora.

**Por que o desfazer é uma função no banco, e o resto do sistema não é.** A regra "sai só o que
não tem interação" e o delete precisam ser a mesma decisão. Em duas requisições, uma mensagem
registrada entre a leitura e o delete apagaria o título e, em cascata, o histórico — a prova da
cobrança. O PostgREST não expõe transação entre requisições. Medido num Postgres 16 local: com a
função segurando o lock, um `insert` em `interacoes` do mesmo título espera e depois falha por FK
(o `registrarEnvio` lança e a tela mostra a falha), em vez de sumir calado. É a primeira RPC do
projeto; a política de prazo e falha continua a de `supabase-io`.

**`GET /api/dados` responde 200 com as estatísticas ou 503 `{ error, indisponivel: true }`.** Não
existe resposta intermediária: se qualquer uma das leituras falhar, a rota inteira devolve 503. Sete
números certos e um errado, exibidos juntos como se todos fossem verdade, é pior do que dizer que a
tela está indisponível. A única exceção é `valorRecuperado`, que continua podendo vir `null` (UI
mostra "—") quando o banco responde que a coluna `resolvido_em` não existe — isso é limitação
conhecida de schema, não ausência de informação.

A zona de perigo só é desenhada quando **há estatísticas lidas e a tela não está recarregando**:
era possível ver "0 títulos" por falha de leitura e clicar em "Limpar tudo" logo abaixo. A condição
anterior ("esconder quando houver erro marcado") não bastava: sem sessão, `GET /api/dados` chega
como 200 com o HTML do login, nenhum erro era marcado e os botões ficavam na tela. Sessão expirada
tem aviso próprio, com "Entrar de novo" em vez de "Tentar de novo".

---

### 4.5 Teste sem banco (`/testar`)

```
TesteDePlanilha (navegador) → lib/ensaio.ts
    → abrirCsv / interpretar      (a mesma leitura da prévia, §4.2)
    → planejarImportacao          (sem títulos existentes: só duplicata interna)
    → priorizarTitulos / agruparPorCliente (a mesma lista do dia, §4.1)
```

Não há requisição: o arquivo nunca sai do navegador. Por isso `ensaio.ts`, e tudo o que ele importa,
precisa continuar sem `lib/supabase.ts` e sem API de Node. Com `ATLAS_MODO_TESTE=1`, `src/proxy.ts`
serve só `/testar`, sem login, e recusa todo método além de GET/HEAD. Sem a variável, `/testar` fica
atrás do login como as outras telas.

## 5. Onde estão as regras de negócio

| Regra | Onde vive | Observação |
|---|---|---|
| Categorização por urgência (>7d atraso / 1-7d / vence em ≤3d) | `lib/prioridade.ts::categorizarTitulo` | Fonte oficial do domínio — reaproveitada em `api/upload-csv/route.ts` e `api/dados/route.ts` |
| Score de priorização (`dias × valor`) | `lib/prioridade.ts::priorizarTitulos` | Único lugar que calcula score |
| Agrupamento por cliente + mensagem consolidada | `lib/prioridade.ts::agruparPorCliente`, `lib/templates.ts::gerarMensagemConsolidada` | Centralizado **e renderizado** (`ClienteLinha.tsx`, na expansão da linha) |
| Templates de mensagem | `lib/templates.ts` | Centralizado |
| Reconhecimento de colunas do CSV (aliases) | `lib/csv-import.ts::COLUMN_ALIASES` | Só a prévia usa — a confirmação lê linhas já normalizadas do lote. Último recurso: vem depois da escolha da tela e da memória |
| O que desfazer tira e preserva, relatório da função | `lib/desfazer-importacao.ts` | Domínio puro, testado. A regra executada de verdade mora em `desfazer_importacao` (migration-04); a prévia aqui só informa a confirmação |
| Mapeamento escolhido e lembrado, telefones que juntam nomes | `lib/mapeamento.ts` | Domínio puro, testado. A memória é `importacoes.leitura` dos lotes confirmados, sem tabela própria |
| Normalização de valor/data/telefone do CSV | `lib/csv-import.ts` | Módulo de domínio sem I/O, testado (`csv-import.test.ts`). Recusa o **impossível** (mês 25, dia 32) e resolve o **inequívoco** (`1.234.567` = milhar; `55` inicial só é DDI se o número tiver 12–13 dígitos). O **ambíguo** (`"1.500"`, `03/04/2026`) é decidido pela **coluna** (`perfilarColunaValor`, `perfilarColunaData`) quando ela tem prova; sem prova, valor ambíguo é recusado com motivo e data vira pergunta — ver PLANEJAMENTO.md §5.3 |
| Abrir o arquivo (codificação, aspas, cabeçalho) | `lib/arquivo-csv.ts` | Domínio puro. Recusa o arquivo inteiro com motivo; `linha` é a linha física |
| O título da planilha ainda é devido? | `lib/situacao.ts` | Domínio puro, testado. Pago e cancelado ficam fora; desconhecido vira pergunta |
| Destino de cada linha e o que se pergunta | `lib/leitura-planilha.ts::interpretar` | Domínio puro, testado com 63 planilhas. `VERSAO_DA_LEITURA` invalida memória confirmada sem as perguntas atuais |
| Revalidação estrutural de linha recebida | `lib/csv-import.ts::validarLinhaRecebida` | Usada por `confirmar/route.ts` antes de gravar — não existia antes |
| Regra de duplicata na importação | `lib/csv-import.ts::planejarImportacao` (decisão) **+** `idx_titulos_cobranca_unica` no Postgres (garantia) | Uma implementação só, chamada pela prévia e pela confirmação. A garantia real é do banco — a checagem em memória serve para relatar e evitar ida desnecessária |
| "Valor vencido" nas estatísticas administrativas | `api/dados/route.ts` (via `calcularDiasAtraso`) | Reaproveita a fonte oficial — antes comparava strings ISO com lógica própria |
| Formatação de exibição (moeda, datas, hora do banco) | `lib/format.ts` | Centralizado — a moeda era reimplementada em 6 arquivos. `instanteDoBanco` lê `timestamp` sem fuso como UTC (ver §10) |
| "Pago" pede confirmação antes de gravar | `components/ClienteLinha.tsx::ConfirmacaoDePago` | **Só na interface.** `atualizarStatusTitulo` grava ao ser chamada, sem confirmação própria |
| Data de promessa é hoje ou depois | `components/ClienteLinha.tsx::FormularioPromessa` | **Só na interface.** A Server Action aceita qualquer data; uma data passada faria o título voltar na hora como "promessa vencida" |
| Autenticação | `proxy.ts` + `api/login/route.ts` | Rate limiting em memória + comparação constant-time |

A regra de negócio mais importante do sistema (o que é "urgente") tem uma única implementação,
reaproveitada em todos os pontos que precisam dela — inclusive `ClienteLinha.tsx`, que usa
`titulo.categoria` em vez de re-derivar os cortes (durante um período ele reimplementava `> 7` /
`>= 1 && <= 7` por conta própria, apesar deste documento afirmar o contrário).

### Ciclo de vida do título (regra central, adicionada no ciclo "ciclo operacional")

**Só `pago` é terminal.** `promessa` e `sem_resposta` tiram o título da fila temporariamente:

| Status | Sai da fila? | Volta quando |
|---|---|---|
| `aberto` | não, se urgente | — |
| `promessa` | até `data_promessa` | a data prometida chega |
| `sem_resposta` | até `silenciado_ate` | o silêncio expira (`DIAS_SILENCIO_SEM_RESPOSTA`) |
| `pago` | permanentemente | nunca |

Quem decide é `lib/prioridade.ts::estaNaFilaHoje`, avaliado **na leitura** — não existe cron,
worker ou fila. A home busca `.neq('status','pago')` e o domínio filtra. Um título que reentra
entra mesmo com vencimento distante: o compromisso assumido vence o corte de "ainda não é urgente".

"Chegou" é **hoje ou no passado**, então uma promessa registrada para o próprio dia **não tira o
título da fila**. O domínio chama esse caso também de `promessa_vencida`; é a tela que o distingue
("promessa para hoje", em `lib/contato.ts::rotuloReentrada`), porque no próprio dia a promessa não
foi quebrada.

**Consequência que já quebrou código**: "concluído" deixou de ser `status != 'aberto'`. Toda query
que significa "ainda devido" usa `status != 'pago'`. O `DELETE ?modo=concluidos` apagava
`.neq('status','aberto')` — o que passaria a destruir títulos em follow-up junto com o histórico
deles.

---

## 6. Duplicações (resolvidas e restantes)

**Já resolvidas** (acumulado dos ciclos anteriores):

- Formatação de moeda — centralizada em `lib/format.ts::formatarMoeda`, reaproveitada pelos 6
  arquivos que antes reimplementavam `toLocaleString('pt-BR', {style:'currency', currency:'BRL'})`.
- Corte de urgência (categorização) — `api/upload-csv/route.ts` (breakdown da prévia) e
  `api/dados/route.ts` (`valorVencido`) agora chamam `lib/prioridade.ts::categorizarTitulo` /
  `calcularDiasAtraso` em vez de reimplementar o corte cada um à sua maneira.
- Reconhecimento de coluna e normalização de CSV — movidos de `api/upload-csv/route.ts` para
  `lib/csv-import.ts`, reaproveitado por `confirmar/route.ts` para revalidar (ver §9).
- `ClienteCard` (hoje `ClienteLinha`) recalculava a faixa de urgência a partir de `diasAtrasoMax` em vez de usar
  `categoriaMaisUrgente` (já calculado por `agruparPorCliente`) — agora reaproveita o campo.

**Ainda existem, por razão explícita:**

- **`lib/templates.ts::gerarMensagemConsolidada`** (ramo de título único) ainda recalcula dias de
  atraso com a mesma lógica de `calcularDiasAtraso` em vez de importá-la — `lib/templates.ts` é
  importado por `lib/prioridade.ts`, então importar na direção contrária criaria um ciclo entre os
  dois módulos. Resolver isso exigiria mover `calcularDiasAtraso` pra um terceiro módulo — trade-off
  não feito por afetar a localização de uma regra de domínio central sem ganho
  imediato (as duas implementações são idênticas, não há evidência de terem divergido).
- ~~**Regra de duplicata de título** implementada duas vezes~~ — **resolvido**: prévia e confirmação
  chamam a mesma `lib/csv-import.ts::planejarImportacao`. A confirmação continua reconsultando o
  banco (o estado pode ter mudado desde a prévia), mas a *decisão* é uma função só, e a *garantia*
  passou a ser o índice único. Efeito colateral bom: a prévia passou a enxergar duplicata dentro do
  próprio arquivo, que antes ela não via — um CSV com a linha repetida anunciava "2 prontos" e a
  gravação importava 1.
- **Detecção de separador de CSV em duas implementações**: uma ingênua no browser
  (`upload/page.tsx::analisarCSVLocal`, só olha se a primeira linha contém `;`, tab ou `|` — senão
  assume vírgula —, usada só pra um preview instantâneo antes do POST) e outra via PapaParse no
  servidor (autoritativa). Podem divergir em arquivos com campos entre aspas — impacto baixo porque
  o preview do browser é só informativo, o servidor decide de verdade.
- **Data local em `YYYY-MM-DD` em dois lugares**: `lib/format.ts::dataLocalISO` (exportada, usada
  pela exibição) repete `paraDataLocalISO`, que é privada de `lib/prioridade.ts`. Quatro linhas
  idênticas; exportar a do domínio só para a exibição importar pareceu pior do que a repetição.
- **A frase "EXCLUIR TUDO" em dois lugares**: `api/dados/route.ts` (que valida) e
  `dados/page.tsx` (que pede para a pessoa digitar). A rota não pode ser importada pelo navegador.
  Se divergirem, a exclusão falha com 400 — o erro seguro.

---

## 7. Pontos de acoplamento

- **Acoplamento direto ao Supabase em 7 arquivos** — nomes de tabela e coluna como strings soltas
  espalhadas pelo código (`.from('titulos')`, `.eq('status', 'aberto')`, etc.). `lib/supabase-io.ts`
  não reduz esse acoplamento: ele envolve a chamada com política, mas não conhece tabela nem coluna.
- **A paginação por cursor exige `id` no `select` e `order('id')`** em toda leitura de lista. É um
  acoplamento novo, imposto pelo tipo (`T extends { id: string }`) para não ser esquecido. Quem
  precisar de outra ordem para exibir tem de reordenar em memória (ver `clientes/[id]/page.tsx`).
- **UI acoplada ao shape das respostas de API por convenção, não por tipo compartilhado** —
  `upload/page.tsx` declara `PreviewResult`/`ConfirmResult`/`LinhaValida` e `dados/page.tsx`
  declara `Stats` manualmente, duplicando (sem importar) o formato que as rotas de API realmente
  retornam. Uma mudança no backend não quebra a compilação do front — só quebra em runtime.
- **`revalidatePath('/')` / `revalidatePath('/clientes', 'layout')` hardcoded** em
  `actions/index.ts` — a Server Action conhece explicitamente as rotas da aplicação.
- **O formato do `select` é declarado à mão** (`TituloDaFila` em `page.tsx`,
  `TituloComHistorico` em `clientes/[id]/page.tsx`), montado sobre `types/index.ts` — o
  compilador não pega divergência entre o tipo e o que o PostgREST devolve de fato. (O histórico
  redefinia o shape inteiro do título inline; desde 2026-09-23 usa os tipos compartilhados.)

---

## 8. Inconsistências arquiteturais

- **Padrão de leitura de dados não é único**: a maioria das páginas é Server Component com query
  direta ao Supabase (`page.tsx`, `clientes/[id]/page.tsx`); `dados/page.tsx` é a exceção — Client
  Component que busca via `fetch` numa API Route. Não há critério registrado em código para quando
  usar um ou outro.
- **Padrão de mutação não é único**: parte do sistema usa Server Actions
  (`actions/index.ts`, chamado pelas linhas da lista do dia); parte usa API Routes chamadas via
  `fetch` no client (`/api/dados` DELETE, `/api/upload-csv*` POST) ou por formulário comum
  (`/api/logout`, que funciona sem JavaScript). Os padrões coexistem.
- ~~Fonte de verdade da urgência dividida~~ — **resolvido**: `api/upload-csv/route.ts` e
  `api/dados/route.ts` agora chamam `lib/prioridade.ts` em vez de decidir por conta própria.
- ~~Validação de negócio existe só no passo de prévia~~ — **resolvido**: `confirmar/route.ts`
  agora revalida estruturalmente cada linha (`lib/csv-import.ts::validarLinhaRecebida`) antes de
  gravar, em vez de confiar no payload que o browser reenvia (ver §9).

---

## 9. Observações de segurança

### Já corrigido (acumulado)

- **O cookie de sessão era a string literal `1`, e o gate o aceitava como prova de
  autenticação.** `src/proxy.ts` comparava `request.cookies.get('atlas_auth')?.value === '1'`, e
  `api/login` gravava exatamente esse valor. Como o cookie não era assinado nem vinculado à senha,
  **qualquer requisição com `Cookie: atlas_auth=1` entrava sem nunca ver `APP_PASSWORD`** — inclusive
  `GET /api/dados` (nome, telefone e valores de todos os clientes) e `DELETE /api/dados?modo=tudo`,
  cuja frase de confirmação está no código versionado. A comparação constant-time da senha e o rate
  limiting protegiam uma porta que ninguém precisava atravessar. Não estava registrado em lugar
  nenhum: o README afirmava que "um cookie seguro é salvo por 30 dias".
  **Corrigido em `src/lib/sessao.ts`**: o valor passou a ser `v1.<expiraEm>.<HMAC-SHA256>`, com a
  chave derivada de `APP_PASSWORD` (sem env var nova — uma variável obrigatória a mais quebraria
  todo deploy existente) e a expiração **dentro da carga assinada**, porque o `maxAge` do cookie é
  só uma instrução ao navegador e quem monta a requisição à mão não a obedece. Verificado de ponta a
  ponta contra o servidor: cookie `=1`, assinatura adulterada e validade esticada recebem 307 para
  `/login`; o cookie legítimo atravessa. Efeito colateral deliberado: trocar `APP_PASSWORD` encerra
  todas as sessões em curso.
- **`lib/supabase.ts` usava a chave ANÔNIMA (`NEXT_PUBLIC_SUPABASE_ANON_KEY`), não a
  `service_role`, desde o commit inicial do projeto** — apesar de `supabase/rls.sql` e o restante
  da documentação sempre terem descrito o modelo de segurança como "RLS habilitado sem políticas +
  service_role só no servidor". Isso nunca foi pego porque não havia teste nem checagem que
  comparasse código e doc. Duas consequências possíveis, dependendo se `rls.sql` chegou a ser
  aplicado no projeto Supabase real: (a) toda leitura/escrita ficaria bloqueada por RLS e o app
  pareceria "vazio" sem erro óbvio, ou (b) se RLS nunca foi aplicado, qualquer tabela ficaria
  acessível com a chave anônima — que é pública por design do Supabase — sem controle de acesso
  nenhum, expondo nome/telefone/valores de todos os clientes. **Corrigido em `lib/supabase.ts`**:
  agora usa `SUPABASE_SERVICE_ROLE_KEY` e falha alto e explicitamente se a variável não estiver
  definida, em vez de silenciosamente usar uma chave errada.
- **`POST /api/upload-csv/confirmar` agora revalida cada linha** (`lib/csv-import.ts::validarLinhaRecebida`)
  antes de gravar — formato de telefone, faixa de valor, formato e faixa de data. Um request
  autenticado montado manualmente com dados fora desse formato é rejeitado, em vez de gravado
  como estava antes.
- **Comparação de senha agora é constant-time** (`crypto.timingSafeEqual` em `api/login/route.ts`).
- **Rate limiting em memória no login** — 10 tentativas por IP a cada 5 minutos, com a mecânica em
  `lib/rate-limit.ts` (testada com o relógio injetado; verificada também contra a rota: a 11ª
  tentativa devolve 429, IPs distintos não se afetam, e um IP bloqueado é barrado mesmo com a senha
  certa). **As entradas expiradas passaram a ser expurgadas** — antes um registro só era removido
  se aquele mesmo IP voltasse depois da janela, então IPs que apareciam uma vez ficavam para
  sempre, e o mapa crescia sem teto num processo de longa duração. Limitação conhecida e mantida:
  não sobrevive a restart do processo nem é compartilhado entre múltiplas instâncias; suficiente
  para o deploy de instância única do Atlas hoje, não para serverless/multi-instância.
- **`DELETE /api/dados?modo=tudo` agora exige a frase `"EXCLUIR TUDO"` no corpo da requisição**,
  além da senha do app — eleva a barra de "só ter o cookie" pra "precisa conhecer o contrato exato
  da API", uma defesa em profundidade proporcional ao estágio do produto.
  **Decisão revista em 2026-09-23.** O registro original dizia que *não* haveria confirmação
  digitada pela pessoa, "que seria mais fricção do que o risco justifica hoje", e a tela enviava a
  frase sozinha no segundo clique. Na trilha de UI/UX a tela passou a pedir que a frase seja
  digitada. **Não houve evidência nova medida — foi reavaliação:** a tela deixou de ser ferramenta
  de teste (o texto "opções de limpeza para testes" saiu), "Limpar tudo" é a única ação do produto
  que apaga tudo sem desfazer, e o custo é digitar duas palavras numa ação rara. A reversão, se
  preferida, é local: tirar `exigeFrase` de `AcaoPerigo`, em `dados/page.tsx`.
- Cookie de sessão agora marcado `secure` em produção (`NODE_ENV === 'production'`).

### Ainda válidas / não endereçadas

- ~~As Server Actions não verificam autenticação por conta própria~~ — **resolvido**: `registrarEnvio`
  e `atualizarStatusTitulo` chamam `exigirSessao()` antes de qualquer I/O, revalidando o cookie
  assinado com a mesma `lib/sessao.ts` que o proxy usa. Não é redundância: uma Server Action não é
  rota própria — chega como POST na rota onde é usada, então a cobertura dependia inteiramente do
  `matcher` do Proxy, e mudá-lo (ou mover um componente de rota) removeria a proteção **em
  silêncio**. A documentação do Next 16 manda explicitamente fazer essa checagem: *"A page-level
  authentication check does not extend to the Server Actions defined within it. Always re-verify
  inside the action"* e *"treat Server Actions as reachable via direct POST requests and verify
  authentication and authorization inside each one"*
  (`node_modules/next/dist/docs/01-app/02-guides/data-security.md`).
  **O que ainda NÃO existe é autorização por recurso**: qualquer sessão válida pode agir sobre
  qualquer título, porque o Atlas é mono-empresa e não há noção de dono. Se multi-tenancy entrar
  (§5.7 do PLANEJAMENTO.md), `exigirSessao` precisa virar "esta sessão pode tocar ESTE título".
- **`telefone` é a chave única de upsert de cliente** (`onConflict: 'telefone'`) — dois clientes
  reais com o mesmo número (erro de digitação, número corporativo compartilhado) se fundem
  silenciosamente sob o mesmo registro. Resolver isso é uma decisão de produto (permitir telefone
  duplicado? UI de merge de clientes?), não só técnica — não decidido silenciosamente aqui.
- **Autenticação é uma credencial única da empresa, com duas partes** (`APP_EMAIL` +
  `APP_PASSWORD`, em `lib/credenciais.ts`). O e-mail foi acrescentado em 2026-09-19 e **não cria
  contas**: não há tabela de usuários, cadastro, recuperação de senha nem trilha de "quem fez o
  quê" — duas pessoas usando a mesma credencial são indistinguíveis para o sistema. Ele participa
  do segredo que assina a sessão, então trocar o e-mail ou a senha encerra as sessões abertas, e
  já deixa o campo no fluxo para o dia em que contas existirem. Se o Atlas evoluir para atender
  múltiplos clientes/tenants isolados, isso precisa virar autenticação de verdade com hash por
  usuário e isolamento por tenant — mudança estrutural, não incremental (ver §5.7 do
  PLANEJAMENTO.md e a observação de produto no final deste documento).
- RLS está habilitado nas 3 tabelas sem nenhuma política (`supabase/rls.sql`), e todo acesso passa
  pela `service_role` key usada só no servidor (`lib/supabase.ts`, agora corrigido) — esse modelo
  é o correto para uma instância única sem Supabase Auth.
- **`POST /api/logout` é pública no proxy (`PUBLIC_PATHS`), de propósito.** Ela só apaga o
  cookie de quem chama, sem ler nem gravar dado. Protegida, falharia justamente com a sessão
  vencida: o proxy devolveria o POST para `/login`, e o Next responde a POST numa página com 404
  em texto. É POST, nunca GET, porque um link de saída seria disparado pelo prefetch do `Link`. O
  pior que alguém de fora consegue é deslogar o próprio navegador de quem visitar uma página
  maliciosa — incômodo, não vazamento. Não derruba sessões em outros aparelhos: não há lista de
  sessões no servidor.
- **`/icon.svg` fica fora do `matcher` do proxy**, como o favicon ficava: é arte estática, e
  atrás do login a própria tela de login ficava sem ícone (medido: 307 para `/login`).

---

## 10. Pontos frágeis / difíceis de manter

- Sem camada de repositório: mudar um nome de coluna ou tabela exige busca manual em todos os
  arquivos que chamam `lib/supabase.ts`. Decisão consciente, não um descuido — ver §12.
- ~~Nenhum teste automatizado~~ — **parcialmente resolvido**: `npm run test`, **679 casos**, todos
  em `src/lib/`. Cobrem score e categorização (`prioridade`), parsing e planejamento do lote
  (`csv-import`), leitura de planilha bagunçada (`leitura-planilha`, `situacao`), apuração (`recuperacao`), classificação de falha e paginação por cursor
  (`supabase-io`), a máquina de estados de conflito (`importacao`), a assinatura/expiração do
  cookie de sessão (`sessao`), a leitura de resposta de API no navegador (`resposta-http`), a
  formatação de exibição (`format`, inclusive o `timestamp` sem fuso) e o último contato
  (`contato`).
  **O que continua sem cobertura**: Server Actions, as rotas de API como integração, componentes
  React, o encadeamento HTTP entre UI e backend, o comportamento sob dependência indisponível e a
  concorrência real contra o Postgres. Esses seguem provados apenas por reprodução manual.
  Vale registrar por quê isso importa: enquanto a lógica de conflito morava dentro da rota, ela
  produziu **dois defeitos que nenhum teste pegou** — o SQLSTATE comparado contra a mensagem em vez
  do código, e o relatório acusando perda inexistente. Os dois só apareceram na reprodução de ponta
  a ponta. Foi o que motivou extrair `lib/importacao.ts` com I/O injetado.
- **A confirmação da importação não é transacional.** O PostgREST não expõe transação entre
  requisições, então uma queda no meio deixa parte dos títulos gravados. Isso é tolerável só porque
  a reimportação é idempotente (garantida pelo índice único, não só pela checagem em memória) e a
  resposta diz exatamente quantos entraram. Se algum dia isso precisar de rollback de verdade, o
  caminho é uma função RPC no Postgres, que é mudança de schema — não ajuste incremental.
- **`ON CONFLICT` do PostgREST não alcança índice parcial.** Verificado: `ignoreDuplicates` sem
  `onConflict` mira a PK e estoura 23505; e `onConflict` só aceita nomes de coluna, sem o predicado
  que o Postgres exige para inferir um índice parcial. Por isso a aplicação trata o 23505 em vez de
  pedir `DO NOTHING` — se um dia alguém quiser `DO NOTHING` de verdade aqui, o caminho é RPC.
- ~~A lista do dia renderiza todos os clientes da fila de uma vez~~ — **resolvido em 2027-01-01**: a
  fila desenha 50 por vez (`lib/lista-aos-poucos.ts`). Com cerca de mil clientes na fila, a página caiu
  de 73.822 para 4.199 elementos e, no celular, de 191 mil para 13 mil pixels de altura. **O que
  sobra**: os dados de todos os clientes ainda seguem para o navegador, porque filtro e busca rodam lá.
  Com 20 mil clientes na fila são 30 MB (2,8 MB comprimidos) e a página leva cerca de 10 s em
  desenvolvimento. Filtrar no servidor resolveria; não foi feito, porque nenhuma empresa real chegou
  perto disso.
- `upload/page.tsx` tem ~950 linhas, com o estado do fluxo e seis componentes de apresentação
  (`Previa`, `AvisoDeFusao`, `RelatorioFinal`, `LinhaDaAnalise`, `AvisoDeFalha`)
  no mesmo arquivo. Com a tela de mapeamento entregue (2026-12-09), o motivo para esperar acabou:
  dividir em `components/importacao/` é refatoração pendente, sem mudança de comportamento, e
  fica para um PR próprio.
- **Desfazer não restaura o nome de cliente que a importação trocou.** O upsert por telefone
  sobrescreve `clientes.nome` e o nome anterior não é guardado. A tela diz isso antes de confirmar.
  Guardar exigiria versionar `clientes`, e não há evidência de que seja necessário.
- **A prévia do desfazer pode divergir do que o banco faz** se alguém registrar um envio entre a
  prévia e o clique. Vale o relatório da função, que é o que a tela mostra no fim.
- **A memória de mapeamento é procurada por `leitura->>assinatura` sem índice.** `importacoes`
  tem uma linha por importação — dezenas por ano numa PME —, então varrer é barato. Se o volume
  crescer, um índice de expressão resolve.
- **"Hoje" e as horas seguem o fuso da empresa, não o do servidor** (desde 2026-12-31,
  `lib/fuso.ts`, `NEXT_PUBLIC_APP_FUSO`, padrão `America/Sao_Paulo`). Antes valia o fuso do processo
  Node: reproduzido com o processo em UTC às 22h de Brasília, um título que vencia no dia já
  recebia a mensagem de atrasado. **Limitação**: o valor é embutido no build, então mudar o fuso
  exige novo build; e é um só por instância. A faixa de ±5 anos de `dataEmFaixaRazoavel` continua
  no relógio do processo — horas de diferença num limite de cinco anos não mudam decisão.
- **`interacoes.data_envio` e `criado_em` são `timestamp` sem fuso**, preenchidos por `now()`
  num Postgres em UTC; `resolvido_em` é `timestamptz`. Medido em 2026-09-23: a interação gravada
  junto de um `resolvido_em` de `10:21:49+00:00` veio como `"2026-09-21T10:21:49.650311"`, sem
  `Z`, e `new Date()` a lia como hora local. Toda leitura dessas colunas para exibir passa por
  `lib/format.ts::instanteDoBanco`. Trocar a coluna para `timestamptz` resolveria na origem, mas é
  migration — fica registrado, não feito.
- Rate limiting de login em memória (ver §9) não sobrevive a múltiplas instâncias — ok pra hoje,
  vira problema real se o deploy mudar de instância única pra serverless/múltiplas réplicas.

---

## 11. Partes incompletas ou com uso residual

**Documentadas como limitação de escopo do v0** (ver README): sem envio automático de mensagens,
sem agendamento/lembretes, sem exportação de relatórios,
autenticação por credencial única da empresa (e-mail + senha) sem usuários individuais.

**Notadas na leitura do código, não documentadas — status atual:**

- ~~`api/upload-csv/confirmar/route.ts` não tem validação de negócio própria~~ — **resolvido**,
  ver §9.
- ~~`categoriaMaisUrgente` não é lido em nenhum ponto da UI~~ — **resolvido**: a linha do cliente
  usa `categoriaMaisUrgente` em vez de recalcular a partir de `diasAtrasoMax`.
- **[histórico — `ClienteCard.tsx` não existe mais, virou `ClienteLinha.tsx` em 2026-09-19]**
  O componente existia desde o commit inicial mas nunca era renderizado por nenhuma
  página** — a lista do dia (`app/page.tsx`) sempre mostrou títulos individuais
  (`TituloCard`) direto, nunca agrupados por cliente, apesar do README descrever o agrupamento como
  o comportamento central do produto ("cobrar a PESSOA, não cada título"). **Resolvido**:
  `app/page.tsx` agora chama `agruparPorCliente()` e renderiza `ClienteCard`. Esse era o maior
  gap entre produto documentado e produto em execução — não estava registrado como bug nesta
  seção antes porque o diagrama de dependências (§3) já mostrava a desconexão, mas sem nomear o
  impacto de produto.
- A categoria "futuro" (vencimento em mais de 3 dias), calculada no breakdown da prévia de CSV, não
  é usada em nenhum outro lugar do sistema depois da importação — existe só para informar na tela
  de prévia. Continua assim — não é um problema, é intencional.
- Não há forma de editar um cliente ou título já importado (nome/telefone errado) pela aplicação —
  a única saída é apagar tudo em `/dados` ou alterar direto no banco. Não endereçado.
- **"Limpar títulos pagos" destrói o histórico da receita recuperada.** (Desde a migration-06 o
  histórico de **cobrança** fica — `interacoes` é somente inserção —, mas o `resolvido_em` sai com o
  título.) A ação apaga as linhas
  pagas, e com elas o `resolvido_em` que sustenta a apuração dos últimos 30 dias — o valor
  simplesmente sai do número. Não é bug (a ação é declaradamente irreversível e a UI avisa), mas
  passou a ter um custo que antes não existia. Se a apuração virar algo que a empresa acompanha
  ao longo do tempo, essa ação precisa ser repensada — decisão de produto, não tomada aqui.
- ~~O componente de lista engolia a falha ao registrar o envio~~ — **resolvido** (o tratamento
  migrou intacto para `ClienteLinha.tsx`): `handleEnviar` não
  tratava a rejeição de `registrarEnvio`, então o botão travava em "Registrando envio..." e o
  usuário seguia para o WhatsApp achando que a cobrança fora registrada — exatamente a perda
  silenciosa de histórico que `actions/index.ts` passou a evitar falhando alto. Hoje é uma ação só
  para todos os títulos do cliente, com um INSERT: ou ficam todos, ou a linha avisa que nenhum foi
  confirmado. Título que não existe mais no banco é listado pelo valor.
- **Os templates de mensagem não sabem que houve promessa quebrada.** Um título que reentra usa o
  template da categoria de urgência dele. Para o caso comum (título vencido) o texto serve; para
  uma promessa sobre título ainda a vencer, a mensagem fala de vencimento e ignora o combinado.
  `motivoReentrada` existe no domínio e é exibido como etiqueta na fila ("promessa de 12/09
  vencida", "voltou após sem resposta"), mas não influencia o texto gerado. (A etiqueta sumiu na
  troca de cards para tabela, em 2026-09-19, enquanto este parágrafo e o README continuavam
  afirmando que existia; voltou em 2026-09-23.)

---

## 12. Resumo para quem for mexer no código

- Se a mudança é sobre **regra de priorização ou mensagem**, o lugar certo é `lib/prioridade.ts` /
  `lib/templates.ts` — agora é a única fonte, reaproveitada por `api/upload-csv/route.ts` e
  `api/dados/route.ts`. Rode `npm run test` depois de mexer: há cobertura pra isso.
- Se a mudança é sobre **importação de CSV**, o reconhecimento de coluna e a normalização vivem em
  `lib/csv-import.ts`, compartilhado por `route.ts` (prévia) e `confirmar/route.ts` (gravação, que
  revalida antes de escrever). Mudar a forma esperada de uma linha provavelmente exige atualizar
  `validarLinhaRecebida` também, senão a confirmação passa a rejeitar dados válidos.
- Se a mudança é sobre **acesso a dados**, a query continua sendo montada com `lib/supabase.ts`
  direto — não existe repositório/DAO e não se deve introduzir um sem razão concreta (mais de uma
  implementação de storage, necessidade real de mock em teste de integração). **Mas a chamada passa
  por `lib/supabase-io.ts`**: `ler` / `lerPaginado` para leitura, `gravar` para escrita. Isso não é
  opcional — é o que impede o `?? 0` de voltar e o que dá prazo e paginação. Nunca desestruture
  `{ data }` de uma query ignorando o `error`.
- Se a mudança é sobre **gravar títulos**, a decisão de o que fazer diante de um conflito vive em
  `lib/importacao.ts`, que recebe as operações de banco como parâmetro e é testável com dublês.
  Lógica que só é observável com banco real não deve voltar para dentro da rota — já produziu dois
  defeitos ali (ver §10).
- Se a mudança é sobre **quem aparece na lista do dia**, a regra é `lib/prioridade.ts::estaNaFilaHoje`
  e o único estado terminal é `pago` (ver §5). Antes de escrever qualquer filtro por status,
  pergunte se ele significa "ainda devido" (`!= 'pago'`) ou "encerrado" (`== 'pago'`) — usar
  `'aberto'` como sinônimo de "ativo" já causou perda de dado neste projeto.
- Se a mudança é sobre **exibir a lista do dia**, ela é composta por clientes (`ClienteLinha`), não
  títulos soltos — um `TituloComPrioridade` sempre chega à tela dentro de um `ClienteAgrupado`.
  Os títulos individuais aparecem só na EXPANSÃO da linha, e não têm ação de WhatsApp própria: a
  linha do cliente já tem a dela, consolidada. O que é por título é o registro de resultado.
- Novas telas de leitura: o precedente majoritário é Server Component com query direta
  (`/dados` é a exceção histórica, não o padrão a seguir).
- **Tela nova**: `Pagina` (contêiner) + `CabecalhoPagina` (o único h1) + `Painel` para blocos e
  `Aviso` para mensagens, tudo de `components/ui/`. Chamada de API a partir do navegador passa por
  `lib/resposta-http.ts::chamarApi`. Hora vinda de coluna `timestamp` do banco passa por
  `lib/format.ts::instanteDoBanco`. Rótulo que depende do relógio ("hoje", "há 3 dias") é
  calculado no servidor.
- **Antes de assumir que algo documentado aqui está de fato acontecendo em produção, confira se o
  componente/módulo é realmente importado por uma página** — este projeto já teve um caso real
  (o antigo `ClienteCard.tsx`) de uma funcionalidade inteira, bem construída e documentada no README, que
  nunca rodava porque nada a importava. `grep` pelo nome do componente/função antes de confiar.
