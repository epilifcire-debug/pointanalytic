# Vendas por evento e por vendedor
Status: pronto (nível Leve), esperando publicação

## Problema e objetivo
Quando o dia tem mais de um evento (ex.: Pré-Réveillon e paGGodin), o relatório geral traz os vendedores somados de todos os eventos, então não dá para saber quanto cada vendedor vendeu em cada evento.
O relatório **Múltiplos Eventos Detalhado com um evento só marcado** tem o mesmo formato do geral e traz a seção "Vendas por Usuário" só daquele evento (conferido com os PDFs de 26/12/2026: a soma dos dois eventos por vendedor bate com o geral, total R$ 35.500,00).

Deu certo quando: no Fechamento de um dia de Shows aparece o valor de cada evento e a tabela "vendedor × evento" (ex.: Eric Silva — Pré-Réveillon R$ 1.760,00, paGGodin R$ 2.490,00), e a soma por vendedor confere com o relatório geral.

## Fora do escopo
- Importação manual de relatório por evento na tela Importar (continua só o geral; o coletor faz os por evento).
- Mudar dashboards, fechamento ou conferência: o total do dia continua vindo só do relatório geral.
- Pré-Caju: funciona igual, mas só será usado quando ele voltar a vender.

## Como funciona
**Coletor (PC do Eric):** para cada dia e operação, como hoje, gera e envia o relatório geral. Depois lê o geral (do disco) e, para cada cartão de `eventos.json` cujo evento teve venda no geral, gera o relatório só daquele evento (`relatorio-AAAA-MM-DD--<evento>.pdf`, na mesma pasta do mês) e envia marcando o evento. PDF que já existe não é gerado de novo; então rodar o `historico` em dias antigos completa só os por evento que faltam. `--sem-eventos` pula os por evento (para rodadas rápidas).

**App:** o Fechamento ganha o cartão "Por evento": total de cada evento no dia (dos dados que já existem) e a tabela vendedor × evento (dos relatórios por evento). Se faltar o relatório de algum evento ou a soma de um vendedor não bater com o geral, mostra um aviso no próprio cartão. A Conferência financeira mostra, abaixo do total do vendedor, quanto foi em cada evento. O Histórico marca a linha com o nome do evento.
Estados: sem relatórios por evento no dia → o cartão diz que ainda não chegaram (não é erro); carregando/erro usam os mesmos do Fechamento.

- v0.5.0: o cartão "Por evento" do Fechamento também mostra uma tabela com crédito, débito, Pix, dinheiro (e boleto/não informada quando houver) de cada evento, somados dos relatórios por evento. No topo do Fechamento, botões "Geral | <evento>": ao escolher um evento, a tabela de vendedores × formas, os totais por forma e a comparação usam só o relatório daquele evento (comparado com as vendas do evento). Fechar/reabrir o dia continua só na visão Geral.

## Dados e permissões
Migração `db/005_relatorio_por_evento.sql` (só acrescenta, não apaga nada):
- `report_imports.evento text` (nome normalizado do evento; `null` = relatório geral).
- Dia único passa a ser por operação + dia + evento (`checar_dia_unico`).
- `importar_relatorio` grava `evento`; se vier evento, recusa PDF que traga venda de outro evento.
- Relatório por evento é aceito mesmo com o dia fechado (não muda nenhum total do fechamento); excluir também.
- Views `v_vendas` e `v_pagamentos` passam a ler só relatórios gerais (`evento is null`) — sem isso os valores dobrariam.
- Nova view `v_pagamentos_evento` (dia, operação, evento, vendedor, forma, valor) só dos relatórios por evento.
- Nomes novos de vendedor vindos de relatório por evento entram na lista de "Nomes para classificar" como hoje.

Permissões: vendedor × evento são valores por vendedor → só Master e Financeiro (como `/api/pagamentos`).

