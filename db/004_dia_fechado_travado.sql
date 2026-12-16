-- Dia fechado fica travado: não aceita importar nem excluir relatório daquele dia/operação.
-- Para mexer, o Admin Master reabre o dia no Fechamento (e fecha de novo depois).
create or replace function point_analytics.checar_dia_aberto() returns trigger language plpgsql as $$
declare r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if exists (select 1 from point_analytics.daily_closings
             where operacao = r.operacao and status = 'fechado'
               and date between r.period_start and r.period_end) then
    raise exception 'O dia % já foi fechado. Reabra o dia no Fechamento antes de % este relatório.',
      to_char(r.period_start, 'DD/MM/YYYY'), case when tg_op = 'DELETE' then 'excluir' else 'importar' end
      using errcode = 'P0001';
  end if;
  return r;
end; $$;

drop trigger if exists report_imports_dia_aberto on point_analytics.report_imports;
create trigger report_imports_dia_aberto before insert or delete on point_analytics.report_imports
  for each row execute function point_analytics.checar_dia_aberto();
