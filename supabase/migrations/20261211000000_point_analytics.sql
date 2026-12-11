-- =====================================================================
-- Point Analytics — esquema inicial (Supabase)
-- Padrão EFCsys: RLS em todas as tabelas, autorização no banco,
-- sem service_role no cliente, sem dados fictícios, sem senhas no SQL.
-- Modelagem: seção 5 da documentação técnica (report_imports, events,
-- event_sales, sellers, seller_aliases, seller_groups, seller_payments,
-- daily_closings, seller_checks) + usuários/papéis.
-- Rodar UMA vez no SQL Editor do projeto novo.
-- =====================================================================

create schema if not exists private;
grant usage on schema private to authenticated;
create extension if not exists unaccent with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Papéis de acesso (não confundir com grupos de vendedores)
--    master     = tudo (Admin Master)
--    financeiro = importar, conferir, fechar, ver dados financeiros
--    rh         = cadastro/classificação de vendedores
--    leitura    = dashboards de vendas e histórico
-- ---------------------------------------------------------------------
create type public.app_role as enum ('master', 'financeiro', 'rh', 'leitura');

create table public.usuarios (
  id         uuid primary key references auth.users(id) on delete cascade,
  nome       text not null,
  email      text not null,
  papel      public.app_role not null default 'leitura',
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------
create or replace function private.papel()
returns public.app_role language sql stable security definer set search_path = '' as $$
  select papel from public.usuarios where id = (select auth.uid()) and ativo;
$$;

create or replace function private.tem_papel(variadic p public.app_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select private.papel()) = any(p), false);
$$;

-- Normaliza nomes para comparação, sem perder o original (que fica em *_raw)
create or replace function private.norm(t text)
returns text language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(trim(extensions.unaccent(coalesce(t, ''))), '\s+', ' ', 'g')), '');
$$;

-- Forma de pagamento: crédito à vista + parcelado viram CREDITO; desconhecida não é descartada
create or replace function private.norm_forma(t text)
returns text language sql immutable set search_path = '' as $$
  select case
    when n like '%NAO INFORMADA%' then 'NAO_INFORMADA'
    when n like '%DEBITO%'   then 'DEBITO'
    when n like '%CREDITO%'  then 'CREDITO'
    when n like '%DINHEIRO%' then 'DINHEIRO'
    when n like '%PIX%'      then 'PIX'
    when n like '%BOLETO%'   then 'BOLETO'
    else 'FORMA_NAO_MAPEADA' end
  from (select private.norm(t) as n) x;
$$;

grant execute on function private.papel(), private.tem_papel(public.app_role[]),
  private.norm(text), private.norm_forma(text) to authenticated;

-- Perfil criado junto com o usuário de autenticação (papel padrão: leitura)
create or replace function private.novo_usuario()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.usuarios (id, nome, email)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'nome', ''), split_part(new.email, '@', 1)), new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.novo_usuario();

-- ---------------------------------------------------------------------
-- 3. Relatórios importados
-- ---------------------------------------------------------------------
create table public.report_imports (
  id                    uuid primary key default gen_random_uuid(),
  file_name             text not null,
  file_path             text not null unique,          -- caminho no bucket "relatorios"
  file_sha256           text not null unique,          -- impede importar o mesmo PDF duas vezes
  file_size             integer,
  operacao              text not null check (operacao in ('PRECAJU', 'SHOWS')), -- Precaju fecha separado dos shows
  period_start          date not null,
  period_end            date not null,
  report_generated_at   timestamptz,
  imported_at           timestamptz not null default now(),
  status                text not null default 'processado'
                        check (status in ('aguardando', 'processando', 'processado', 'erro')),
  status_message        text,
  total_quantity        integer,
  total_amount          numeric(14,2),                 -- "Total Geral" do consolidado por forma de pagamento
  event_total           numeric(14,2),                 -- "Total Geral" da seção de eventos
  financial_total       numeric(14,2),                 -- "Total Geral" da seção vendas por usuário
  consolidado           jsonb,                         -- linhas do consolidado (forma, parcelas, valor)
  parse_warnings        jsonb,                         -- subtotais que não bateram na leitura
  validation_status     text not null default 'pendente'
                        check (validation_status in ('pendente', 'ok', 'divergente')),
  validation_difference numeric(14,2),
  raw_text              text,
  created_by            uuid references auth.users(id) on delete set null default auth.uid(),
  check (period_end >= period_start)
);
create index report_imports_period_idx on public.report_imports (period_start desc);

