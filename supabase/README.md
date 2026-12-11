# Point Analytics — Supabase

Skills EFCsys aplicadas: `efcsys-standard` + `supabase` + `security`.
Testado localmente em PostgreSQL 16: importação, classificação de nomes, conferência, fechamento, RLS por papel e bloqueio de PDF duplicado.

## Como subir (projeto novo)
1. Criar o projeto no Supabase (região São Paulo).
2. **SQL Editor** → colar e rodar `migrations/20261211000000_point_analytics.sql` inteiro (uma vez).
3. **Authentication → Sign In / Providers → Email**: desligar **"Allow new users to sign up"** (só o Admin Master cria usuário) e desligar **"Confirm email"**.
4. **Authentication → Users → Add user**: e-mail `epilif.cire@gmail.com`, senha sua, marcar **Auto Confirm User**.
5. **SQL Editor** → rodar `admin_master_eric.sql`. Deve mostrar 1 linha com `papel = master`.
6. **Settings → API**: copiar a **Project URL** e a **publishable key** para o `.env` / painel da Shard Cloud.

## Papéis (tabela `usuarios.papel`)
| Papel | Pode |
|---|---|
| `master` (Admin Master) | tudo; usuários; reabrir dia fechado; excluir importação |
| `financeiro` (Admin Financeiro) | importar PDF, conferir vendedor a vendedor, fechar dia, ver valores por vendedor, baixar PDF |
| `rh` (Admin RH) | cadastrar vendedores, apelidos e classificar nomes novos; vê vendas, não vê financeiro |
| `leitura` (Consulta) | dashboards de vendas e histórico |

Os papéis RH e Financeiro foram definidos aqui como proposta (a documentação deixava em aberto). Para mudar, ajustar as policies da seção 10 e `src/lib/session.tsx`.

## Tabelas
`report_imports` (um PDF; sha256 único impede importar duas vezes; `operacao` = PRECAJU ou SHOWS), `events`, `event_sales` (uma linha por lote do PDF), `seller_groups` (5 grupos), `sellers`, `seller_aliases`, `seller_payments` (vendedor × forma, com nome e forma originais), `daily_closings` (um por dia e operação), `seller_checks` (quem conferiu cada vendedor).

Views `v_vendas` e `v_pagamentos` só incluem relatórios **de um dia** (período início = fim). Relatório acumulado (ex.: um ano) fica guardado no histórico, mas não vira venda de um dia.

## Regras garantidas no banco
- Nome de vendedor é reconhecido por nome ou apelido normalizado (sem acento, maiúsculo). Nome novo fica pendente; nunca é classificado sozinho.
- Classificar um nome (`classificar_nome`) cria o apelido e corrige os lançamentos já importados.
- Forma de pagamento: crédito à vista e parcelado → `CREDITO`; "Forma pagamento não informada" → `NAO_INFORMADA`; desconhecida → `FORMA_NAO_MAPEADA` (valor mantido, nunca descartado).
- Fechamento (`fechar_dia`) recalcula os totais no banco; dia fechado não aceita conferência; só o Master reabre.
- Importação (`importar_relatorio`) é tudo ou nada, numa transação.

## RPCs usadas pelo app
`importar_relatorio`, `nomes_pendentes`, `classificar_nome`, `marcar_conferido`, `fechar_dia`, `reabrir_dia`, `admin_criar_usuario`, `admin_editar_usuario`, `admin_trocar_senha`.

## Storage
Bucket privado `relatorios` (só PDF, até 20 MB). Caminho: `OPERACAO/AAAA/MM/relatorio-INICIO_FIM-hash.pdf`. Master e Financeiro leem e enviam; só Master apaga.
