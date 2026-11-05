-- Avisos (sino e push) mostram o período quando a reserva tem mais de uma diária: "Ana · sáb 12/06 a 14/06".
create or replace function public.res_label(p_reservation uuid)
returns text language sql stable security definer set search_path = public as $$
  select c.name || ' · ' ||
         (array['dom','seg','ter','qua','qui','sex','sáb'])[extract(dow from r.event_date)::int + 1] || ' ' ||
         to_char(r.event_date, 'DD/MM') ||
         case when r.event_date_end is not null then
           case when r.event_date_end - r.event_date = 1 then ' e ' else ' a ' end || to_char(r.event_date_end, 'DD/MM')
         else '' end
    from public.reservations r join public.clients c on c.id = r.client_id
   where r.id = p_reservation;
$$;
