-- O PDF original não é mais guardado no banco: o coletor salva cada um na pasta do Google Drive (Drive para computador).
-- O app fica só com os dados lidos. p_pdf continua no parâmetro para não mudar a chamada; o servidor só confere que é PDF.
-- Os PDFs já guardados em report_files continuam até o Eric conferir que estão no Drive e mandar apagar.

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