-- ---------------------------------------------------------------------
-- 4. Eventos e vendas detalhadas (uma linha por linha do relatório)
-- ---------------------------------------------------------------------
create table public.events (
  id              uuid primary key default gen_random_uuid(),
  normalized_name text not null unique,
  display_name    text not null,
  event_date      date,
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table public.event_sales (
  id               bigint generated always as identity primary key,
  report_import_id uuid not null references public.report_imports(id) on delete cascade,
  event_id         uuid not null references public.events(id) on delete restrict,
  sale_date        date not null,
  sector_tag       text,
  category         text,
  lot_name         text,
  ticket_type      text,          -- dinâmico: sem enum
  unit_value       numeric(12,2),
  quantity         integer not null,
  total_value      numeric(14,2) not null,
  raw_name         text not null, -- nome do evento exatamente como veio no PDF
  created_at       timestamptz not null default now()
);
create index event_sales_date_idx   on public.event_sales (sale_date);
create index event_sales_import_idx on public.event_sales (report_import_id);
create index event_sales_event_idx  on public.event_sales (event_id);

-- ---------------------------------------------------------------------
-- 5. Vendedores / canais
-- ---------------------------------------------------------------------
create table public.seller_groups (
  code  text primary key,
  name  text not null,
  ordem smallint not null
);

create table public.sellers (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (length(trim(name)) >= 2),
  normalized_name text not null unique,
  group_code      text not null references public.seller_groups(code),
  fixo            boolean not null default false,   -- VENDAS WEB: canal do sistema
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index sellers_group_idx on public.sellers (group_code);

create table public.seller_aliases (
  id               uuid primary key default gen_random_uuid(),
  seller_id        uuid not null references public.sellers(id) on delete cascade,
  alias            text not null,
  normalized_alias text not null unique
);
create index seller_aliases_seller_idx on public.seller_aliases (seller_id);

create or replace function private.seller_norm()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.normalized_name := private.norm(new.name);
  new.updated_at := now();
  return new;
end;
$$;
create trigger sellers_norm before insert or update on public.sellers
  for each row execute function private.seller_norm();

create or replace function private.alias_norm()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.normalized_alias := private.norm(new.alias);
  return new;
end;
$$;
create trigger seller_aliases_norm before insert or update on public.seller_aliases
  for each row execute function private.alias_norm();

-- ---------------------------------------------------------------------
-- 6. Financeiro por vendedor/canal e forma de pagamento
-- ---------------------------------------------------------------------
create table public.seller_payments (
  id               bigint generated always as identity primary key,
  report_import_id uuid not null references public.report_imports(id) on delete cascade,
  seller_id        uuid references public.sellers(id) on delete set null, -- null = nome ainda não classificado
  seller_name_raw  text not null,
  seller_name_norm text,
  payment_type_raw text not null,
  payment_type     text,          -- preenchido pelo trigger
  installments     smallint,
  amount           numeric(14,2) not null,
  created_at       timestamptz not null default now()
);
create index seller_payments_import_idx on public.seller_payments (report_import_id);
create index seller_payments_seller_idx on public.seller_payments (seller_id);
create index seller_payments_norm_idx   on public.seller_payments (seller_name_norm) where seller_id is null;

-- Reconhece o vendedor pelo nome ou alias já classificados; nome novo fica pendente (nunca adivinha)
create or replace function private.payment_norm()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.seller_name_norm := private.norm(new.seller_name_raw);
  new.payment_type := private.norm_forma(new.payment_type_raw);
  if new.seller_id is null then
    select s.id into new.seller_id from public.sellers s where s.normalized_name = new.seller_name_norm;
    if new.seller_id is null then
      select a.seller_id into new.seller_id from public.seller_aliases a where a.normalized_alias = new.seller_name_norm;
    end if;
  end if;
  return new;
end;
$$;
create trigger seller_payments_norm before insert or update of seller_name_raw, payment_type_raw on public.seller_payments
  for each row execute function private.payment_norm();

-- ---------------------------------------------------------------------
-- 7. Fechamento diário e conferência vendedor a vendedor
-- ---------------------------------------------------------------------
create table public.daily_closings (
  id              uuid primary key default gen_random_uuid(),
  date            date not null,
  operacao        text not null check (operacao in ('PRECAJU', 'SHOWS')),
  total_credit    numeric(14,2),
  total_debit     numeric(14,2),
  total_cash      numeric(14,2),
  total_pix       numeric(14,2),
  total_boleto    numeric(14,2),
  total_outros    numeric(14,2),   -- não informada / não mapeada
  total_amount    numeric(14,2),
  event_total     numeric(14,2),
  financial_total numeric(14,2),
  difference      numeric(14,2),
  status          text not null default 'aberto' check (status in ('aberto', 'fechado')),
  closed_by       uuid references auth.users(id) on delete set null,
  closed_at       timestamptz,
  unique (date, operacao)
);

create table public.seller_checks (
  id         uuid primary key default gen_random_uuid(),
  closing_id uuid not null references public.daily_closings(id) on delete cascade,
  seller_id  uuid not null references public.sellers(id) on delete cascade,
  checked    boolean not null default true,
  checked_by uuid references auth.users(id) on delete set null,
  checked_by_nome text,            -- nome de quem conferiu, para o registro do fechamento
  checked_at timestamptz not null default now(),
  unique (closing_id, seller_id)
);
create index seller_checks_seller_idx on public.seller_checks (seller_id);

-- ---------------------------------------------------------------------
-- 8. Views (respeitam RLS de quem consulta)
-- ---------------------------------------------------------------------
create view public.v_vendas with (security_invoker = true) as
  select es.sale_date as data, ri.operacao, es.event_id, e.display_name as evento,
         es.sector_tag as setor, es.category as categoria, es.lot_name as lote,
         es.ticket_type as tipo, es.unit_value as valor_unitario,
         es.quantity as quantidade, es.total_value as total
  from public.event_sales es
  join public.events e on e.id = es.event_id
  join public.report_imports ri on ri.id = es.report_import_id
   and ri.status = 'processado' and ri.period_start = ri.period_end;

create view public.v_pagamentos with (security_invoker = true) as
  select ri.period_start as data, ri.operacao, sp.seller_id,
         coalesce(s.name, sp.seller_name_raw) as vendedor, sp.seller_name_raw,
         s.group_code, sp.payment_type as forma, sp.payment_type_raw as forma_raw,
         sp.installments as parcelas, sp.amount as valor
  from public.seller_payments sp
  join public.report_imports ri on ri.id = sp.report_import_id
   and ri.status = 'processado' and ri.period_start = ri.period_end
  left join public.sellers s on s.id = sp.seller_id;

-- ---------------------------------------------------------------------
-- 9. RPCs
-- ---------------------------------------------------------------------

-- Nomes encontrados nos PDFs que ainda não são vendedor nem alias
create or replace function public.nomes_pendentes()
returns table (nome text, ocorrencias bigint, valor numeric, ultima_data date)
language sql stable security definer set search_path = '' as $$
  select min(sp.seller_name_raw), count(*), sum(sp.amount), max(ri.period_start)
  from public.seller_payments sp
  join public.report_imports ri on ri.id = sp.report_import_id
  where sp.seller_id is null and private.tem_papel('master', 'rh', 'financeiro')
  group by sp.seller_name_norm
  order by max(ri.period_start) desc;
$$;

-- Classificação manual: grava o alias e reaproveita nos relatórios já importados e nos próximos
create or replace function public.classificar_nome(p_nome text, p_seller_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_norm text := private.norm(p_nome);
begin
  if not private.tem_papel('master', 'rh') then
    raise exception 'Acesso restrito ao Admin Master e ao RH.' using errcode = '42501';
  end if;
  if v_norm is null then raise exception 'Nome vazio.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.sellers where id = p_seller_id) then
    raise exception 'Vendedor não encontrado.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.sellers where id = p_seller_id and normalized_name = v_norm) then
    insert into public.seller_aliases (seller_id, alias) values (p_seller_id, trim(p_nome))
    on conflict (normalized_alias) do update set seller_id = excluded.seller_id;
  end if;
  update public.seller_payments set seller_id = p_seller_id
  where seller_name_norm = v_norm and seller_id is null;
end;
$$;

-- Importação: grava o relatório lido no navegador numa única transação (tudo ou nada)
create or replace function public.importar_relatorio(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_ini date := (p->>'period_start')::date;
  v_dif numeric := (p->>'financial_total')::numeric - (p->>'event_total')::numeric;
begin
  if not private.tem_papel('master', 'financeiro') then
    raise exception 'Acesso restrito ao financeiro.' using errcode = '42501';
  end if;
  if exists (select 1 from public.report_imports where file_sha256 = p->>'file_sha256') then
    raise exception 'Este PDF já foi importado.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(coalesce(p->'vendas', '[]')) = 0 and jsonb_array_length(coalesce(p->'pagamentos', '[]')) = 0 then
    raise exception 'O relatório não tem vendas nem pagamentos.' using errcode = 'P0001';
  end if;

  insert into public.report_imports (file_name, file_path, file_sha256, file_size, operacao,
    period_start, period_end, report_generated_at, status, total_quantity, total_amount,
    event_total, financial_total, consolidado, parse_warnings,
    validation_status, validation_difference, raw_text)
  values (p->>'file_name', p->>'file_path', p->>'file_sha256', (p->>'file_size')::int, p->>'operacao',
    v_ini, (p->>'period_end')::date, (p->>'report_generated_at')::timestamptz, 'processado',
    (p->>'total_quantity')::int, (p->>'total_amount')::numeric,
    (p->>'event_total')::numeric, (p->>'financial_total')::numeric, p->'consolidado', p->'avisos',
    case when abs(coalesce(v_dif, 0)) < 0.005 and jsonb_array_length(coalesce(p->'avisos', '[]')) = 0
         then 'ok' else 'divergente' end,
    v_dif, p->>'raw_text')
  returning id into v_id;

  insert into public.events (normalized_name, display_name)
  select distinct on (private.norm(v->>'evento')) private.norm(v->>'evento'), trim(v->>'evento')
  from jsonb_array_elements(p->'vendas') v
  on conflict (normalized_name) do nothing;

  insert into public.event_sales (report_import_id, event_id, sale_date, sector_tag, category, lot_name,
    ticket_type, unit_value, quantity, total_value, raw_name)
  select v_id, e.id, v_ini, v->>'setor', v->>'categoria', v->>'lote', v->>'tipo',
         (v->>'valor_unitario')::numeric, (v->>'quantidade')::int, (v->>'total')::numeric, v->>'evento'
  from jsonb_array_elements(p->'vendas') v
  join public.events e on e.normalized_name = private.norm(v->>'evento');

  insert into public.seller_payments (report_import_id, seller_name_raw, payment_type_raw, amount)
  select v_id, x->>'vendedor', x->>'forma', (x->>'valor')::numeric
  from jsonb_array_elements(p->'pagamentos') x;

  return v_id;
end;
$$;

-- Conferência vendedor a vendedor (cria o fechamento do dia se ainda não existe)
create or replace function public.marcar_conferido(p_data date, p_operacao text, p_seller_id uuid, p_checked boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_closing uuid;
begin
  if not private.tem_papel('master', 'financeiro') then
    raise exception 'Acesso restrito ao financeiro.' using errcode = '42501';
  end if;
  insert into public.daily_closings (date, operacao) values (p_data, p_operacao)
  on conflict (date, operacao) do update set date = excluded.date
  returning id into v_closing;
  if (select status from public.daily_closings where id = v_closing) = 'fechado' then
    raise exception 'Este dia já foi fechado.' using errcode = 'P0001';
  end if;
  insert into public.seller_checks (closing_id, seller_id, checked, checked_by, checked_by_nome, checked_at)
  values (v_closing, p_seller_id, p_checked, (select auth.uid()),
          (select nome from public.usuarios where id = (select auth.uid())), now())
  on conflict (closing_id, seller_id) do update
    set checked = excluded.checked, checked_by = excluded.checked_by,
        checked_by_nome = excluded.checked_by_nome, checked_at = excluded.checked_at;
end;
$$;

-- Fecha o dia com totais calculados no banco (não confia em números vindos do navegador)
create or replace function public.fechar_dia(p_data date, p_operacao text)
returns public.daily_closings language plpgsql security invoker set search_path = '' as $$
declare r public.daily_closings;
begin
  if not private.tem_papel('master', 'financeiro') then
    raise exception 'Acesso restrito ao financeiro.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.v_pagamentos where data = p_data and operacao = p_operacao) then
    raise exception 'Não há dados financeiros importados para este dia.' using errcode = 'P0001';
  end if;
  insert into public.daily_closings (date, operacao, total_credit, total_debit, total_cash, total_pix, total_boleto,
    total_outros, total_amount, event_total, financial_total, difference, status, closed_by, closed_at)
  select p_data, p_operacao, f.cre, f.deb, f.din, f.pix, f.bol, f.out, f.tot, v.tot, f.tot, f.tot - v.tot,
         'fechado', (select auth.uid()), now()
  from (select coalesce(sum(valor) filter (where forma = 'CREDITO'), 0) cre,
               coalesce(sum(valor) filter (where forma = 'DEBITO'), 0) deb,
               coalesce(sum(valor) filter (where forma = 'DINHEIRO'), 0) din,
               coalesce(sum(valor) filter (where forma = 'PIX'), 0) pix,
               coalesce(sum(valor) filter (where forma = 'BOLETO'), 0) bol,
               coalesce(sum(valor) filter (where forma in ('NAO_INFORMADA', 'FORMA_NAO_MAPEADA')), 0) out,
               coalesce(sum(valor), 0) tot
        from public.v_pagamentos where data = p_data and operacao = p_operacao) f,
       (select coalesce(sum(total), 0) tot from public.v_vendas where data = p_data and operacao = p_operacao) v
  on conflict (date, operacao) do update set
    total_credit = excluded.total_credit, total_debit = excluded.total_debit, total_cash = excluded.total_cash,
    total_pix = excluded.total_pix, total_boleto = excluded.total_boleto, total_outros = excluded.total_outros,
    total_amount = excluded.total_amount, event_total = excluded.event_total,
    financial_total = excluded.financial_total, difference = excluded.difference,
    status = 'fechado', closed_by = excluded.closed_by, closed_at = excluded.closed_at
  returning * into r;
  return r;
end;
$$;

-- Só o Admin Master reabre um dia fechado
create or replace function public.reabrir_dia(p_data date, p_operacao text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not private.tem_papel('master') then
    raise exception 'Só o Admin Master reabre um dia fechado.' using errcode = '42501';
  end if;
  update public.daily_closings set status = 'aberto', closed_by = null, closed_at = null
  where date = p_data and operacao = p_operacao;
end;
$$;

-- ---------- Usuários (só Admin Master) ----------
create or replace function private.login_para_email(p_login text)
returns text language sql immutable set search_path = '' as $$
  select case when position('@' in trim(p_login)) > 0
    then lower(trim(p_login))
    else regexp_replace(lower(trim(p_login)), '\s+', '.', 'g') || '@pointanalytics.local' end;
$$;

create or replace function private.exigir_master()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.tem_papel('master') then
    raise exception 'Acesso restrito ao Admin Master.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.admin_criar_usuario(p_nome text, p_login text, p_senha text, p_papel public.app_role default 'leitura')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_email text;
begin
  perform private.exigir_master();
  if length(trim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe o nome.' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_login, ''))) < 2 then raise exception 'Informe o usuário ou e-mail.' using errcode = 'P0001'; end if;
  if length(coalesce(p_senha, '')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres.' using errcode = 'P0001'; end if;
  v_email := private.login_para_email(p_login);
  if v_email !~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]+$' then
    raise exception 'Login inválido. Use letras, números, ponto ou hífen, ou um e-mail completo.' using errcode = 'P0001';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Já existe um usuário com este login.' using errcode = 'P0001';
  end if;
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_senha, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nome', trim(p_nome)), now(), now(),
    '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());
  update public.usuarios set nome = trim(p_nome), papel = p_papel where id = v_id;
  return v_id;
end;
$$;

create or replace function public.admin_editar_usuario(p_id uuid, p_nome text, p_papel public.app_role, p_ativo boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir_master();
  if p_id = (select auth.uid()) and (p_papel <> 'master' or not p_ativo) then
    raise exception 'Você não pode tirar o próprio acesso de Admin Master.' using errcode = 'P0001';
  end if;
  update public.usuarios set nome = trim(p_nome), papel = p_papel, ativo = p_ativo where id = p_id;
  if not found then raise exception 'Usuário não encontrado.' using errcode = 'P0001'; end if;
end;
$$;

create or replace function public.admin_trocar_senha(p_id uuid, p_senha text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir_master();
  if length(coalesce(p_senha, '')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres.' using errcode = 'P0001'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_senha, extensions.gen_salt('bf')), updated_at = now()
  where id = p_id;
  if not found then raise exception 'Usuário não encontrado.' using errcode = 'P0001'; end if;
end;
$$;

revoke execute on function public.nomes_pendentes(), public.classificar_nome(text, uuid),
  public.importar_relatorio(jsonb), public.marcar_conferido(date, text, uuid, boolean),
  public.fechar_dia(date, text), public.reabrir_dia(date, text),
  public.admin_criar_usuario(text, text, text, public.app_role),
  public.admin_editar_usuario(uuid, text, public.app_role, boolean),
  public.admin_trocar_senha(uuid, text) from public, anon;
grant execute on function public.nomes_pendentes(), public.classificar_nome(text, uuid),
  public.importar_relatorio(jsonb), public.marcar_conferido(date, text, uuid, boolean),
  public.fechar_dia(date, text), public.reabrir_dia(date, text),
  public.admin_criar_usuario(text, text, text, public.app_role),
  public.admin_editar_usuario(uuid, text, public.app_role, boolean),
  public.admin_trocar_senha(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 10. RLS
-- ---------------------------------------------------------------------
alter table public.usuarios        enable row level security;
alter table public.report_imports  enable row level security;
alter table public.events          enable row level security;
alter table public.event_sales     enable row level security;
alter table public.seller_groups   enable row level security;
alter table public.sellers         enable row level security;
alter table public.seller_aliases  enable row level security;
alter table public.seller_payments enable row level security;
alter table public.daily_closings  enable row level security;
alter table public.seller_checks   enable row level security;

-- usuários: cada um vê o próprio; Master vê todos; escrita só pelas RPCs
create policy usuarios_select on public.usuarios for select to authenticated
  using (id = (select auth.uid()) or private.tem_papel('master'));

-- leitura geral de vendas (todo usuário ativo)
create policy report_imports_select on public.report_imports for select to authenticated
  using (private.tem_papel('master', 'financeiro', 'rh', 'leitura'));
-- gravação só pela RPC importar_relatorio; Master pode excluir uma importação errada (apaga as linhas junto)
create policy report_imports_delete on public.report_imports for delete to authenticated
  using (private.tem_papel('master'));

create policy events_select on public.events for select to authenticated
  using (private.tem_papel('master', 'financeiro', 'rh', 'leitura'));
create policy event_sales_select on public.event_sales for select to authenticated
  using (private.tem_papel('master', 'financeiro', 'rh', 'leitura'));
-- events / event_sales / seller_payments são gravados pelo motor de extração (server-side)

-- vendedores: todos leem; Master e RH cadastram
create policy seller_groups_select on public.seller_groups for select to authenticated
  using (private.tem_papel('master', 'financeiro', 'rh', 'leitura'));
create policy sellers_select on public.sellers for select to authenticated
  using (private.tem_papel('master', 'financeiro', 'rh', 'leitura'));
create policy sellers_insert on public.sellers for insert to authenticated
  with check (private.tem_papel('master', 'rh') and not fixo);
create policy sellers_update on public.sellers for update to authenticated
  using (private.tem_papel('master', 'rh') and not fixo) with check (private.tem_papel('master', 'rh') and not fixo);
create policy seller_aliases_select on public.seller_aliases for select to authenticated
  using (private.tem_papel('master', 'financeiro', 'rh', 'leitura'));
create policy seller_aliases_insert on public.seller_aliases for insert to authenticated
  with check (private.tem_papel('master', 'rh'));
create policy seller_aliases_delete on public.seller_aliases for delete to authenticated
  using (private.tem_papel('master', 'rh'));

-- financeiro: só Master e Financeiro
create policy seller_payments_select on public.seller_payments for select to authenticated
  using (private.tem_papel('master', 'financeiro'));
create policy daily_closings_select on public.daily_closings for select to authenticated
  using (private.tem_papel('master', 'financeiro'));
create policy daily_closings_insert on public.daily_closings for insert to authenticated
  with check (private.tem_papel('master', 'financeiro'));
create policy daily_closings_update on public.daily_closings for update to authenticated
  using (private.tem_papel('master', 'financeiro')) with check (private.tem_papel('master', 'financeiro'));
create policy seller_checks_select on public.seller_checks for select to authenticated
  using (private.tem_papel('master', 'financeiro'));
create policy seller_checks_insert on public.seller_checks for insert to authenticated
  with check (private.tem_papel('master', 'financeiro'));
create policy seller_checks_update on public.seller_checks for update to authenticated
  using (private.tem_papel('master', 'financeiro')) with check (private.tem_papel('master', 'financeiro'));

-- ---------------------------------------------------------------------
-- 11. Storage: PDFs originais em bucket privado
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('relatorios', 'relatorios', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

create policy relatorios_select on storage.objects for select to authenticated
  using (bucket_id = 'relatorios' and private.tem_papel('master', 'financeiro'));
create policy relatorios_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'relatorios' and private.tem_papel('master', 'financeiro'));
create policy relatorios_delete on storage.objects for delete to authenticated
  using (bucket_id = 'relatorios' and private.tem_papel('master'));

-- ---------------------------------------------------------------------
-- 12. Cadastro inicial (definido na documentação — dados reais, não fictícios)
-- ---------------------------------------------------------------------
insert into public.seller_groups (code, name, ordem) values
  ('VENDEDORES_LOJA', 'Vendedores Loja', 1),
  ('COMISSARIOS',     'Comissários',     2),
  ('BILHETERIA',      'Bilheteria',      3),
  ('VENDAS_WEB',      'Vendas Web',      4),
  ('PDV_EXTERNOS',    'PDVs Externos',   5);

insert into public.sellers (name, group_code, fixo) values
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

insert into public.seller_aliases (seller_id, alias)
select id, 'LEILANE - PRECAJU' from public.sellers where normalized_name = 'LEILANE';

notify pgrst, 'reload schema';
