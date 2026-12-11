-- Um relatório por dia e operação: reimportar o mesmo dia exige excluir o anterior no Histórico.
-- (O mesmo dia gerado de novo no admin vira um PDF com bytes diferentes, então o sha256 sozinho não basta.)
create or replace function point_analytics.checar_dia_unico() returns trigger language plpgsql as $$
begin
  if exists (select 1 from point_analytics.report_imports
             where operacao = new.operacao and period_start = new.period_start and period_end = new.period_end and id <> new.id) then
    raise exception 'Já existe um relatório de % a % para esta operação. Para importar de novo, exclua o anterior no Histórico.',
      to_char(new.period_start, 'DD/MM/YYYY'), to_char(new.period_end, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  return new;
end; $$;

create trigger report_imports_dia_unico before insert on point_analytics.report_imports
  for each row execute function point_analytics.checar_dia_unico();
