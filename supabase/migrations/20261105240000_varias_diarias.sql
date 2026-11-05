-- Locação de várias diárias seguidas no mesmo contrato (ex.: sábado e domingo, sexta a domingo).
-- A reserva já guarda o período (event_date → event_date_end) e o banco já confere conflito em
-- cada dia do período (tg_reservation_check_date). Aqui entram o preço somado e o texto do contrato.

-- Preço do período: soma a diária de cada dia (semana / fim de semana ou feriado) e cobra os
-- adicionais (gás, fliperama) uma vez por dia. Pacotes de Natal/Ano Novo seguem o valor do pacote.
create or replace function public.calc_price_range(p_start date, p_end date, p_kind text, p_gas boolean, p_fliperama boolean)
returns table(base_value numeric, addons_value numeric, total_value numeric, days integer)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.settings;
  d date;
  b numeric := 0;
  n integer := 0;
  a numeric;
begin
  select * into s from public.settings where id = 1;
  if p_kind in ('natal', 'ano_novo') then
    return query select c.base_value, c.addons_value, c.total_value, 2
      from public.calc_price(p_start, p_kind, p_gas, p_fliperama) c;
    return;
  end if;
  if p_end is null or p_end < p_start then p_end := p_start; end if;
  if p_end - p_start > 13 then raise exception 'Período longo demais (máximo de 14 diárias).'; end if;
  d := p_start;
  while d <= p_end loop
    b := b + case
      when extract(isodow from d) in (6, 7) or exists (select 1 from public.holidays h where h.date = d and h.active)
        then s.price_weekend else s.price_weekday end;
    n := n + 1;
    d := d + 1;
  end loop;
  a := ((case when p_gas then s.addon_gas else 0 end) + (case when p_fliperama then s.addon_fliperama else 0 end)) * n;
  return query select b, a, b + a, n;
end;
$$;
revoke all on function public.calc_price_range(date, date, text, boolean, boolean) from public, anon;
grant execute on function public.calc_price_range(date, date, text, boolean, boolean) to authenticated;

-- Texto do período no contrato:
--   1 dia ............ 12 de junho de 2027
--   2 dias ........... 12 e 13 de junho de 2027
--   3+ dias .......... 12 a 14 de junho de 2027 (3 diárias)
--   virando o mês .... 30 de junho a 1 de julho de 2027 (2 diárias)
--   pacotes .......... 24 e 25 de dezembro de 2027 (Pacote de Natal)
create or replace function public.fmt_periodo(p_start date, p_end date, p_kind text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_end is null or p_end <= p_start then public.fmt_data_extenso(p_start)
    else
      case
        when date_trunc('month', p_start) = date_trunc('month', p_end) then
          extract(day from p_start)::int
          || case when p_end - p_start = 1 then ' e ' else ' a ' end
          || public.fmt_data_extenso(p_end)
        when date_trunc('year', p_start) = date_trunc('year', p_end) then
          regexp_replace(public.fmt_data_extenso(p_start), ' de \d{4}$', '')
          || case when p_end - p_start = 1 then ' e ' else ' a ' end
          || public.fmt_data_extenso(p_end)
        else public.fmt_data_extenso(p_start) || ' a ' || public.fmt_data_extenso(p_end)
      end
      || case p_kind
           when 'natal' then ' (Pacote de Natal)'
           when 'ano_novo' then ' (Pacote de Ano Novo)'
           else case when p_end - p_start >= 1 and (p_end - p_start >= 2 or date_trunc('month', p_start) <> date_trunc('month', p_end))
                     then ' (' || (p_end - p_start + 1) || ' diárias)' else '' end
         end
  end;
$$;

-- O contrato passa a usar fmt_periodo no lugar do texto fixo de "dia e dia".
do $mig$
declare
  d text;
begin
  d := pg_get_functiondef('public.render_contract(uuid,integer)'::regprocedure);
  d := regexp_replace(
    d,
    'datas := case.*?else public\.fmt_data_extenso\(r\.event_date\) end;',
    'datas := public.fmt_periodo(r.event_date, r.event_date_end, r.kind::text);'
  );
  if position('fmt_periodo' in d) = 0 then
    raise exception 'Não foi possível atualizar render_contract (trecho de datas não encontrado).';
  end if;
  execute d;
end;
$mig$;