## Onde mexer
- `db/005_relatorio_por_evento.sql`
- `server/api.mjs`: `/api/importar` aceita `dados.evento`; nova `GET /api/pagamentos-eventos?data&op`; `/api/importacoes` devolve `evento`.
- `src/lib/types.ts`, `src/lib/api.ts`, `src/lib/api.demo.ts`: `pagamentosEventos(data, op)`, `Importacao.evento`.
- `src/lib/fechamento.ts`: carrega os pagamentos por evento; o relatório do dia é o que tem `evento` nulo.
- `src/pages/Fechamento.tsx`, `src/pages/Financeiro.tsx`, `src/pages/Historico.tsx`.
- `coletor/coletor.mjs`, `coletor/teste/rodar.mjs`, `coletor/README.md`.
- `package.json` (0.3.0) e `coletor/package.json` (1.1.0).

## Decisões
- Guardar o relatório por evento na mesma tabela com uma coluna `evento`, em vez de tabelas novas: reaproveita importação, PDF guardado, Histórico, exclusão e classificação de nomes.
- O geral continua sendo a fonte do fechamento; os por evento só detalham. Alternativa descartada: montar o dia só com os por evento (se um faltasse, o total do dia ficaria errado sem aviso).
- Gerar por evento mesmo quando o dia só teve um evento: simples e deixa a tabela sempre completa (custo: um relatório a mais por dia).

## Riscos e como voltar atrás
- Se a migração ou as views tiverem erro, os dashboards somariam errado: teste local com Postgres antes de publicar.
- Voltar atrás: publicar a versão anterior; a coluna nova não atrapalha o código antigo, mas o antigo somaria os por evento nas views → nesse caso excluir no Histórico os relatórios por evento (ou recriar as views antigas).
- Coletor demora mais (um relatório a mais por evento com venda).

## Testes de aceite
- Parser lê o PDF por evento igual ao geral (mesmo formato).
- Banco local: importar geral + 2 por evento do mesmo dia → `v_pagamentos` soma igual ao geral; `v_pagamentos_evento` separa por evento; importar o mesmo evento de novo é recusado; PDF de outro evento marcado com evento errado é recusado; dia fechado aceita por evento e recusa geral.
- Coletor contra o admin falso: gera geral + um por evento com venda; segunda rodada não gera nada.
- Build do app e preview demo com o cartão "Por evento".

Rodado em 27/12/2026 (Postgres 16 local, PDFs com texto montados com os valores reais de 26/12): migração 005 aplicada em cima de um banco com relatório geral já importado; `v_pagamentos` continuou em R$ 35.500,00; `v_pagamentos_evento` separou Eric Silva em R$ 1.760,00 (Pré-Réveillon) e R$ 2.490,00 (paGGodin); segunda rodada não duplicou; dia fechado aceitou por evento e recusou excluir o geral; PDF com evento errado recusado; evento fora do `eventos.json` vira erro sem parar os outros. `tsc` e build ok.
Não rodado: `coletor/teste/rodar.mjs` contra o admin falso (sem Chrome neste ambiente) e a geração no admin real.

## Revisão dos peixinhos
1 peixinho Geral (27/12/2026):
- BLOQUEIA — de onde vem o nome do evento no admin → corrigida: o coletor percorre os cartões de `eventos.json` da operação e só gera para os que aparecem com venda no geral (nome igual, sem acento/maiúsculas). Evento com venda no geral que nenhum cartão cobre vira erro claro daquele dia. `dados.evento` = nome do evento no geral; o servidor recusa PDF com venda de outro evento.
- Nome do arquivo com "/" e acento → corrigida: slug `[a-z0-9-]`.
- Dia único com `null` → corrigida: `evento is not distinct from`; `checar_dia_aberto` ignora relatório por evento (importar e excluir).
- "Nomes para classificar" em dobro → corrigida: `/api/pendentes` só conta relatórios gerais.
- PDF por evento importado à mão vira geral → corrigida: Importar recusa arquivo com `--` no nome (padrão do coletor).
- Fluxo do coletor → corrigida: o passo por evento roda mesmo com o geral já na pasta (lê do disco), só se o geral foi enviado ou já estava no app (ou `--sem-envio`); `enviar` acha os por evento pelo nome; `--forcar` vale para todos; mensagem de duplicado continua começando por "Já existe um relatório".
- View nova traz o `display_name` → corrigida.
- Rota nova carregada à parte no Fechamento → corrigida.
- Validar `dados.evento` no servidor → corrigida.
- Gerar só com 2+ eventos → recusada: o app teria de usar o geral como por evento, mais regra para pouco ganho.
