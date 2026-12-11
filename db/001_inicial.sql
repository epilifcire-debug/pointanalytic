-- =====================================================================
-- Point Analytics — esquema no Postgres da Shard Cloud (banco "efcsys").
-- Tudo fica no schema point_analytics para não misturar com outros apps.
-- Aplicado sozinho pelo servidor na primeira execução (tabela point_analytics.migracoes).
-- Autorização por papel é feita no servidor (server/), que é o único cliente do banco.
-- =====================================================================

-- ---------- helpers ----------
-- Normaliza nomes para comparar (sem acento, maiúsculo, espaços únicos); o original fica em *_raw
create or replace function point_analytics.norm(t text)
returns text language sql immutable as $$
  select nullif(upper(regexp_replace(trim(translate(coalesce(t, ''),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')), '\s+', ' ', 'g')), '');
$$;

-- Forma de pagamento: à vista e parcelado viram CREDITO; desconhecida não é descartada
create or replace function point_analytics.norm_forma(t text)
returns text language sql immutable as $$
  select case
    when n like '%NAO INFORMADA%' then 'NAO_INFORMADA'
    when n like '%DEBITO%'   then 'DEBITO'
    when n like '%CREDITO%'  then 'CREDITO'
    when n like '%DINHEIRO%' then 'DINHEIRO'
    when n like '%PIX%'      then 'PIX'
    when n like '%BOLETO%'   then 'BOLETO'
    else 'FORMA_NAO_MAPEADA' end
  from (select point_analytics.norm(t) as n) x;
$$;

-- ---------- usuários e sessões ----------
-- papéis: master (tudo) | financeiro | rh | leitura
create table point_analytics.usuarios (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (length(trim(nome)) >= 2),
  login      text not null unique check (login = lower(login) and length(login) >= 2), -- usuário ou e-mail
  email      text,
  senha_hash text not null,                          -- scrypt:<sal>:<hash>
  papel      text not null default 'leitura' check (papel in ('master', 'financeiro', 'rh', 'leitura')),
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index usuarios_email_key on point_analytics.usuarios (lower(email)) where email is not null;

create table point_analytics.sessoes (
  token_hash text primary key,                       -- sha256 do token do cookie (o token em si não fica no banco)
  usuario_id uuid not null references point_analytics.usuarios(id) on delete cascade,
  expira_em  timestamptz not null,
  criado_em  timestamptz not null default now()
);
create index sessoes_usuario_idx on point_analytics.sessoes (usuario_id);

create table point_analytics.login_tentativas (
  chave         text primary key,
  tentativas    integer not null default 0,
  bloqueado_ate timestamptz
);

-- ---------- relatórios importados ----------
create table point_analytics.report_imports (
  id                    uuid primary key default gen_random_uuid(),
  file_name             text not null,
  file_sha256           text not null unique,        -- impede importar o mesmo PDF duas vezes
  file_size             integer,
  operacao              text not null check (operacao in ('PRECAJU', 'SHOWS')),
  period_start          date not null,
  period_end            date not null,
  report_generated_at   timestamptz,
  imported_at           timestamptz not null default now(),
  status                text not null default 'processado' check (status in ('aguardando', 'processando', 'processado', 'erro')),
  total_quantity        integer,
  total_amount          numeric(14,2),               -- Total Geral do consolidado por forma de pagamento
  event_total           numeric(14,2),               -- Total Geral da seção de eventos
  financial_total       numeric(14,2),               -- Total Geral da seção vendas por usuário
  consolidado           jsonb,
  parse_warnings        jsonb,
  validation_status     text not null default 'pendente' check (validation_status in ('pendente', 'ok', 'divergente')),
  validation_difference numeric(14,2),
  raw_text              text,
  created_by            uuid references point_analytics.usuarios(id) on delete set null,
  check (period_end >= period_start)
);
create index report_imports_period_idx on point_analytics.report_imports (period_start desc);

-- PDF original guardado no próprio banco (separado para listar importações sem carregar os bytes)
create table point_analytics.report_files (
  report_import_id uuid primary key references point_analytics.report_imports(id) on delete cascade,
  pdf              bytea not null
);

-- ---------- eventos e vendas ----------
create table point_analytics.events (
  id              uuid primary key default gen_random_uuid(),
  normalized_name text not null unique,
  display_name    text not null,
  event_date      date,
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table point_analytics.event_sales (
  id               bigint generated always as identity primary key,
  report_import_id uuid not null references point_analytics.report_imports(id) on delete cascade,
  event_id         uuid not null references point_analytics.events(id) on delete restrict,
  sale_date        date not null,
  sector_tag       text,
  category         text,
  lot_name         text,
  ticket_type      text,          -- dinâmico: sem enum
  unit_value       numeric(12,2),
  quantity         integer not null,
  total_value      numeric(14,2) not null,
  raw_name         text not null,
  created_at       timestamptz not null default now()
);
create index event_sales_date_idx   on point_analytics.event_sales (sale_date);
create index event_sales_import_idx on point_analytics.event_sales (report_import_id);
create index event_sales_event_idx  on point_analytics.event_sales (event_id);

-- ---------- vendedores / canais ----------
create table point_analytics.seller_groups (
  code  text primary key,
  name  text not null,
  ordem smallint not null
);

create table point_analytics.sellers (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (length(trim(name)) >= 2),
  normalized_name text not null unique,
  group_code      text not null references point_analytics.seller_groups(code),
  fixo            boolean not null default false,   -- VENDAS WEB: canal do sistema
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index sellers_group_idx on point_analytics.sellers (group_code);

create table point_analytics.seller_aliases (
  id               uuid primary key default gen_random_uuid(),
  seller_id        uuid not null references point_analytics.sellers(id) on delete cascade,
  alias            text not null,
  normalized_alias text not null unique
);
create index seller_aliases_seller_idx on point_analytics.seller_aliases (seller_id);

create or replace function point_analytics.seller_norm() returns trigger language plpgsql as $$
begin
  new.normalized_name := point_analytics.norm(new.name);
  new.updated_at := now();
  return new;
end; $$;
create trigger sellers_norm before insert or update on point_analytics.sellers
  for each row execute function point_analytics.seller_norm();

create or replace function point_analytics.alias_norm() returns trigger language plpgsql as $$
begin
  new.normalized_alias := point_analytics.norm(new.alias);
  return new;
end; $$;
create trigger seller_aliases_norm before insert or update on point_analytics.seller_aliases
  for each row execute function point_analytics.alias_norm();

-- ---------- financeiro por vendedor e forma ----------
create table point_analytics.seller_payments (
  id               bigint generated always as identity primary key,
  report_import_id uuid not null references point_analytics.report_imports(id) on delete cascade,
  seller_id        uuid references point_analytics.sellers(id) on delete set null, -- null = nome ainda não classificado
  seller_name_raw  text not null,
  seller_name_norm text,
  payment_type_raw text not null,
  payment_type     text,
  installments     smallint,
  amount           numeric(14,2) not null,
  created_at       timestamptz not null default now()
);
create index seller_payments_import_idx on point_analytics.seller_payments (report_import_id);
create index seller_payments_seller_idx on point_analytics.seller_payments (seller_id);
create index seller_payments_norm_idx   on point_analytics.seller_payments (seller_name_norm) where seller_id is null;

-- Reconhece o vendedor pelo nome ou apelido já classificados; nome novo fica pendente (nunca adivinha)
create or replace function point_analytics.payment_norm() returns trigger language plpgsql as $$
begin
  new.seller_name_norm := point_analytics.norm(new.seller_name_raw);
  new.payment_type := point_analytics.norm_forma(new.payment_type_raw);
  if new.seller_id is null then
    select s.id into new.seller_id from point_analytics.sellers s where s.normalized_name = new.seller_name_norm;
    if new.seller_id is null then
      select a.seller_id into new.seller_id from point_analytics.seller_aliases a where a.normalized_alias = new.seller_name_norm;
    end if;
  end if;
  return new;
end; $$;
create trigger seller_payments_norm before insert or update of seller_name_raw, payment_type_raw on point_analytics.seller_payments
  for each row execute function point_analytics.payment_norm();

-- ---------- fechamento e conferência ----------
create table point_analytics.daily_closings (
  id              uuid primary key default gen_random_uuid(),
  date            date not null,
  operacao        text not null check (operacao in ('PRECAJU', 'SHOWS')),
  total_credit    numeric(14,2),
  total_debit     numeric(14,2),
  total_cash      numeric(14,2),
  total_pix       numeric(14,2),
  total_boleto    numeric(14,2),
  total_outros    numeric(14,2),
  total_amount    numeric(14,2),
  event_total     numeric(14,2),
  financial_total numeric(14,2),
  difference      numeric(14,2),
  status          text not null default 'aberto' check (status in ('aberto', 'fechado')),
  closed_by       uuid references point_analytics.usuarios(id) on delete set null,
  closed_at       timestamptz,
  unique (date, operacao)
);

create table point_analytics.seller_checks (
  id              uuid primary key default gen_random_uuid(),
  closing_id      uuid not null references point_analytics.daily_closings(id) on delete cascade,
  seller_id       uuid not null references point_analytics.sellers(id) on delete cascade,
  checked         boolean not null default true,
  checked_by      uuid references point_analytics.usuarios(id) on delete set null,
  checked_by_nome text,
  checked_at      timestamptz not null default now(),
  unique (closing_id, seller_id)
);
create index seller_checks_seller_idx on point_analytics.seller_checks (seller_id);

-- ---------- views: só relatórios de UM dia entram nas análises diárias ----------
create view point_analytics.v_vendas as
  select es.sale_date as data, ri.operacao, es.event_id, e.display_name as evento,
         es.sector_tag as setor, es.category as categoria, es.lot_name as lote,
         es.ticket_type as tipo, es.unit_value as valor_unitario,
         es.quantity as quantidade, es.total_value as total
  from point_analytics.event_sales es
  join point_analytics.events e on e.id = es.event_id
  join point_analytics.report_imports ri on ri.id = es.report_import_id
   and ri.status = 'processado' and ri.period_start = ri.period_end;

create view point_analytics.v_pagamentos as
  select ri.period_start as data, ri.operacao, sp.seller_id,
         coalesce(s.name, sp.seller_name_raw) as vendedor, sp.seller_name_raw,
         s.group_code, sp.payment_type as forma, sp.payment_type_raw as forma_raw,
         sp.installments as parcelas, sp.amount as valor
  from point_analytics.seller_payments sp
  join point_analytics.report_imports ri on ri.id = sp.report_import_id
   and ri.status = 'processado' and ri.period_start = ri.period_end
  left join point_analytics.sellers s on s.id = sp.seller_id;

-- ---------- operações (chamadas pelo servidor, que já conferiu o papel) ----------

-- Importação numa transação só: relatório, PDF, eventos, vendas e pagamentos
create or replace function point_analytics.importar_relatorio(p jsonb, p_pdf bytea, p_user uuid)
returns uuid language plpgsql as $$
declare
  v_id  uuid;
  v_ini date := (p->>'period_start')::date;
  v_dif numeric := (p->>'financial_total')::numeric - (p->>'event_total')::numeric;
begin
  if exists (select 1 from point_analytics.report_imports where file_sha256 = p->>'file_sha256') then
    raise exception 'Este PDF já foi importado.' using errcode = 'P0001';
  end if;
  if v_ini is null or (p->>'period_end') is null then
    raise exception 'Não encontrei o período do relatório.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(coalesce(p->'vendas', '[]')) = 0 and jsonb_array_length(coalesce(p->'pagamentos', '[]')) = 0 then
    raise exception 'O relatório não tem vendas nem pagamentos.' using errcode = 'P0001';
  end if;

  insert into point_analytics.report_imports (file_name, file_sha256, file_size, operacao,
    period_start, period_end, report_generated_at, status, total_quantity, total_amount,
    event_total, financial_total, consolidado, parse_warnings,
    validation_status, validation_difference, raw_text, created_by)
  values (p->>'file_name', p->>'file_sha256', (p->>'file_size')::int, p->>'operacao',
    v_ini, (p->>'period_end')::date, (p->>'report_generated_at')::timestamptz, 'processado',
    (p->>'total_quantity')::int, (p->>'total_amount')::numeric,
    (p->>'event_total')::numeric, (p->>'financial_total')::numeric, p->'consolidado', p->'avisos',
    case when abs(coalesce(v_dif, 0)) < 0.005 and jsonb_array_length(coalesce(p->'avisos', '[]')) = 0
         then 'ok' else 'divergente' end,
    v_dif, p->>'raw_text', p_user)
  returning id into v_id;

  insert into point_analytics.report_files (report_import_id, pdf) values (v_id, p_pdf);

  insert into point_analytics.events (normalized_name, display_name)
  select distinct on (point_analytics.norm(v->>'evento')) point_analytics.norm(v->>'evento'), trim(v->>'evento')
  from jsonb_array_elements(p->'vendas') v
  on conflict (normalized_name) do nothing;

  insert into point_analytics.event_sales (report_import_id, event_id, sale_date, sector_tag, category, lot_name,
    ticket_type, unit_value, quantity, total_value, raw_name)
  select v_id, e.id, v_ini, v->>'setor', v->>'categoria', v->>'lote', v->>'tipo',
         (v->>'valor_unitario')::numeric, (v->>'quantidade')::int, (v->>'total')::numeric, v->>'evento'
  from jsonb_array_elements(p->'vendas') v
  join point_analytics.events e on e.normalized_name = point_analytics.norm(v->>'evento');

  insert into point_analytics.seller_payments (report_import_id, seller_name_raw, payment_type_raw, amount)
  select v_id, x->>'vendedor', x->>'forma', (x->>'valor')::numeric
  from jsonb_array_elements(p->'pagamentos') x;

  return v_id;
end; $$;

-- Classificação manual: grava o apelido e corrige o que já foi importado (e os próximos relatórios reconhecem)
create or replace function point_analytics.classificar_nome(p_nome text, p_seller_id uuid)
returns void language plpgsql as $$
declare v_norm text := point_analytics.norm(p_nome);
begin
  if v_norm is null then raise exception 'Nome vazio.' using errcode = 'P0001'; end if;
  if not exists (select 1 from point_analytics.sellers where id = p_seller_id) then
    raise exception 'Vendedor não encontrado.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from point_analytics.sellers where id = p_seller_id and normalized_name = v_norm) then
    insert into point_analytics.seller_aliases (seller_id, alias) values (p_seller_id, trim(p_nome))
    on conflict (normalized_alias) do update set seller_id = excluded.seller_id;
  end if;
  update point_analytics.seller_payments set seller_id = p_seller_id
  where seller_name_norm = v_norm and seller_id is null;
end; $$;

create or replace function point_analytics.marcar_conferido(p_data date, p_operacao text, p_seller_id uuid, p_checked boolean, p_user uuid)
returns void language plpgsql as $$
declare v_closing uuid;
begin
  insert into point_analytics.daily_closings (date, operacao) values (p_data, p_operacao)
  on conflict (date, operacao) do update set date = excluded.date
  returning id into v_closing;
  if (select status from point_analytics.daily_closings where id = v_closing) = 'fechado' then
    raise exception 'Este dia já foi fechado.' using errcode = 'P0001';
  end if;
  insert into point_analytics.seller_checks (closing_id, seller_id, checked, checked_by, checked_by_nome, checked_at)
  values (v_closing, p_seller_id, p_checked, p_user, (select nome from point_analytics.usuarios where id = p_user), now())
  on conflict (closing_id, seller_id) do update
    set checked = excluded.checked, checked_by = excluded.checked_by,
        checked_by_nome = excluded.checked_by_nome, checked_at = excluded.checked_at;
end; $$;

-- Fecha o dia com totais calculados no banco (não confia em números vindos do navegador)
create or replace function point_analytics.fechar_dia(p_data date, p_operacao text, p_user uuid)
returns void language plpgsql as $$
begin
  if not exists (select 1 from point_analytics.v_pagamentos where data = p_data and operacao = p_operacao) then
    raise exception 'Não há dados financeiros importados para este dia.' using errcode = 'P0001';
  end if;
  insert into point_analytics.daily_closings (date, operacao, total_credit, total_debit, total_cash, total_pix, total_boleto,
    total_outros, total_amount, event_total, financial_total, difference, status, closed_by, closed_at)
  select p_data, p_operacao, f.cre, f.deb, f.din, f.pix, f.bol, f.out, f.tot, v.tot, f.tot, f.tot - v.tot, 'fechado', p_user, now()
  from (select coalesce(sum(valor) filter (where forma = 'CREDITO'), 0) cre,
               coalesce(sum(valor) filter (where forma = 'DEBITO'), 0) deb,
               coalesce(sum(valor) filter (where forma = 'DINHEIRO'), 0) din,
               coalesce(sum(valor) filter (where forma = 'PIX'), 0) pix,
               coalesce(sum(valor) filter (where forma = 'BOLETO'), 0) bol,
               coalesce(sum(valor) filter (where forma in ('NAO_INFORMADA', 'FORMA_NAO_MAPEADA')), 0) out,
               coalesce(sum(valor), 0) tot
        from point_analytics.v_pagamentos where data = p_data and operacao = p_operacao) f,
       (select coalesce(sum(total), 0) tot from point_analytics.v_vendas where data = p_data and operacao = p_operacao) v
  on conflict (date, operacao) do update set
    total_credit = excluded.total_credit, total_debit = excluded.total_debit, total_cash = excluded.total_cash,
    total_pix = excluded.total_pix, total_boleto = excluded.total_boleto, total_outros = excluded.total_outros,
    total_amount = excluded.total_amount, event_total = excluded.event_total,
    financial_total = excluded.financial_total, difference = excluded.difference,
    status = 'fechado', closed_by = excluded.closed_by, closed_at = excluded.closed_at;
end; $$;

-- ---------- cadastro inicial (definido na documentação — dados reais, não fictícios) ----------
insert into point_analytics.seller_groups (code, name, ordem) values
  ('VENDEDORES_LOJA', 'Vendedores Loja', 1),
  ('COMISSARIOS',     'Comissários',     2),
  ('BILHETERIA',      'Bilheteria',      3),
  ('VENDAS_WEB',      'Vendas Web',      4),
  ('PDV_EXTERNOS',    'PDVs Externos',   5);

insert into point_analytics.sellers (name, group_code, fixo) values
  ('Eric Silva',      'VENDEDORES_LOJA', false),
  ('Rafael Santos',   'VENDEDORES_LOJA', false),
  ('Leilane',         'VENDEDORES_LOJA', false),
  ('Shirley Santana', 'VENDEDORES_LOJA', false),
  ('Carlos Maynard',  'COMISSARIOS', false),
  ('Daniel Araujo',   'COMISSARIOS', false),
  ('Diego Leite',     'COMISSARIOS', false),
  ('Edson Macedo',    'COMISSARIOS', false),
  ('Iasmim Andrade',  'COMISSARIOS', false),
  ('Juliana Koch',    'COMISSARIOS', false),
  ('BILHETERIAGLAUCIA', 'BILHETERIA', false),
  ('VENDAS WEB',      'VENDAS_WEB', true);

insert into point_analytics.seller_aliases (seller_id, alias)
select id, 'LEILANE - PRECAJU' from point_analytics.sellers where normalized_name = 'LEILANE';
