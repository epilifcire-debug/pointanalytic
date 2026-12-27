-- Relatório por evento: o mesmo "Múltiplos Eventos Detalhado" com um evento só marcado.
-- Traz "Vendas por Usuário" só daquele evento, para saber quanto cada vendedor vendeu em cada evento.
-- O relatório geral (evento nulo) continua sendo a fonte dos dashboards e do fechamento.

alter table point_analytics.report_imports add column evento text; -- nome normalizado; null = relatório geral do dia
create index report_imports_evento_idx on point_analytics.report_imports (period_start, operacao) where evento is not null;

-- Um relatório por dia, operação e evento (o geral é o de evento nulo).
create or replace function point_analytics.checar_dia_unico() returns trigger language plpgsql as $$
begin
  if exists (select 1 from point_analytics.report_imports
             where operacao = new.operacao and period_start = new.period_start and period_end = new.period_end
               and evento is not distinct from new.evento and id <> new.id) then
    raise exception 'Já existe um relatório de % a % para esta operação%. Para importar de novo, exclua o anterior no Histórico.',
      to_char(new.period_start, 'DD/MM/YYYY'), to_char(new.period_end, 'DD/MM/YYYY'),
      case when new.evento is null then '' else ' e este evento' end using errcode = 'P0001';
  end if;
  return new;
end; $$;

-- Relatório por evento não mexe em nenhum total do fechamento: entra e sai mesmo com o dia fechado.
create or replace function point_analytics.checar_dia_aberto() returns trigger language plpgsql as $$
declare r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if r.evento is not null then return r; end if;
  if exists (select 1 from point_analytics.daily_closings
             where operacao = r.operacao and status = 'fechado'
               and date between r.period_start and r.period_end) then
    raise exception 'O dia % já foi fechado. Reabra o dia no Fechamento antes de % este relatório.',
      to_char(r.period_start, 'DD/MM/YYYY'), case when tg_op = 'DELETE' then 'excluir' else 'importar' end
      using errcode = 'P0001';
  end if;
  return r;
end; $$;

-- Importação: igual à anterior, gravando o evento; relatório por evento só pode ter venda daquele evento.
create or replace function point_analytics.importar_relatorio(p jsonb, p_pdf bytea, p_user uuid)
returns uuid language plpgsql as $$
declare
  v_id  uuid;
  v_ini date := (p->>'period_start')::date;
  v_ev  text := point_analytics.norm(p->>'evento');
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
  if v_ev is not null and exists (select 1 from jsonb_array_elements(p->'vendas') v
                                  where point_analytics.norm(v->>'evento') is distinct from v_ev) then
    raise exception 'Este PDF tem vendas de outro evento além de %. O relatório por evento precisa ter um evento só.', p->>'evento' using errcode = 'P0001';
  end if;

  insert into point_analytics.report_imports (file_name, file_sha256, file_size, operacao, evento,
    period_start, period_end, report_generated_at, status, total_quantity, total_amount,
    event_total, financial_total, consolidado, parse_warnings,
    validation_status, validation_difference, raw_text, created_by)
  values (p->>'file_name', p->>'file_sha256', (p->>'file_size')::int, p->>'operacao', v_ev,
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
  if v_ev is not null then -- dia sem venda de ingresso mas com pagamento (raro): o evento existe mesmo assim
    insert into point_analytics.events (normalized_name, display_name) values (v_ev, trim(p->>'evento'))
    on conflict (normalized_name) do nothing;
  end if;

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

-- Dashboards e fechamento: só o relatório geral (senão os por evento somariam em dobro).
create or replace view point_analytics.v_vendas as
  select es.sale_date as data, ri.operacao, es.event_id, e.display_name as evento,
         es.sector_tag as setor, es.category as categoria, es.lot_name as lote,
         es.ticket_type as tipo, es.unit_value as valor_unitario,
         es.quantity as quantidade, es.total_value as total
  from point_analytics.event_sales es
  join point_analytics.events e on e.id = es.event_id
  join point_analytics.report_imports ri on ri.id = es.report_import_id
   and ri.status = 'processado' and ri.period_start = ri.period_end and ri.evento is null;

create or replace view point_analytics.v_pagamentos as
  select ri.period_start as data, ri.operacao, sp.seller_id,
         coalesce(s.name, sp.seller_name_raw) as vendedor, sp.seller_name_raw,
         s.group_code, sp.payment_type as forma, sp.payment_type_raw as forma_raw,
         sp.installments as parcelas, sp.amount as valor
  from point_analytics.seller_payments sp
  join point_analytics.report_imports ri on ri.id = sp.report_import_id
   and ri.status = 'processado' and ri.period_start = ri.period_end and ri.evento is null
  left join point_analytics.sellers s on s.id = sp.seller_id;

-- Vendedor × evento: só dos relatórios por evento, com o nome do evento como nos dashboards.
create view point_analytics.v_pagamentos_evento as
  select ri.period_start as data, ri.operacao, e.display_name as evento, sp.seller_id,
         coalesce(s.name, sp.seller_name_raw) as vendedor, sp.seller_name_raw,
         s.group_code, sp.payment_type as forma, sp.amount as valor
  from point_analytics.seller_payments sp
  join point_analytics.report_imports ri on ri.id = sp.report_import_id
   and ri.status = 'processado' and ri.period_start = ri.period_end and ri.evento is not null
  join point_analytics.events e on e.normalized_name = ri.evento
  left join point_analytics.sellers s on s.id = sp.seller_id;
