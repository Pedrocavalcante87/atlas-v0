# Atlas — Painel de Cobrança

> Uma planilha de títulos em aberto entra. A resposta de **quem cobrar hoje, e o que mandar** sai.

`Next.js 16 (App Router)` · `React 19` · `TypeScript` · `Tailwind CSS v4` · `Supabase/PostgreSQL` · `Vitest — 676 casos`

---

## Sobre este repositório

Atlas é um produto **v0 completo de ponta a ponta**: login, importação de planilha com prévia e
confirmação, fila priorizada, mensagem pronta, envio pelo WhatsApp, registro de resultado,
histórico por cliente e painel de dados. Não é um protótipo de tela — as regras de negócio vivem
em módulos testados, e as decisões difíceis estão documentadas junto do código que as aplica.

O que este repositório tenta demonstrar, além de "funciona":

- **Domínio separado de I/O.** Priorização, ciclo de vida do título, parsing de CSV e apuração de
  receita são funções puras — por isso 676 testes rodam em ~2s sem banco, sem browser e sem mock
  de framework.
- **Interface que diz a verdade e funciona para quem a opera.** Registro de pagamento pede
  confirmação com o valor; cada linha da fila diz quando o cliente foi contatado pela última vez;
  sessão expirada e queda de rede viram mensagem, nunca botão travado. Contraste AA, navegação
  por teclado e fila que cabe numa tela de celular.
- **Modos de falha tratados como funcionalidade.** Banco fora do ar não vira "lista vazia"; valor
  ambíguo na planilha não vira cobrança errada; ausência de senha em produção não vira app aberto.
- **Decisões registradas, não só implementadas.** Cada escolha não-óbvia tem o porquê escrito no
  arquivo onde ela mora, e o desenho geral está em [ARCHITECTURE.md](ARCHITECTURE.md) e
  [PLANEJAMENTO.md](PLANEJAMENTO.md).

