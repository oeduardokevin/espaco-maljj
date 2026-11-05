-- Duas reservas ao mesmo tempo para o mesmo dia: a segunda espera a primeira
-- terminar e então vê a data ocupada (antes as duas podiam passar juntas).
-- Também passa a conferir a data quando uma reserva importada é remarcada.
create or replace function public.tg_reservation_check_date()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare d date;
begin
  if new.status = 'cancelada' then
    return new;
  end if;
  -- Importação em lote: entra como veio (os conflitos aparecem na agenda).
  if tg_op = 'INSERT' and new.source = 'importacao' then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.event_date = old.event_date
     and coalesce(new.event_date_end, new.event_date) = coalesce(old.event_date_end, old.event_date)
     and old.status <> 'cancelada' then
    return new;
  end if;
  d := new.event_date;
  while d <= coalesce(new.event_date_end, new.event_date) loop
    perform pg_advisory_xact_lock(hashtext('maljj-data:' || d::text));
    if public.date_is_busy(d, new.id) then
      raise exception 'A data % já está ocupada.', to_char(d, 'DD/MM/YYYY') using errcode = 'P0001';
    end if;
    d := d + 1;
  end loop;
  return new;
end;
$function$;