**Estado atual:** funcional e rodável localmente. Não há instância pública no ar — para ver o
sistema funcionando, siga [Rodando localmente](#rodando-localmente) com um projeto Supabase seu
(o plano gratuito basta). Para avaliar sem banco nenhum, veja
[Como testar a aplicação](#como-testar-a-aplicação): a suíte automatizada, o lint, o typecheck e o
build rodam sem nenhuma credencial.

### Sumário

| Se você quer… | Vá para |
|---|---|
| Entender o produto | [O que é o Atlas](#o-que-é-o-atlas) · [Telas e funcionalidades](#telas-e-funcionalidades) |
| Entender as regras | [Priorização](#como-o-sistema-prioriza-os-títulos) · [Status dos títulos](#status-dos-títulos) |
| Rodar na sua máquina | [Rodando localmente](#rodando-localmente) |
| **Testar a aplicação** | [Como testar a aplicação](#como-testar-a-aplicação) |
| Ver as decisões técnicas | [Decisões de engenharia](#decisões-de-engenharia) · [Estrutura de pastas](#estrutura-de-pastas) |

---

## O que é o Atlas?

O Atlas é um painel web de cobrança pensado para pequenos negócios — prestadores de serviço, lojas, clínicas ou qualquer empresa que precise cobrar clientes com títulos em aberto (boletos, parcelas, mensalidades).

O problema que ele resolve é simples e comum: **quem ligar primeiro hoje?** Sem uma ferramenta, o cobrador precisa varrer planilhas, calcular manualmente quem está mais atrasado, escrever mensagens individualmente e torcer para não esquecer ninguém.

O Atlas faz tudo isso automaticamente:

1. Você sobe uma planilha CSV, revisa uma prévia (nada entra na fila ainda) e confirma a importação.
2. O sistema calcula quem tem prioridade (baseado em dias de atraso e valor em risco).
3. Exibe uma fila ordenada com a mensagem de cobrança já escrita para cada cliente.
4. Com um clique você abre o WhatsApp com a mensagem pronta.
5. Você registra o resultado (pago, prometeu, sem resposta). O título sai da lista — mas só sai
   **para sempre** se foi pago: promessa e sem resposta voltam sozinhas depois (ver
   [Status dos títulos](#status-dos-títulos)).

---

## Fluxo principal

```
Login → Importar CSV → Ver Lista do Dia → Enviar WhatsApp → Registrar resultado
```

```
┌─────────┐     ┌──────────────┐     ┌─────────────────┐
│  Login  │────▶│ Importar CSV │────▶│  Lista do Dia   │
└─────────┘     └──────────────┘     └────────┬────────┘
                                               │
                          ┌────────────────────┼────────────────────┐
                          ▼                    ▼                    ▼
                   ┌─────────────┐    ┌──────────────┐    ┌──────────────┐
                   │  WhatsApp   │    │  Reg. status │    │  Histórico   │
                   │  (externo)  │    │ (pago/prom.) │    │  do cliente  │
                   └─────────────┘    └──────────────┘    └──────────────┘
```

---

## Telas e funcionalidades

### 1. Login (`/login`)

Tela de entrada com **e-mail e senha**, configurados pelo desenvolvedor nas variáveis de ambiente `APP_EMAIL` e `APP_PASSWORD`. Após o login, um cookie de sessão **assinado pelo servidor** é salvo por 30 dias — não é preciso digitar de novo nesse período. O e-mail ignora maiúsculas e espaços; a senha não.

> **Importante:** isso é **uma credencial da empresa**, não contas de usuário. Não há cadastro, não há uma conta por pessoa, e o sistema não registra *quem* fez cada ação — só que foi feita. Todo mundo do negócio usa o mesmo e-mail e a mesma senha. Contas individuais exigiriam mudança estrutural (ver [PLANEJAMENTO.md](PLANEJAMENTO.md) §5.7).

O cookie não guarda a senha: ele carrega uma data de validade e uma assinatura que só o servidor consegue produzir (a chave deriva do e-mail **e** da senha). Um cookie inventado, alterado ou com a validade esticada é recusado e cai no login. Trocar o e-mail ou a senha encerra todas as sessões abertas.

O login tem limite de **10 tentativas por IP a cada 5 minutos**; passando disso, a resposta é 429 até a janela expirar. A comparação de e-mail e senha é feita em tempo constante, e as duas sempre rodam — encerrar na primeira falha faria o tempo de resposta revelar que o e-mail estava certo.

**Sair** fica no fim da barra lateral (no celular, à direita da barra do topo) e encerra a sessão **neste navegador**. Como não existe lista de sessões no servidor, ele não derruba a sessão em outros aparelhos; para isso, troque o e-mail ou a senha.

> **Para testadores:** em desenvolvimento local sem credencial configurada, o login é ignorado e você entra direto. Em produção sem credencial o app responde 503 em vez de liberar o acesso.

---

### 2. Lista do Dia (`/` — página inicial)

É a tela central do sistema. Ao abrir, ela já mostra **somente os títulos urgentes do dia**, sem precisar filtrar nada.

**Cabeçalho:** a data e a hora em que o banco foi lido, com um botão para ler de novo.

**Abertura:** quanto há para cobrar hoje, em quantos títulos e clientes, dividido por prazo, e
quantos clientes da lista já foram contatados hoje.

**Cards de resumo no topo** — aparecem sempre, inclusive com a fila vazia (zero aqui é um zero
lido do banco; leitura que falha mostra o aviso de erro, nunca cards zerados):

| Card | O que mostra |
|---|---|
| **Vencidos** | Soma dos títulos da fila já em atraso, e quantos são |
| **Vencem hoje** | Soma dos títulos da fila que vencem hoje, e quantos são |
| **A vencer** | Soma dos títulos da fila que vencem nos próximos 3 dias, e quantos são |
| **Em aberto** | Soma de todos os títulos não pagos, na fila ou não (inclui promessa, sem resposta e o que vence depois de 3 dias) |
| **Recuperado** | Quanto foi efetivamente pago nos últimos 30 dias |

No celular aparecem só **Em aberto** e **Recuperado**, depois da fila: os outros valores já estão no
cartão de abertura. As definições moram em `lib/resumo-do-dia.ts` (testadas).

**Gráficos**, logo abaixo dos indicadores (no celular, depois da fila). Contam tudo o que está em
aberto, não só a fila de hoje. Passe o cursor, toque ou use as setas do teclado: o número acima do gráfico
vira o valor daquele ponto:

- **Evolução da carteira**: quanto estava em aberto e quanto já tinha vencido no fim de cada dia, até 90
  dias. Começa no primeiro dia que dá para provar: se títulos foram apagados, os dias anteriores ficam
  de fora, porque o saldo deles sairia menor do que foi. Com menos de 3 dias, o painel diz que o
  histórico está começando.
- **Distribuição dos títulos**: o em aberto por vencimento, do atraso de mais de 60 dias ao que vence
  daqui a mais de 30.
- **Recuperação**: os pagamentos marcados, por dia, em 7, 15 ou 30 dias.

**Abaixo da fila**: **Histórico de cobranças** (clientes cobrados por dia nos últimos 30 dias, pelos
envios registrados) e **Quem mais deve** (os cinco clientes com o maior valor em aberto).

**Clicar num valor mostra de quem ele é.** Cada parte do total de hoje e os cards Vencidos, Vencem hoje e
A vencer filtram a lista e levam até ela.

**Os números contam até o valor** ao abrir a tela e quando mudam. É só apresentação: o valor exato está
na página desde o início, e quem pediu menos movimento no sistema o vê direto.

> O card **Recuperado** é a métrica que mais importa: é o dinheiro que voltou para o caixa. Se
> aparecer "—", a apuração não pôde ser feita (normalmente falta rodar a migration do banco) —
> o Atlas mostra um traço em vez de R$ 0,00 de propósito, porque zero seria uma afirmação falsa.

**A cor segue uma escala de urgência, a mesma em todas as telas:** vermelho = atraso longo (mais
de 7 dias), laranja = atraso leve (1 a 7 dias) ou vence hoje, amarelo = vence em até 3 dias, verde =
pago ou recuperado. Azul é o total em aberto, que mistura o atrasado e o que ainda vai vencer.

**Prioridade (Crítica, Alta, Média, Baixa):** vencido é Crítica ou Alta, vence hoje é Média e a vencer
é Baixa. Entre os vencidos, a comparação é pela mesma conta que ordena a lista, dias de atraso × valor:
o terço do topo é Crítica e os demais são Alta. É relativa à lista do dia: o mesmo cliente pode mudar
entre esses dois quando outros pagam ou entram. Num filtro, prazo e prioridade são os dos títulos daquele
filtro, e a linha avisa quando o cliente também tem um atraso maior.

**Fila vazia:** um bloco no lugar da abertura, em duas versões — "Nenhum título em
aberto" (não há carteira: o botão é importar) ou "Nada para cobrar hoje" (há carteira, e o bloco
diz quantos títulos seguem em aberto fora da fila).

**Atividade recente**, abaixo da fila: as 3 últimas importações e os 5 últimos registros de
cobrança (envio, promessa, sem resposta, pago). Cada lado é uma leitura própria; se falhar, o
bloco diz que não carregou, e a fila continua funcionando.

**Ordem da fila** ("Quem cobrar primeiro"). Os filtros **Todos, Vencidos, Vencem hoje e A vencer** e a
busca por nome só escondem linhas, nunca mudam a ordem. Um cliente aparece em cada filtro em que tem algum título, então
as contagens podem somar mais que "Todos":

- **Vencidos**, primeiro: títulos já passados do vencimento, ordenados por prioridade (quem está há mais tempo com valor maior aparece primeiro).
- **Vencem hoje e a vencer**, depois: títulos que vencem hoje ou em até 3 dias, ordenados pelo mais próximo do vencimento.

> Títulos que vencem em mais de 3 dias **não aparecem** — o sistema só mostra o que é urgente.

**A fila é uma tabela, com uma linha por cliente — não por título.** Se um cliente tem 3 títulos em aberto, ele aparece uma única vez na lista — cobrar a pessoa, não cada título isolado, evita mandar várias mensagens separadas pra mesma pessoa no mesmo dia.

**Cada linha mostra:** nome do cliente (clicável → histórico), valor total em aberto, maior atraso e quantidade de títulos. Em coluna própria, ou abaixo do nome em tela menor, aparece **quando foi o último contato** ("Contatado hoje às 10:32", "Último contato há 3 dias") e, se o título voltou para a fila, **por quê** ("promessa de 12/09 vencida", "voltou após sem resposta"). O progresso de hoje mostra quantos **já foram contatados hoje** — o título continua na fila depois do envio, e é isso que evita cobrar a mesma pessoa duas vezes no dia.

À direita ficam três ações: **Cobrar** (abre a conversa com a mensagem pronta e registra o envio; vira **Reenviar** para quem já foi contatado hoje), **ligar** (abre o discador) e **marcar como pago**. Marcar como pago **pede confirmação**, dizendo o valor: é o único resultado sem volta, e a tela não oferece desfazer.

**Ao expandir a linha** (seta à esquerda) aparecem:

- A **mensagem de cobrança consolidada**, gerada automaticamente (texto pronto para copiar ou enviar)
- Botões **"Enviar pelo WhatsApp"** — abre o WhatsApp com a mensagem consolidada preenchida e registra o envio em todos os títulos em aberto daquele cliente — e **"Ligar"**, com o número
- Uma lista compacta com cada título individual do cliente: valor, data de vencimento, número da nota (quando a planilha traz), situação e seus próprios botões de resultado — **Pago** (com confirmação), **Prometeu pagar** (pede a data, que não pode estar no passado) e **Sem resposta** — porque o cliente pode pagar um título e não outro

Ao registrar um resultado, aquele título some da lista do dia na hora, e um **aviso no canto da tela** confirma o que foi gravado ("Fulano: pagamento de R$ 500,00 registrado."). A linha do cliente continua aparecendo enquanto ele tiver outros títulos pendentes.

**No celular** a fila não rola para os lados: valor e atraso descem para baixo do nome, e as três ações continuam à vista.

Se o resultado foi **prometeu pagar** ou **sem resposta**, o título não foi encerrado — ele volta à lista depois (na data prometida, ou passados alguns dias de silêncio) marcado com o motivo do retorno, para você saber que já falou com essa pessoa. Só **pago** encerra um título de vez.

---

### 3. Importar Planilha (`/upload`)

Tela para subir um arquivo CSV com os títulos de cobrança.

No topo, três etapas mostram onde você está: enviar arquivo, analisar e confirmar. A segunda só fica
acesa quando o Atlas precisa perguntar algo sobre a planilha.

**Como funciona o upload (duas etapas — prévia e confirmação):**

1. Você arrasta o arquivo `.csv` para a tela ou clica para escolher. O sistema mostra um preview local instantâneo (linhas detectadas e separador). Planilha do Excel (`.xlsx`) é recusada na hora, com a instrução de salvar como CSV; `.txt` com separador é aceito.
2. Ao clicar em **"Analisar planilha"**, o arquivo é processado no servidor — mas **nada entra na fila ainda**. Essa etapa valida cada linha, detecta duplicatas contra o que já existe no sistema, monta uma prévia e guarda o que leu como um lote de importação, à espera da confirmação. Uma prévia não confirmada é descartada depois de 24 horas.
3. A prévia mostra: quantos títulos estão prontos pra importar, quantas duplicatas e linhas ignoradas, quais colunas foram identificadas, o separador detectado, uma **análise financeira** do que seria importado (quanto já está vencido, quanto vence em até 3 dias, quanto é vencimento futuro) e uma **amostra das primeiras linhas como o sistema as leu** — cliente, telefone, valor e vencimento. A amostra é o lugar de perceber, antes de gravar, um valor ou uma data lidos errado.
4. Você revisa e só então clica em **"Confirmar importação"** — é nesse momento que clientes e títulos são de fato gravados no banco. A checagem de duplicata é refeita nesse passo por segurança.
   - Um título igual a outro que ainda não foi pago (em aberto, em promessa ou sem resposta) é duplicata: não entra de novo, e o que já existe continua como está.
   - Um título igual a outro **já marcado como pago** aparece em "Já pagos no Atlas" e fica de fora. Só entra se você marcar a linha como cobrança nova.
5. O relatório final mostra quantos títulos foram importados, duplicatas ignoradas e eventuais erros de gravação.

> Essa separação em duas etapas existe para evitar subir uma planilha errada (coluna mapeada errado, data trocada) direto pro banco sem chance de revisão.

**O relatório final tem três desfechos, e a cor acompanha o que aconteceu:**

| Desfecho | Cor | Significa |
|---|---|---|
| Importação concluída | verde | Tudo que devia entrar entrou |
| Concluída em parte | âmbar | Alguma linha foi recusada — o motivo aparece na lista de erros |
| Interrompida — banco indisponível | vermelho | Problema de conexão, **não** com a sua planilha |

No caso vermelho a tela informa quantos títulos chegaram a ser gravados antes da queda e avisa que
**reimportar o mesmo arquivo é seguro**: o que já entrou é reconhecido como duplicata e não entra
duas vezes.

Se a confirmação falhar antes de gerar relatório, o aviso aparece **na própria prévia**, logo acima
do botão, e diz o que se sabe sobre o banco. Sessão expirada garante que nada foi gravado, e a tela
oferece entrar de novo. Queda de conexão não garante nada, e o texto manda conferir a lista do dia
antes de reimportar.

**O sistema é flexível no reconhecimento de colunas.** Ele aceita muitos nomes diferentes para cada campo — útil para planilhas exportadas de diferentes ERPs ou sistemas. Colunas que ele não conhece (CPF, endereço, vendedor, observações) são simplesmente ignoradas.

| Campo esperado | Exemplos de nomes aceitos |
|---|---|
| `nome` | nome, cliente, razao_social, devedor, sacado, pagador... |
| `telefone` | telefone, celular, whatsapp, fone, tel, mobile... |
| `valor` | valor, montante, vl_titulo, vl_total, saldo, total, amount... |
| `data_vencimento` | vencimento, vencto, due_date, dt_vencimento, prazo, venc... |
| `numero_nota` (opcional) | nf, nota_fiscal, numero_nota, duplicata, numero_titulo, numero_documento... |

**Se o sistema não reconhecer as colunas, ele pergunta.** Em vez de recusar o arquivo, a análise
abre uma tela com uma escolha por campo (nome, telefone, valor, vencimento), cada coluna do arquivo
com exemplos dos valores dela. A mesma coluna não pode servir a dois campos. Depois de uma
importação **confirmada**, a escolha fica guardada: o próximo arquivo com o mesmo conjunto de
colunas (a ordem não importa) já chega reconhecido, e a prévia diz "como você escolheu da última
vez". Na prévia, **"Alterar colunas"** volta para essa escolha a qualquer momento.

**Se duas colunas servem para o mesmo campo, ele também pergunta.** "Valor" e "Saldo" com números
diferentes, ou "Data" e "Vencimento" com dias diferentes: cobrar pela coluna errada é cobrar o valor
errado, então a escolha é sua. Se as duas dizem a mesma coisa em todas as linhas, não há pergunta.

**O número da nota separa cobranças iguais.** Com ele, duas notas do mesmo cliente com o mesmo valor
e vencimento são duas cobranças; sem ele, contam como uma. Títulos que já estavam no Atlas sem o
número passam a tê-lo na próxima importação que o trouxer, sem virar cobrança repetida.

**Título pago ou cancelado na planilha não entra.** O Atlas lê colunas como Situação, Status, Pago?,
Valor pago e Data de pagamento, e a prévia mostra quantos ficaram fora. Um texto que ele não conhece
("falta 350") vira pergunta: ainda deve, ou fica fora?

**Arquivo aceito:** CSV em UTF-8 ou no formato do Excel brasileiro (Windows-1252). Excel (`.xlsx`) e
planilha com título acima dos nomes das colunas não são lidos: o Atlas diz o que fazer, sem importar
nada. O mesmo vale para aspas que não fecham, com o número da linha.

**Maiores valores.** A prévia lista os cinco maiores, onde um erro de vírgula aparece primeiro.

**Telefone que junta nomes diferentes aparece na prévia.** O telefone identifica o cliente: duas
linhas com o mesmo número e nomes diferentes viram um cliente só, com o último nome do arquivo, e
recebem uma cobrança só. Isso pode estar certo (a mesma pessoa escrita de dois jeitos) ou não (duas
pessoas da mesma casa), então a prévia lista esses telefones, em âmbar, antes de confirmar — e
também quando o nome do arquivo vai substituir o nome já cadastrado. Diferença só de maiúsculas ou
de espaços não conta.

**Formatos aceitos para o valor:**

| Formato | Exemplo |
|---|---|
| Real sem separador | `1500` |
| Real com vírgula decimal | `1500,00` |
| Real com ponto decimal | `1500.00` |
| Formato BR com milhar | `1.500,00` |
| Formato US com milhar | `1,500.00` |
| Com símbolo de moeda | `R$ 1.500,00` |
| Milhar com vários pontos | `1.234.567` |

> ⚠️ **Valor ambíguo é recusado, não adivinhado.** Um número com **um ponto e exatamente três
> dígitos depois, sem centavos** — `1.500`, `2.850` — pode significar mil e quinhentos (ponto como
> milhar, BR) ou um e cinquenta (ponto como decimal, US). Como as duas leituras são legítimas, o
> Atlas **não escolhe**: a linha aparece na prévia como ignorada, com a explicação e as duas
> formas de resolver — escrever com centavos (`1.500,00`) ou sem separador (`1500`).
>
> Isso é deliberado. Antes o sistema assumia decimal e gravava **R$ 1,50 no lugar de R$ 1.500**,
> sem avisar. Uma cobrança recusada e visível é melhor que uma cobrança errada e silenciosa.
>
> O espelho, `1,500`, é recusado do mesmo jeito quando a coluna não prova o padrão.
>
> **A coluna inteira desempata.** Se outra célula da mesma coluna prova o padrão brasileiro
> (`2.350,90`, `1.234.567`), `1.500` é lido como mil e quinhentos. Se a coluna usa ponto como
> decimal (`2850.00`), `1.500` continua recusado — R$ 1,50 escrito com três casas não é como se
> escreve dinheiro. Se a coluna mistura os dois padrões, nada é decidido. A prévia mostra, antes
> de confirmar, como a coluna foi lida.

**Formatos aceitos para a data:**

| Formato | Exemplo |
|---|---|
| DD/MM/AAAA | `15/08/2026` |
| AAAA-MM-DD | `2026-08-15` |
| DD-MM-AAAA | `15-08-2026` |
| DD.MM.AAAA | `15.08.2026` |
| AAAA/MM/DD | `2026/08/15` |
| AAAAMMDD (compacto) | `20260815` |

> ⚠️ **A ordem dia/mês é decidida pela coluna.** Se alguma data da coluna só faz sentido com o mês
> primeiro (`10/25/2026`), a coluna inteira é lida como MM/DD/AAAA e `03/04/2026` vira 4 de março.
> Se alguma só faz sentido com o dia primeiro (`25/10/2026`), é DD/MM. Se há as duas, as datas
> ambíguas são recusadas. **Se nenhuma data da coluna prova a ordem** — todas com dia e mês até 12
> —, a prévia pergunta que dia é uma das datas do arquivo antes de continuar.

**Outras regras de validação de linha:** nome não pode estar em branco; telefone precisa ter a forma de
número brasileiro (DDD de 2 dígitos + 8 dígitos de fixo ou 9 de celular começando em 9, com ou sem
+55 — o DDI é acrescentado quando falta; **com dois telefones na célula, vale o primeiro celular completo (senão o primeiro fixo), e a prévia mostra qual foi usado**; **telefone sem DDD é recusado**, porque o `55` acrescentado
seria lido como DDD e o WhatsApp abriria o número errado); valor precisa ser
positivo; e a data precisa cair dentro de uma faixa de 5 anos para trás ou para frente — data fora
disso costuma ser coluna mapeada errada, não cobrança real.

**Separadores aceitos:** vírgula (`,`), ponto e vírgula (`;`), tabulação (`tab`) e pipe (`|`).

**Deduplicação:** se um título com o mesmo cliente, valor e data de vencimento já estiver no sistema como "em aberto", ele é ignorado — não duplica.

**Exemplo mínimo de CSV:**

```csv
nome,telefone,valor,data_vencimento
João Silva,11999990000,1500.00,15/08/2026
Maria Souza,21988880000,320,2026-08-20
```

---

### 4. Histórico do Cliente (`/clientes/[id]`)

Tela acessada ao clicar no nome de um cliente na lista do dia. É só de consulta — o resultado se registra na lista do dia. Mostra:

- Nome, telefone, último contato e totais (quanto está em aberto e quanto já foi pago).
- Todos os títulos do cliente, do mais recente para o mais antigo.
- Para cada título: valor, data de vencimento, situação atual com data ("pago em 21/09", "promessa para 30/09", "sem resposta · volta em 26/09") e, se ainda é devido, a urgência na mesma escala de cor da fila.
- **Linha do tempo de interações** de cada título: data e hora, resultado registrado e mensagem enviada.

---

### 5. Gerenciar Dados (`/dados`)

Painel administrativo com visão geral do banco de dados e opções de limpeza. Útil principalmente durante testes.

**Atualizar dados**, no topo, relê os números e a lista de importações, e mostra a hora da leitura.

**Estatísticas exibidas:**

- Total de clientes cadastrados
- Títulos em aberto — tudo que ainda não foi pago, incluindo os que aguardam follow-up
- Títulos pagos — o único estado que encerra um título
- Total geral de títulos
- Valor vencido (mesma conta da lista do dia) e Total em aberto (inclui o que ainda vai vencer)
- Recuperado — soma dos títulos pagos nos últimos 30 dias

**Importações — desfazer uma importação errada:**

A tela lista as últimas 20 importações confirmadas (e as que pararam no meio), com o estado de
cada uma e um filtro por estado. **"Desfazer"** tira da fila o que aquela importação trouxe, com uma regra que não abre
exceção:

- Sai só o título que continua **exatamente como a importação deixou**: em aberto e sem nenhuma
  mensagem registrada.
- **Título pago fica.** Apagar seria destruir a prova de dinheiro recebido.
- **Título com cobrança registrada fica** (mensagem enviada, promessa, sem resposta): o histórico
  é a prova de que a cobrança aconteceu.
- Cliente que ficar sem nenhum título sai junto. Nome de cliente que a importação trocou **não**
  volta ao anterior — o nome antigo não foi guardado.

Antes de apagar, a confirmação diz quantos títulos saem e quanto dinheiro, e quantos ficam e por
quê. Depois, o relatório diz o que o banco de fato fez. Desfeita, a importação não pode ser
confirmada de novo nem desfeita outra vez; para trazer os títulos de volta, importe o arquivo de
novo. A escolha de colunas daquela importação deixa de ser lembrada.

**Ações de limpeza:**

| Ação | O que remove |
|---|---|
| Limpar títulos pagos | **Apenas** títulos já pagos. O histórico de cobrança deles fica guardado (trilha de auditoria). Títulos aguardando follow-up (promessa ou sem resposta) são preservados — continuam sendo dívida em aberto. |
| Limpar tudo | Remove todos os clientes e títulos; as telas voltam ao estado inicial. O histórico de cobrança e as planilhas importadas **ficam no banco** como prova — o banco recusa apagá-los (migration-06). |

> ⚠️ Ambas as ações são **irreversíveis**. Há uma etapa de confirmação antes de executar, que diz
> exatamente o que vai sumir ("Remove 11 clientes e 11 títulos. Ficam 3 registros de cobrança."). **Limpar tudo**
> só libera o botão depois que você digita `EXCLUIR TUDO`.
>
> Atenção ao "Limpar títulos pagos": apagar um título pago também apaga o registro de que ele foi
> recuperado, então o valor sai da apuração dos últimos 30 dias. Use com parcimônia se quiser
> preservar o histórico da métrica.

**Se o banco não responder, esta tela não mostra número nenhum.** Em vez de exibir zeros, aparece
um aviso de dados indisponíveis com um botão para tentar de novo — e as ações de limpeza **somem**
enquanto o estado real for desconhecido. É deliberado: já foi possível ver "0 títulos" por falha de
leitura e clicar em "Limpar tudo" logo abaixo achando que não havia nada a perder.

Se uma exclusão falhar no meio, a mensagem é vermelha e avisa que parte dos dados pode ter sido
removida — nunca verde de sucesso.

Se a sessão tiver expirado, a tela diz isso e oferece entrar de novo, sem mostrar número nem ação
de limpeza.

---

### 6. Teste com a sua planilha (`/testar`)

Página para quem **não tem acesso ao Atlas** testar com a própria planilha: mostra o que foi lido, o
que ficou de fora e por quê, quem o Atlas diria para cobrar hoje e a mensagem de cada um. No fim, a
pessoa copia um resumo só com contagens, motivos e nomes de coluna e manda para quem conduz o teste.

A leitura roda **no navegador** (`lib/ensaio.ts`), com as mesmas funções da importação e da lista do
dia: a planilha não é enviada nem guardada, e fechar a página apaga tudo.

Para publicar o teste, crie uma instância separada com uma única variável, `ATLAS_MODO_TESTE=1`, e
nenhuma outra (nem Supabase, nem credencial). Ela serve só esta página, sem login, e recusa qualquer
envio de dados. **Nunca ligue essa variável na instância de um cliente:** o painel deixa de abrir.

O que o teste não cobre: a gravação no banco, a reimportação e o envio pelo WhatsApp.

---

## Como o sistema prioriza os títulos

O algoritmo de prioridade funciona em duas etapas:

**1. Categorização por urgência:**

| Categoria | Condição | Cor |
|---|---|---|
| `atraso_longo` | Mais de 7 dias em atraso | Vermelho (risco) |
| `atraso_leve` | 1 a 7 dias em atraso | Âmbar (atenção) |
| `preventivo` | Vence hoje ou em até 3 dias | Neutro |
| *(não exibido)* | Vence em mais de 3 dias | — |

**2. Ordenação dentro de cada grupo:**

- **Vencidos:** ordenados pelo **score** = `dias_em_atraso × valor`. Quem tem maior combinação de tempo e valor aparece primeiro.
- **A vencer:** ordenados pelo **vencimento mais próximo** — quem vence hoje aparece acima de quem vence em 3 dias.

Exemplo: um título de R$ 200 com 10 dias de atraso (score = 2.000) perde prioridade para um de R$ 500 com 5 dias (score = 2.500).

**Exceção:** um título que **volta** à lista por promessa vencida ou fim do silêncio entra mesmo que o vencimento ainda esteja distante. O compromisso assumido com o cliente vale mais que o corte de "ainda não é urgente".

---

## Mensagens geradas automaticamente

O sistema usa três templates, um para cada categoria:

| Categoria | Mensagem |
|---|---|
| Preventivo | *"Oi [nome]! Passando pra lembrar que seu pagamento de R$ [valor] vence [hoje, amanhã ou em X dias]. Qualquer dúvida, só chamar!"* |
| Atraso leve | *"Oi [nome], tudo bem? Notei que o pagamento de R$ [valor], que venceu dia [data], ainda tá em aberto. Consegue regularizar ou prefere combinar uma nova data?"* |
| Atraso longo | *"Oi [nome], o pagamento de R$ [valor] está em atraso há [X] dias. Preciso resolver isso com você — pode me passar uma data certa pra pagamento?"* |

O template preenche automaticamente: o nome (primeiro nome para pessoa, nome inteiro para empresa), valor formatado em R$, data de vencimento e quantidade de dias.

Quando um cliente tem mais de um título em aberto, o sistema não manda uma mensagem por título — ele gera **uma mensagem consolidada**, listando todos os valores e vencimentos, com abertura e fechamento adaptados a se há título vencido entre eles ou não.

---

## Status dos títulos

| Status | Significado |
|---|---|
| `aberto` | Pendente — aparece na lista do dia quando fica urgente |
| `pago` | Confirmado como pago — **único status que encerra o título de vez** |
| `promessa` | Cliente prometeu pagar numa data — sai da lista e **volta nessa data** |
| `sem_resposta` | Contato feito, sem retorno — sai da lista e **volta em 3 dias** |

> **Cobrança é um processo, não um evento.** Nenhuma dívida some da operação permanentemente sem
> ter sido paga. Se o cliente prometeu pagar dia 20, o título reaparece na lista no dia 20; se não
> respondeu, reaparece depois de alguns dias para uma nova tentativa. Quando um título volta, ele
> vem marcado com o motivo ("promessa de 20/09 vencida" / "voltou após sem resposta") para você
> saber que já falou com essa pessoa.
>
> Uma promessa **para o próprio dia** não tira o título da lista: a data já chegou, e ele fica à
> vista, marcado "promessa para hoje", para você conferir o pagamento. A tela não aceita promessa
> com data no passado.

Toda mudança de status é registrada como uma **interação**, que fica salva no histórico do cliente.

---

## Banco de dados (estrutura)

O sistema usa [Supabase](https://supabase.com) (PostgreSQL gerenciado).

```
clientes
  id           UUID (PK)
  nome         TEXT
  telefone     TEXT (único — chave de upsert no CSV)
  criado_em    TIMESTAMP   (sem fuso, gravado em UTC)

titulos
  id               UUID (PK)
  cliente_id       UUID (FK → clientes, ON DELETE CASCADE)
  valor            NUMERIC
  data_vencimento  DATE
  status           TEXT  [aberto | pago | promessa | sem_resposta]
  data_promessa    DATE        (nullable — status 'promessa': volta à fila nessa data)
  silenciado_ate   DATE        (nullable — status 'sem_resposta': fora da fila até aqui)
  resolvido_em     TIMESTAMPTZ (nullable — preenchido só ao virar 'pago';
                                é a fonte da métrica de receita recuperada)
  criado_em        TIMESTAMP   (sem fuso, gravado em UTC)
  importacao_id    UUID        (nullable, FK → importacoes, ON DELETE SET NULL —
                                de que importação veio)
  importacao_linha INTEGER     (nullable — de que linha do arquivo veio)
  numero_nota      TEXT        (nullable — número da nota, quando a planilha traz)

importacoes                    (um por análise de arquivo)
  id               UUID (PK)
  status           TEXT  [previa | confirmando | confirmada | interrompida | desfeita]
  arquivo_nome     TEXT
  total_linhas     INTEGER
  linhas_validas   INTEGER
  leitura          JSONB       (colunas reconhecidas, separador, como valor e data foram lidos)
  criado_em        TIMESTAMPTZ
  confirmada_em    TIMESTAMPTZ (nullable)
  desfeita_em      TIMESTAMPTZ (nullable — quando a importação foi desfeita)

importacao_linhas              (o que a prévia leu; ficam após confirmar e desfazer — prova da origem)
  id               UUID (PK)
  importacao_id    UUID (FK → importacoes, ON DELETE CASCADE)
  linha            INTEGER     (único por importação)
  nome, telefone, valor, data_vencimento, numero_nota
  original         JSONB       (nullable — as células mapeadas como vieram no arquivo)

interacoes
  id               UUID (PK)
  titulo_id        UUID (FK → titulos, ON DELETE SET NULL — apagar o título não apaga o histórico)
                   -- somente inserção (migration-06): só aceita marcar um resultado vazio
  mensagem_enviada TEXT
  data_envio       TIMESTAMP   (sem fuso, gravado em UTC)
  resultado        TEXT
  resultado_em     TIMESTAMPTZ (nullable — quando o resultado foi marcado)
  -- fotografia do envio, gravada no clique (nulos em interação antiga):
  telefone_destino, nome_destino, link_aberto, valor, data_vencimento,
  categoria, dias_atraso, regra_versao
```

> As colunas `TIMESTAMP` **não guardam fuso**: o Postgres do Supabase as preenche em UTC, e o
> banco as devolve sem o `Z` do fim. Lidas direto, elas aparecem como hora local — o histórico
> chegou a mostrar as interações três horas adiantadas. O app converte na exibição
> (`lib/format.ts::instanteDoBanco`). `resolvido_em` é `TIMESTAMPTZ` e não tem esse problema.

**Índice que carrega uma regra de negócio:**

```sql
idx_titulos_cobranca_unica
  UNIQUE (cliente_id, valor, data_vencimento, COALESCE(numero_nota, '')) WHERE status <> 'pago'
```

No máximo um título **não pago** por cliente/valor/vencimento/número da nota. É isso que impede que importar o
mesmo arquivo em duas abas ao mesmo tempo gere cobrança em duplicidade. O recorte
`WHERE status <> 'pago'` é intencional: um título já **pago** com os mesmos valores não bloqueia no
banco uma cobrança nova, e a tela pede que você confirme que ela é nova.

---

## Stack técnica

| Camada | Tecnologia |
|---|---|
| Framework | Next.js 16 (App Router, Server Components e Server Actions) |
| UI | React 19 + Tailwind CSS v4 |
| Sistema visual | Tokens semânticos em `globals.css` (`superficie`, `risco`, `atencao`, `marca`) + primitivas próprias em `components/ui` |
| Linguagem | TypeScript (modo estrito) |
| Banco de dados | Supabase (PostgreSQL) com RLS habilitado, acessado só pelo servidor |
| Parse de CSV | PapaParse |
| Autenticação | E-mail + senha (credencial única) · cookie HTTP-only assinado (HMAC-SHA256), verificado no Proxy |
| Testes | Vitest — 676 casos em 33 arquivos: domínio, política de I/O, sessão, leitura de resposta no navegador e formatação de exibição |

---

## Rodando localmente

### 1. Pré-requisitos

- **Node.js 20.9+** (exigência do Next.js 16)
- Uma conta no [Supabase](https://supabase.com) — o plano gratuito é suficiente

### 2. Criar o banco de dados

No painel do Supabase, vá em **SQL Editor** e execute, nesta ordem:

```
supabase/schema.sql
supabase/rls.sql
```

Se o banco **já existia** antes desta versão, rode também, nesta ordem:

```
supabase/migration-01-ciclo-operacional.sql
supabase/migration-02-titulo-aberto-unico.sql
supabase/migration-03-lote-de-importacao.sql
supabase/migration-04-desfazer-importacao.sql
supabase/migration-05-trilha-de-auditoria.sql
supabase/migration-06-trilha-imutavel.sql
supabase/migration-07-titulo-nao-pago-unico.sql
supabase/migration-08-numero-da-nota.sql
```

A **08** guarda o número da nota, para duas notas do mesmo cliente com valor e vencimento iguais não
contarem como uma. Não apaga nada. **Rode antes de usar esta versão**: sem ela, analisar um arquivo
falha com a instrução de rodá-la. Depois dela, não rode de novo a 02 nem a 07; elas se recusam.

A **07** faz a garantia contra cobrança repetida valer também para título em promessa ou sem
resposta. **Ela pode apagar cópias** em aberto e sem histórico: rode antes o diagnóstico que está no
cabeçalho do arquivo. **Rode depois de publicar esta versão**, não antes: a versão anterior, com
este índice, relataria importações inteiras como não gravadas.

A **04** cria a função `desfazer_importacao` e o status `desfeita`. Não apaga nada. Sem ela, o
botão "Desfazer" em Gerenciar dados responde com a instrução de rodar este arquivo.

A **05** acrescenta a trilha de auditoria: a fotografia de cada envio (número, nome, link, cálculo
e versão da regra), a hora em que o resultado foi marcado e a linha original do arquivo, que deixa
de ser apagada ao confirmar. Não apaga nada. **Rode antes de usar esta versão**: sem ela, registrar
um envio e analisar um arquivo falham com a instrução de rodá-la.

A **06** torna a trilha imutável: o histórico de cobrança passa a ser somente inserção, apagar um
título não apaga mais o histórico dele, e linha e lote de importação confirmados não podem ser
apagados. Não apaga nada. **Rode antes de usar esta versão**: sem ela, "Limpar tudo" apagaria o
histórico em cascata junto com os títulos.

A **03** cria o lote de importação: a prévia guarda o que leu e a confirmação lê de lá, e todo
título importado passa a saber de que importação e de que linha veio. Não apaga nada. Sem ela, a
importação para com a instrução de rodar este arquivo.

A **01** adiciona `silenciado_ate` e `resolvido_em` em `titulos` — colunas que o `schema.sql` não
cria em bancos existentes (ele usa `create table if not exists`). Sem elas, o card "Recuperado"
mostra "—" e registrar o resultado de um título falha com erro explícito.

A **02** cria o índice que impede dois títulos em aberto idênticos para o mesmo cliente. Sem ele,
duas importações simultâneas do mesmo arquivo (duas abas, por exemplo) gravam a mesma cobrança
duas vezes sem avisar. **Ela apaga duplicatas que já existam** no banco, preservando o histórico
de interações delas — leia o cabeçalho do arquivo antes de rodar.

O `schema.sql` cria as tabelas (`clientes`, `titulos`, `interacoes`, `importacoes`, `importacao_linhas`) e os índices necessários. O `rls.sql` habilita Row Level Security em todas — **passo obrigatório**: sem ele, qualquer pessoa que obtenha a URL do projeto e a chave anônima do Supabase consegue ler e escrever nas tabelas. Com RLS habilitado e nenhuma política criada, esse acesso fica bloqueado e o app continua funcionando porque fala com o banco pelo servidor, usando a `service_role`.

### 3. Variáveis de ambiente

Copie o arquivo de exemplo e preencha com os dados do seu projeto Supabase:

```bash
cp .env.local.example .env.local
```

São quatro variáveis obrigatórias e uma opcional:

```env
# Supabase → Settings > API > Project URL
NEXT_PUBLIC_SUPABASE_URL=

# Supabase → Settings > API > Project API keys > service_role
# NUNCA prefixar com NEXT_PUBLIC_. É a única forma do app acessar o banco
# depois que RLS está habilitado (passo 2), porque ela ignora RLS por
# definição e só é usada no servidor — nunca é enviada ao navegador.
SUPABASE_SERVICE_ROLE_KEY=

# Credencial de acesso ao painel — e-mail E senha, as duas obrigatórias.
# Não são contas de usuário: é uma credencial única da empresa, com duas
# partes. Trocar qualquer uma encerra as sessões abertas.
APP_EMAIL=
APP_PASSWORD=

# OPCIONAL — fuso da empresa (nome IANA). Vazio = America/Sao_Paulo.
# Embutido no build: mudou, refaça o build.
NEXT_PUBLIC_APP_FUSO=
```

> `ATLAS_MODO_TESTE=1` é só para a instância de teste, que não usa nenhuma das variáveis acima (ver
> [Teste com a sua planilha](#6-teste-com-a-sua-planilha-testar)).

> A chave anônima (`NEXT_PUBLIC_SUPABASE_ANON_KEY`) **não é mais necessária** — nenhum código a
> lê desde que o acesso ao banco passou a ser exclusivamente pela `service_role` no servidor.

> **`APP_EMAIL` ou `APP_PASSWORD` em branco:** em desenvolvimento, o app roda sem pedir login (conveniente, e o
> risco é local). Em produção (`NODE_ENV=production`) o app **se recusa a servir** e responde 503
> até as variáveis serem definidas — deixar dados de clientes acessíveis sem autenticação por
> descuido de configuração não é um modo de falha aceitável.

### 4. Instalar e rodar

```bash
npm install
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000).

### 5. Comandos disponíveis

| Comando | O que faz | Precisa de banco? |
|---|---|---|
| `npm run dev` | Sobe o servidor de desenvolvimento | Sim |
| `npm run build` | Gera o build de produção | Não |
| `npm run start` | Serve o build de produção | Sim |
| `npm run lint` | ESLint (config do Next) | Não |
| `npm run test` | Suíte automatizada (Vitest) | Não |
| `npx tsc --noEmit` | Checagem de tipos | Não |

---

## Como testar a aplicação

Esta seção é o roteiro completo de verificação: o que a máquina checa sozinha, o que precisa de um
par de olhos, e como provocar de propósito os erros que o sistema promete tratar bem.

### Caminho rápido (sem banco, ~2 minutos)

Tudo abaixo roda em repositório recém-clonado, **sem `.env.local` e sem Supabase**:

```bash
npm install
npm run test        # 33 arquivos, 676 casos — deve passar em ~2s
npm run lint        # sem saída = sem problema
npx tsc --noEmit    # sem saída = sem erro de tipo
npm run build       # build de produção completo
```

Saída esperada do `npm run test`:

```
 Test Files  14 passed (14)
      Tests  676 passed (676)
```

### 1. Testes automatizados

A suíte é **de domínio**: roda no ambiente `node`, sem jsdom, sem servidor e sem mock de
framework. Isso é possível porque as regras de negócio não estão dentro de componentes ou rotas —
estão em funções puras em `src/lib`, e as rotas apenas as chamam.

| Arquivo | Casos | O que garante |
|---|---|---|
| `src/lib/csv-import.test.ts` | 125 | Normalização de valor, data e telefone; **formato decidido pela coluna**; reconhecimento de colunas por alias; recusa de valor ambíguo; validação de linha; **paridade entre prévia e confirmação** (nada aprovado na prévia pode ser recusado na gravação); deduplicação e plano de importação |
| `src/lib/leitura-planilha.test.ts` | 79 | 63 planilhas bagunçadas (codificação, aspas, colunas em disputa, situação, valor, data, telefone): cada linha é lida certo, recusada com motivo ou vira pergunta |
| `src/lib/situacao.test.ts` | 30 | O título ainda é devido? Pago, cancelado, parcial, saldo, data de pagamento e texto desconhecido |
| `src/lib/linha-do-tempo.test.ts` | 25 | "De onde veio isto": origem com arquivo, linha, mapeamento e leitura; linha original; envio com a fotografia do momento; link que aponta para outro número; lacunas ditas como lacunas, nunca preenchidas; falha de leitura que não vira "sem origem" |
| `src/lib/fotografia.test.ts` | 5 | O que o envio grava: destino, cálculo do momento, mesma categoria da fila, versão da regra; leitura do número de um link `wa.me` |
| `src/lib/prioridade.test.ts` | 38 | Dias de atraso, categorização, score, agrupamento por cliente e o ciclo de vida (`estaNaFilaHoje`): quando promessa e silêncio devolvem o título à fila |
| `src/lib/sessao.test.ts` | 25 | Cookie de sessão: assinatura válida, recusa de valor forjado ou adulterado, expiração verificada no servidor, vínculo com o segredo |
| `src/lib/supabase-io.test.ts` | 20 | Política de acesso ao banco: prazo (timeout), classificação de falha de infraestrutura, paginação que busca **todas** as páginas |
| `src/lib/resposta-http.test.ts` | 16 | Como o navegador lê a resposta de uma rota: sessão expirada (o desvio para `/login` chega como 200 com HTML), queda de rede e corpo que não é JSON nunca viram sucesso nem botão travado |
| `src/lib/format.test.ts` | 23 | Formatação de exibição: plural, telefone, datas sem passar por fuso, `timestamp` do banco lido como UTC, rótulo de vencimento |
| `src/lib/mapeamento.test.ts` | 17 | Mapeamento de colunas: assinatura do cabeçalho (ordem não importa, coluna a mais importa), mapeamento escolhido na tela (coluna inexistente, campo faltando, a mesma coluna para dois campos), exemplos por coluna e telefones que juntam nomes diferentes |
| `src/lib/desfazer-importacao.test.ts` | 13 | Desfazer importação: o que sai (só aberto sem histórico) e o que fica (pago, com cobrança registrada), com o valor; quais estados podem ser desfeitos; relatório da função do banco lido sem inventar número; banco sem a migration-04 |
| `src/lib/lote-importacao.test.ts` | 13 | Lote de importação: id válido, prazo da prévia, por que um lote não pode ser confirmado (já confirmado, em andamento, expirado) e reconhecer banco sem a migration-03 |
| `src/lib/importacao.test.ts` | 14 | Gravação do lote: caminho normal, conflito de unicidade (duas importações simultâneas) e falhas que não são conflito |
| `src/lib/fuso.test.ts` | 19 | Que dia é hoje na empresa com o servidor em UTC, Brasília ou Tóquio, perto da meia-noite; "vence hoje" e "vence amanhã" na mensagem; fuso inválido recusado |
| `src/lib/contato.test.ts` | 13 | Último contato por cliente, o rótulo "hoje às 10:32" / "há 3 dias" e o de retorno à fila (promessa para hoje não é "vencida") |
| `src/lib/recuperacao.test.ts` | 13 | Janela de 30 dias, soma da receita recuperada e a série por dia, que soma o mesmo total |
| `src/lib/carteira.test.ts` | 16 | Faixas de vencimento e maiores devedores: as partes somam o "em aberto" do indicador |
| `src/lib/evolucao-da-carteira.test.ts` | 8 | Saldo em aberto e vencido por dia: desde quando dá para provar, e o último dia igual aos indicadores |
| `src/lib/cobrancas-por-dia.test.ts` | 1 | Clientes cobrados por dia, um por número, no fuso da empresa |
| `src/lib/contagem.test.ts` | 11 | O número animado termina no valor exato, sem passar dele nem mostrar fração de centavo |
| `src/lib/grafico.test.ts` | 11 | Marcas do eixo, curva que não passa dos valores e ponto sob o cursor |
| `src/lib/filtro-da-fila.test.ts` | 7 | Quem aparece em cada filtro da lista, inclusive com títulos em prazos diferentes |
| `src/lib/como-chamar.test.ts` | 22 | Pessoa pelo primeiro nome, empresa pelo nome inteiro, e a mensagem que sai disso |
| `src/lib/lista-aos-poucos.test.ts` | 4 | Quantos clientes a fila desenha, sem nunca esconder o próximo a cobrar |
| `src/lib/limites-da-importacao.test.ts` | 3 | Limite de linhas e de tamanho: o que a recusa diz, igual na importação e em `/testar` |
| `src/lib/credenciais.test.ts` | 9 | Normalização de e-mail e derivação do segredo de sessão a partir das duas partes |
| `src/lib/rate-limit.test.ts` | 9 | Contagem dentro da janela, expiração e expurgo de entradas velhas (o "agora" é parâmetro, então o teste acerta o relógio) |

Rodar um arquivo só, ou em modo watch:

```bash
npx vitest run src/lib/prioridade.test.ts
npx vitest            # watch
```

**O que a suíte não cobre, de propósito:** componentes React, route handlers e a integração real
com o Supabase. Essa parte é verificada pelo roteiro manual abaixo — o que significa que uma
mudança em tela ou rota **precisa** ser testada à mão antes de ser considerada pronta. Mudança de
interface também se confere **visualmente**, no desktop e numa largura de celular (375px), sem
rolagem para os lados.

### 2. Dados de exemplo inclusos

O repositório traz dois CSVs prontos para exercitar a importação:

**`teste.csv`** — o caso fácil: separador vírgula, cabeçalho canônico, 6 linhas.

| Esperado na prévia | |
|---|---|
| Títulos prontos | **6** |
| Linhas ignoradas | **0** |
| Separador detectado | `,` |

**`teste_varejo.csv`** — o caso real: exportação estilo ERP, separador `;`, cabeçalho em caixa alta
(`CLIENTE`, `CELULAR`, `VL_TOTAL`, `VENCTO`), colunas extras que o Atlas ignora (`CPF/CNPJ`,
`ENDEREÇO`, `OBS`, `VENDEDOR`), telefones em cinco formatos diferentes, valores como `R$ 3.200,00`,
`450.50`, `1.850,00` e `200`, datas em `DD/MM/AAAA`, `AAAA-MM-DD`, `DD-MM-AAAA` e `DD.MM.AAAA`.

| Esperado na prévia | |
|---|---|
| Títulos prontos | **11** |
| Linhas ignoradas | **2** |
| Linha 10 (`JOSE CARLOS BARBOSA NETO`) | recusada — `Valor inválido — "VALOR ZERADO"` |
| Linha 11 (`Luciana Aparecida Rodrigues`) | recusada — `Data inválida — "VENCE EM AGOSTO"` |
| Separador detectado | `;` |
| Colunas identificadas | CLIENTE → nome, CELULAR → telefone, VL_TOTAL → valor, VENCTO → data_vencimento |

> Os vencimentos desses arquivos estão em julho e agosto de 2026. Dependendo de quando você
> testar, eles caem todos em **Vencidos** e o filtro **A vencer** fica zerado — o que é o
> comportamento correto, não um defeito. Para exercitar a seção preventiva, edite algumas datas
> para hoje, amanhã e daqui a 3 dias.

Para testar a **recusa de valor ambíguo**, acrescente esta linha ao `teste_varejo.csv`:

```
CLIENTE AMBIGUO;;11999990099;Rua Teste 1;1.500;10/12/2026;;João
```

Ela deve aparecer como **ignorada**. Como o `teste_varejo.csv` mistura `R$ 3.200,00` com `450.50` e
`3200.00` na mesma coluna, a explicação é que a coluna mistura os dois padrões e por isso não
decide. O painel **Arquivo** diz o mesmo em "Como os números e as datas foram lidos". Para ver a
coluna decidir, troque `450.50` por `450,50` e `3200.00` por `3200,00`: a linha passa a entrar como
R$ 1.500,00.

### 3. Roteiro manual

Precisa de banco configurado e `npm run dev` rodando. A ordem importa: os cenários constroem
estado uns para os outros.

#### Cenário 0 — Login e sessão

1. Acesse `http://localhost:3000` deslogado → deve **redirecionar para `/login`**.
2. Erre a senha → mensagem genérica *"E-mail ou senha incorretos"* (nunca "senha incorreta", que
   confirmaria que o e-mail existe).
3. Acerte e-mail e senha → entra na lista do dia.
4. Recarregue a página → continua logado (cookie de 30 dias).
5. Clique em **"Sair"**, no canto direito da barra → volta ao login, e abrir `/` de novo exige
   login.

✅ **Passou se:** nenhuma rota do app abre sem login, o erro não diferencia e-mail de senha, e
"Sair" encerra a sessão.

#### Cenário 1 — Fluxo completo

1. Clique em **"Importar planilha"**, na barra lateral, e arraste ou selecione `teste_varejo.csv`.
2. Clique em **"Analisar planilha"**. Confira a prévia contra a tabela da seção anterior:
   11 prontos, 2 ignorados, separador `;`, colunas identificadas, e a amostra com os valores e as
   datas lidos. **Nada foi gravado ainda.**
3. Clique em **"Confirmar importação de 11 títulos"** → o relatório deve informar 11 títulos
   importados.
4. Vá para a **Lista do dia** e confira que os clientes aparecem com os vencidos primeiro, por
   prioridade (maior `dias × valor` no topo), e sob o filtro certo.
5. Expanda uma linha → a mensagem deve citar o primeiro nome (ou o nome inteiro, se for empresa), o valor formatado em R$ e os dias de
   atraso. Cliente com mais de um título deve ter **uma** mensagem consolidada citando todos.
6. Clique em **Cobrar** → abre o WhatsApp Web/app com o texto preenchido. De volta ao
   Atlas, a linha passa a dizer **"Contatado hoje às HH:MM"**, o botão vira
   **Reenviar**, e o progresso de hoje conta mais um cliente contatado.
7. Registre **"Pago"** num título → a tela pede confirmação dizendo o valor. Confirme → aquele
   título some, e um aviso no canto confirma o registro; a linha do cliente continua se ele ainda
   tiver outros.
8. Registre **"Prometeu pagar"** → deve pedir uma data antes de confirmar, e recusar data no
   passado.
9. Registre **"Sem resposta"** → some sem pedir data.

✅ **Passou se:** os números do relatório batem com a prévia, a ordenação respeita a prioridade e
cada resultado registrado remove só o título certo.

#### Cenário 2 — Histórico do cliente

1. Na lista do dia, clique no nome de um cliente que você acabou de cobrar.
2. O histórico deve listar todos os títulos dele e, em cada um, as interações com data/hora e a
   mensagem que foi enviada.

✅ **Passou se:** o envio e o resultado registrados no cenário 1 aparecem aqui.

#### Cenário 3 — Deduplicação

1. Importe `teste.csv` (analisar + confirmar).
2. Importe o **mesmo arquivo** de novo: já na prévia, antes de confirmar, deve informar que
   6 títulos seriam ignorados por duplicação.
3. Duplique uma linha **dentro do próprio arquivo** e importe: a prévia conta uma como duplicata e
   a gravação grava só uma.
4. Abra `/upload` em **duas abas**, analise o mesmo arquivo nas duas e confirme quase ao mesmo
   tempo. As duas telas terminam sem erro e o total no banco é o do arquivo — não o dobro. Uma aba
   reporta os títulos como gravados, a outra como duplicatas.

5. Marque um título como **promessa** e outro como **pago** e importe o arquivo de novo: o da
   promessa conta como duplicata e continua em promessa; o pago aparece em "Já pagos no Atlas",
   desmarcado, e só entra se você marcar.

✅ **Passou se:** em nenhum dos cinco caminhos o mesmo título entra duas vezes.

#### Cenário 4 — Colunas com nomes de ERP

1. Importe `teste_varejo.csv` (ou crie um CSV com `sacado`, `celular`, `vl_titulo`, `vencimento`).
2. O sistema deve identificar as quatro colunas sozinho e ignorar as demais.
3. Agora renomeie a coluna do valor para algo que ele não conhece (`xpto`) e analise de novo:
   deve **falhar com uma mensagem útil**, listando as colunas encontradas e os nomes aceitos.

✅ **Passou se:** o reconhecimento funciona sem configuração, e a falha explica como resolver.

#### Cenário 5 — Ciclo de vida: nada some sem ser pago

1. Registre **"Prometeu pagar"** num título com a data de **hoje** → ele **continua na lista**,
   marcado "promessa para hoje": a data chegou, e o título fica à vista para você conferir o
   pagamento. (A tela não aceita data no passado.)
2. Para ver uma promessa **quebrada** sem esperar, registre para amanhã e ajuste `data_promessa`
   direto no banco para ontem. Recarregue a lista → o título **reaparece**, marcado "promessa de
   DD/MM vencida".
3. Registre **"Sem resposta"** → sai da lista. Ele volta sozinho em 3 dias (para conferir sem
   esperar, ajuste `silenciado_ate` direto no banco).
4. Registre **"Pago"** → sai da lista e **não volta mais**.
5. Confirme que o card **Recuperado** subiu exatamente o valor daquele título.

✅ **Passou se:** só "Pago" encerra o título, e a métrica de recuperação reflete o valor exato.

#### Cenário 6 — Limpeza de dados

1. Acesse **"Dados"** e confira os números contra o que você importou.
2. **"Limpar títulos pagos"** → a confirmação diz quantos títulos saem; só os pagos somem, e
   promessa e sem resposta permanecem.
3. **"Limpar tudo"** → o botão só libera depois que você digita `EXCLUIR TUDO`; as telas voltam
   ao estado inicial, e a contagem de interações continua a mesma (a trilha fica no banco).

✅ **Passou se:** a limpeza parcial preserva o que ainda é dívida em aberto.

### 4. Testando os modos de falha

Esta é a parte que diferencia o Atlas de um CRUD: **o sistema promete se comportar bem quando algo
dá errado.** Vale verificar.

#### Cookie de sessão forjado

Com o servidor rodando e credencial configurada:

```bash
curl -i -H "Cookie: atlas_auth=1" http://localhost:3000/api/dados
```

**Esperado:** redirecionamento para `/login` — nunca os dados. O mesmo vale para um valor inventado,
para um valor com a data de validade esticada na mão e para um cookie assinado com outra senha.
(Esse caminho também é coberto pelos 25 casos de `sessao.test.ts`.)

#### Limite de tentativas de login

```bash
for i in $(seq 1 11); do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3000/api/login \
    -H 'content-type: application/json' \
    -d '{"email":"errado@exemplo.com","password":"errada"}'
done
```

**Esperado:** `401` nas primeiras tentativas e `429` a partir da 11ª dentro da janela de 5 minutos.

#### Banco indisponível

Aponte o app para um host que não existe e suba de novo:

```env
NEXT_PUBLIC_SUPABASE_URL=https://host-que-nao-existe.supabase.co
```

**Esperado:**

- **Lista do dia:** aviso de erro em vermelho — **nunca** uma lista vazia, que significaria "não há
  o que cobrar hoje".
- **`/dados`:** aviso de dados indisponíveis, com botão de tentar de novo, e **sem** os botões de
  limpeza (não se apaga o que não se consegue ler).
- **Upload:** se a queda acontecer no meio da gravação, o relatório fica vermelho, informa quantos
  títulos entraram antes da falha e avisa que reimportar o arquivo é seguro.

#### Sessão expirada e rede fora do ar no meio do uso

A sessão pode vencer com a tela aberta, e a conexão pode cair. Para provocar, use as ferramentas
de desenvolvedor do navegador: apague o cookie `atlas_auth` (aba Aplicativo › Cookies) ou ative o
modo offline (aba Rede).

**Esperado:**

- **Importar planilha:** "Analisar planilha" mostra a mensagem e **volta ao normal** — antes ficava
  em "Analisando…" para sempre. Na confirmação, o aviso aparece **na própria prévia**; com sessão
  expirada ele garante que nada foi gravado e oferece "Entrar de novo".
- **`/dados`:** "Sessão expirada", com "Entrar de novo" — **sem** números e **sem** os botões de
  limpeza.
- **Login com a rede fora:** mensagem de falha de conexão, e o botão volta a "Entrar".

#### Produção sem credencial

```bash
npm run build
# suba o servidor com APP_EMAIL e APP_PASSWORD vazios e NODE_ENV=production
npm run start
```

**Esperado:** HTTP **503** com a mensagem de configuração ausente — o app se recusa a servir em vez
de abrir todas as rotas.

#### Banco sem as migrations

Se você criou o banco só com `schema.sql` num projeto que já existia, o card **Recuperado** mostra
`—` em vez de `R$ 0,00`, e registrar um resultado falha com erro explícito. Isso é o comportamento
correto: zero seria uma afirmação falsa sobre dinheiro.

Sem a **migration-03**, analisar um arquivo responde com a instrução de rodar
`supabase/migration-03-lote-de-importacao.sql` — nada é gravado. Sem a **migration-04**, desfazer
uma importação responde com a instrução de rodar `supabase/migration-04-desfazer-importacao.sql` —
nada é removido. Sem a **migration-05**, registrar um envio e analisar um arquivo respondem com a
instrução de rodar `supabase/migration-05-trilha-de-auditoria.sql`.

### 5. Checklist de aceitação

| # | Verificação | Como |
|---|---|---|
| 1 | Suíte automatizada verde | `npm run test` → 676/676 |
| 2 | Lint e tipos limpos | `npm run lint` · `npx tsc --noEmit` |
| 3 | Build de produção | `npm run build` |
| 4 | Login exigido em toda rota | Cenário 0 |
| 5 | Prévia não põe nada na fila (só guarda o lote) | Cenário 1, passo 2 |
| 6 | Números da prévia = números do relatório | Cenário 1, passos 2–3 |
| 7 | Prioridade correta na fila | Cenário 1, passo 4 |
| 8 | Importar duas vezes não duplica | Cenário 3 |
| 9 | Colunas de ERP reconhecidas | Cenário 4 |
| 10 | Só "Pago" encerra um título | Cenário 5 |
| 11 | Limpeza parcial preserva dívida aberta | Cenário 6 |
| 12 | Cookie forjado não entra | Modos de falha |
| 13 | Banco fora do ar não vira lista vazia | Modos de falha |
| 14 | Sessão expirada e rede fora viram mensagem, não botão travado | Modos de falha |
| 15 | "Sair" encerra a sessão | Cenário 0, passo 5 |
| 16 | "Pago" pede confirmação com o valor | Cenário 1, passo 7 |
| 17 | Quem já foi contatado hoje continua marcado depois de recarregar | Cenário 1, passo 6 |
| 18 | Telas cabem em 375px sem rolagem para os lados | Ferramentas do navegador, modo dispositivo |

---

## Estrutura de pastas

```
src/
├── app/
│   ├── page.tsx               # Lista do dia (home) — clientes agrupados por prioridade
│   ├── login/page.tsx         # Tela de login
│   ├── upload/page.tsx        # Importar CSV (prévia + confirmação)
│   ├── dados/page.tsx         # Gerenciar dados
│   ├── clientes/[id]/page.tsx # Histórico do cliente
│   ├── {login,upload,dados}/layout.tsx  # Só o título da aba (página Client Component não exporta metadata)
│   ├── layout.tsx             # Casca: barra, "pular para o conteúdo", avisos flutuantes, título por aba
│   ├── loading.tsx · error.tsx · not-found.tsx  # Carregamento, erro inesperado e 404 próprios
│   ├── icon.svg               # Ícone da aba (símbolo do Atlas)
│   ├── globals.css            # Sistema visual: tokens de cor, tipografia, superfície e movimento
│   └── api/
│       ├── login/route.ts                # Autenticação (rate limit + comparação constant-time)
│       ├── logout/route.ts               # Sair: apaga o cookie deste navegador (POST, pública no proxy)
│       ├── upload-csv/route.ts           # Prévia do CSV (só leitura, não grava nada)
│       ├── upload-csv/confirmar/route.ts # Confirmação — grava clientes e títulos no banco
│       └── dados/route.ts                # Estatísticas e limpeza
├── components/
│   ├── FilaCobranca.tsx       # A fila como <table>, com filtro por prazo e busca por nome
│   ├── CobrarHoje.tsx         # Quanto cobrar hoje, por prazo, e progresso do dia
│   ├── EvolucaoDaCarteira.tsx # Em aberto e vencido por dia (leitura própria)
│   ├── DistribuicaoDosVencimentos.tsx # Em aberto por vencimento
│   ├── GraficoRecuperado.tsx  # Pagamentos por dia, com período
│   ├── HistoricoDeCobrancas.tsx # Clientes cobrados por dia (leitura própria)
│   ├── MaioresDevedores.tsx   # Quem mais deve
│   ├── DivisaoPorPrazo.tsx    # O total por prazo, clicável
│   ├── RecorteDaFila.tsx      # Filtro da lista, compartilhado com os cards
│   ├── graficos/              # Linhas, colunas, dica e estado vazio, sem biblioteca
│   ├── ClienteLinha.tsx       # Linha do cliente: totais, último contato, ações e expansão com os títulos
│   ├── Avisos.tsx             # Avisos flutuantes de registro (provedor no layout)
│   ├── Navbar.tsx             # Barra lateral (no celular, no topo), com "Sair"
│   ├── NavbarWrapper.tsx      # Oculta a navbar no login e em /testar
│   ├── Marca.tsx              # Símbolo e logotipo do Atlas
│   └── ui/                    # Primitivas: Pagina, CabecalhoPagina, Painel, Aviso, KpiCard, Badge, Placa,
│                              #   Botao, BotaoIcone, Icone, Seletor, Barra, AnimatedNumber
├── lib/
│   ├── supabase.ts            # Cliente do banco (service_role, lazy, só no servidor)
│   ├── supabase-io.ts         # Política de acesso: prazo, falha de dependência, paginação
│   ├── prioridade.ts          # Priorização, agrupamento e ciclo de vida (estaNaFilaHoje)
│   ├── carteira.ts            # Tudo em aberto, por vencimento e por cliente
│   ├── evolucao-da-carteira.ts # Saldo por dia, só nos dias que dá para provar
│   ├── cobrancas-por-dia.ts   # Clientes cobrados por dia, da trilha
│   ├── filtro-da-fila.ts      # Quem aparece em cada filtro
│   ├── contagem.ts, grafico.ts # Quadros do número animado e geometria dos gráficos
│   ├── recuperacao.ts         # Apuração da receita recuperada, total e por dia
│   ├── csv-import.ts          # Aliases de coluna, normalização, validação e plano de importação
│   ├── arquivo-csv.ts         # Bytes → grade de células, ou o motivo de não abrir
│   ├── situacao.ts            # O título ainda é devido? (situação, pagamento, saldo)
│   ├── ensaio.ts              # Leitura + lista do dia sem banco, no navegador (/testar)
│   ├── leitura-planilha.ts    # Grade → lidas, ignoradas, fora ou perguntas
│   ├── importacao.ts          # Gravação do lote de títulos (trata conflito de duplicidade)
│   ├── credenciais.ts         # Credencial do ambiente e derivação do segredo de sessão
│   ├── sessao.ts              # Valor de cookie assinado (HMAC) com expiração verificada
│   ├── rate-limit.ts          # Limitador de tentativas por chave, com "agora" injetável
│   ├── templates.ts           # Mensagens de cobrança (individuais e consolidadas)
│   ├── format.ts              # Formatação de exibição: moeda, plural, datas, hora vinda do banco
│   ├── contato.ts             # Último contato por cliente e rótulo de retorno à fila
│   ├── resposta-http.ts       # Como o navegador lê a resposta de uma rota (sessão, rede, corpo)
│   └── *.test.ts              # Os 11 arquivos de teste, ao lado do código que testam
├── actions/
│   └── index.ts               # Server Actions: registrar envio e atualizar status
├── types/
│   └── index.ts               # Tipos TypeScript compartilhados
└── proxy.ts                   # Gate de autenticação (middleware do Next 16)

supabase/
├── schema.sql                            # DDL — banco novo
├── rls.sql                               # Habilita RLS (rodar depois do schema)
├── migration-01-ciclo-operacional.sql    # Colunas do ciclo — bancos já existentes
├── migration-02-titulo-aberto-unico.sql  # Índice único de título em aberto
├── migration-03-lote-de-importacao.sql   # Lote de importação e origem de cada título
├── migration-04-desfazer-importacao.sql  # Desfazer uma importação (função no banco)
├── migration-05-trilha-de-auditoria.sql  # Fotografia do envio e linha original (auditoria)
├── migration-06-trilha-imutavel.sql      # Histórico de cobrança e lotes não se apagam
├── migration-07-titulo-nao-pago-unico.sql # Índice único de título não pago
└── migration-08-numero-da-nota.sql       # Número da nota na identidade do título

teste.csv          # Planilha de exemplo — caso simples
teste_varejo.csv   # Planilha de exemplo — caso realista (ERP, formatos misturados, linhas ruins)
```

---

## Decisões de engenharia

As escolhas que explicam o código, cada uma com o arquivo onde ela vive. O raciocínio completo
está nos comentários de cabeçalho desses arquivos e em [ARCHITECTURE.md](ARCHITECTURE.md).

| Decisão | Por quê | Onde |
|---|---|---|
| **Cookie de sessão assinado (HMAC-SHA256), com a expiração dentro do valor assinado** | O gate antes comparava o cookie com a string `1`: `curl -H 'Cookie: atlas_auth=1'` entrava sem ver a senha, inclusive nas rotas que expõem dados de clientes e apagam tudo. `maxAge` é só instrução ao navegador — quem monta a requisição à mão não obedece. | `lib/sessao.ts`, `proxy.ts` |
| **Chave de sessão derivada de e-mail + senha** | Não introduz uma env var nova e obrigatória (cujo modo de falha seria "ninguém loga"), e dá o efeito desejável de **trocar a senha encerrar as sessões abertas**. | `lib/credenciais.ts` |
| **Falhar fechado em produção sem credencial** | Servir dados de clientes sem autenticação por descuido de configuração não é modo de falha aceitável: 503 em vez de liberar. Em desenvolvimento, libera — o risco é local. | `proxy.ts` |
| **Toda leitura do banco é paginada e tem prazo** | O PostgREST corta a resposta em 1000 linhas — medido neste projeto: com 1149 títulos não pagos, um `select` sem paginar devolveu 1000, e a fila perdia o resto em silêncio. E sem prazo, uma queda de DNS deixava a home carregando por mais de um minuto. | `lib/supabase-io.ts` |
| **Lista vazia nunca pode significar "a consulta falhou"** | Falha de leitura vira exceção e aviso em vermelho; `/dados` esconde os botões de limpeza enquanto o estado real for desconhecido — já foi possível ver "0 títulos" por erro de leitura e clicar em "Limpar tudo" logo abaixo. | `app/page.tsx`, `app/dados/page.tsx` |
| **Valor ambíguo é recusado, não adivinhado** | `1.500` é mil e quinhentos em BR e um e cinquenta em US. O sistema gravava **R$ 1,50 no lugar de R$ 1.500** sem avisar. Uma cobrança recusada e visível é melhor que uma errada e silenciosa. | `lib/csv-import.ts` |
| **Unicidade garantida por índice parcial no banco, não por checagem no app** | Duas abas confirmando a mesma importação passavam pelas duas checagens antes de qualquer gravação. Só o banco resolve corrida; o app trata o conflito e reporta como duplicata. | `supabase/migration-08…`, `lib/importacao.ts` |
| **Prévia e confirmação compartilham a mesma validação** | Sem isso, uma linha aprovada na prévia podia ser recusada na gravação — e há um teste de paridade só para travar essa divergência. | `lib/csv-import.ts` + `csv-import.test.ts` |
| **"—" em vez de "R$ 0,00" quando a apuração não pôde ser feita** | Zero é uma afirmação sobre dinheiro. Se o dado não existe, o certo é dizer que não existe. | `lib/recuperacao.ts` |
| **A fila é uma `<table>` de verdade** | São dados tabulares, e o leitor de tela depende da associação célula-cabeçalho para anunciar "Valor em aberto: R$ 5.600,00" em vez de ler números soltos. | `components/FilaCobranca.tsx` |
| **Rate limit extraído para uma lib com "agora" injetável** | O comportamento que interessa é temporal (janela expira, contagem reinicia). Dentro da rota, só seria observável subindo servidor e esperando cinco minutos. | `lib/rate-limit.ts` |
| **Cores e tipografia em tokens semânticos** | `bg-superficie`/`text-risco` em vez de `bg-white`/`text-red-600` permite mudar identidade, adicionar tema escuro ou um segundo domínio sem caçar classe por classe. | `app/globals.css` |
| **A cor é uma escala de urgência, a mesma em toda tela** | Vermelho = atraso longo, laranja = atraso leve ou vence hoje, amarelo = a vencer, verde = pago, azul = total em aberto. O card "A vencer" era âmbar e a linha correspondente da tabela, cinza: a mesma coisa em duas cores. O texto secundário foi medido e passa no contraste AA. | `app/globals.css`, `components/ui/Badge.tsx` |
| **Resposta de rota lida por uma função só, no navegador** | Sem sessão, o proxy devolve a chamada de API para o login, e o navegador recebe **200 com o HTML do login**. Lido como sucesso, isso mostrava os botões de exclusão sem números; lido como JSON, travava o botão de análise para sempre. | `lib/resposta-http.ts` |
| **"Pago" pede confirmação com o valor, em vez de oferecer desfazer** | É o único resultado sem volta. Desfazer seria edição de título, fora de escopo, e mexeria em `resolvido_em`, que sustenta a métrica de recuperado. | `components/ClienteLinha.tsx` |
| **O último contato vem do banco, não do estado da tela** | O título continua na fila depois do envio; a única pista de envio era a cor do ícone, que sumia ao recarregar — e a mesma pessoa podia ser cobrada duas vezes no dia. | `lib/contato.ts`, `app/page.tsx` |
| **"Hoje" é o dia na empresa, não no servidor** | Num servidor em UTC, a partir das 21h de Brasília quem vencia no dia já era cobrado como atrasado. | `lib/fuso.ts` |
| **Hora vinda do banco é lida como UTC** | As colunas `TIMESTAMP` não guardam fuso, e ler como hora local adiantava o histórico em três horas. | `lib/format.ts` |

---

## Limitações conhecidas do v0

- A autenticação é por uma credencial única da empresa (e-mail + senha). **Não há usuários individuais**, nem separação por empresa, nem registro de quem fez cada ação.
- O rate limit do login é em memória do processo: não sobrevive a restart nem é compartilhado entre instâncias. Serve ao deploy de instância única de hoje.
- Não há envio automático de mensagens — o WhatsApp é aberto manualmente.
- Não há notificações ou lembretes agendados: a reentrada de um título acontece quando você abre
  a lista do dia, não por aviso ativo.
- A exportação de relatórios não está implementada.
- A importação aceita até 20.000 linhas e 4 MB por arquivo. Acima disso a tela diz o tamanho do
  arquivo, o limite e o que fazer, e nada é importado.
- A lista do dia mostra 50 clientes por vez, com "Mostrar mais"; totais, filtros, busca e ordem valem
  para todos. Com muitos milhares de clientes na fila a página ainda demora a abrir (cerca de 10 s com
  20 mil, em desenvolvimento).
- Não é possível editar um cliente ou título já importado pela interface (nome ou telefone errado).
  A saída é corrigir na origem e reimportar, ou alterar direto no banco. Pelo mesmo motivo, um
  resultado registrado não se desfaz pela tela — por isso "Pago" pede confirmação antes de gravar.
- O fuso é um só por instância (`NEXT_PUBLIC_APP_FUSO`, padrão Brasília) e entra no build: mudar
  exige novo build.
- Não há tema escuro. Os tokens de cor já estão organizados para recebê-lo.
- Data ambígua entre DD/MM e MM/DD (`03/04/2026`) entra como DD/MM quando **nenhuma** data da
  coluna prova a ordem. A prévia mostra que a leitura foi por padrão, mas não pede confirmação
  específica para isso ([PLANEJAMENTO.md](PLANEJAMENTO.md) §5.3).

**Sobre a métrica de receita recuperada:**

- Conta apenas títulos marcados como **pago dentro do Atlas**, com a data em que foram marcados.
  Pagamentos registrados fora do sistema não aparecem.
- Títulos que já estavam pagos **antes** desta funcionalidade existir ficam de fora, porque não
  têm data de pagamento registrada. A apuração vale a partir da adoção — datar retroativamente
  produziria um número inventado.
- A janela é fixa em 30 dias e não é configurável pela interface.
- Apagar títulos pagos (em "Dados") remove esses valores da apuração.
- A mensagem gerada não se adapta a uma promessa quebrada: um título que volta usa o texto da
  categoria de urgência dele. Para o caso comum (título vencido) o texto funciona; para uma
  promessa sobre título ainda a vencer, a mensagem fala de vencimento e ignora o combinado.

---

## Documentação do projeto

| Documento | Para quê |
|---|---|
| **README.md** (este arquivo) | O produto, como rodar e como testar |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Módulos, dependências, fluxos de dados, onde vivem as regras, pontos frágeis e observações de segurança |
| [PLANEJAMENTO.md](PLANEJAMENTO.md) | Evolução pós-v0: limitações que bloqueiam o crescimento, arquitetura proposta, papel da IA, fases |
| [CLAUDE.md](CLAUDE.md) | Contexto e regras de atuação para assistentes de código neste repositório |
